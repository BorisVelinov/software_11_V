"""ArcGIS Location Platform: търсене на адреси (Geocoding) и маршрути (Routing).

Викат се само от бекенда. Ключът се праща в тялото на POST заявката, не в URL-а.
"""

import hashlib
import json
from collections.abc import Sequence
from datetime import timedelta
from typing import Any

import httpx
from starlette.concurrency import run_in_threadpool

from app.core.errors import AppError
from app.repositories.base import Database
from app.repositories.collections import CacheRepository
from app.schemas.geo import AddressHint, Leg, PlaceSuggestion, Route
from app.services import geo

GEOCODE_URL = "https://geocode-api.arcgis.com/arcgis/rest/services/World/GeocodeServer"
ROUTE_URL = (
    "https://route-api.arcgis.com/arcgis/rest/services/World/Route/NAServer/Route_World/solve"
)
BG_EXTENT = "22.36,41.23,28.61,44.22"
SETTLEMENT_TYPES = ("Locality", "PostalLoc")
OUT_FIELDS = "PlaceName,Place_addr,City,Region,Addr_type,Type,ShortLabel,LongLabel"
# 498/499: невалиден или липсващ ключ; 403: ключът няма нужното право.
AUTH_ERRORS = {401, 403, 498, 499}


def _cache_key(*parts: object) -> str:
    return hashlib.sha256(json.dumps(parts, ensure_ascii=False).encode()).hexdigest()


def _hint_key(text: str) -> str:
    """„Пловдив“ и „Пловдив, Община Пловдив, Област Пловдив“ са едно и също място."""
    parts = [
        part.strip().removeprefix("община ").removeprefix("област ")
        for part in text.lower().split(",")
    ]
    return ",".join(part for i, part in enumerate(parts) if i == 0 or part != parts[i - 1])


def _suggestion(
    attributes: dict[str, Any], x: float, y: float, fallback: str = ""
) -> PlaceSuggestion:
    kind = attributes.get("Addr_type") or ""
    name = attributes.get("PlaceName") or attributes.get("ShortLabel") or fallback
    city = attributes.get("City") or ""
    if not city and kind in SETTLEMENT_TYPES:
        city = name
    full_name = attributes.get("LongLabel") or attributes.get("Match_addr") or fallback or name
    if not city and ", " in full_name:
        # Обекти извън населено място („Бургаско езеро, Бургас“): последната част е областта.
        city = full_name.rsplit(", ", 1)[1]
    return PlaceSuggestion(
        name=name,
        full_name=full_name,
        place_id="",
        city=city,
        lat=y,
        lng=x,
        type=kind,
    )


def _legs(
    stops: list[dict[str, Any]], points: Sequence[geo.LatLng], km: float, minutes: float
) -> list[Leg]:
    """Участъците между спирките от натрупаните стойности; иначе пропорционално по права линия."""
    ordered = sorted(stops, key=lambda stop: stop.get("attributes", {}).get("Sequence", 0))
    cumulative = [
        (stop["attributes"].get("Cumul_Kilometers"), stop["attributes"].get("Cumul_TravelTime"))
        for stop in ordered
        if "attributes" in stop
    ]
    if len(cumulative) == len(points) and all(
        a is not None and b is not None for a, b in cumulative
    ):
        return [
            Leg(
                distance_km=float(cumulative[i + 1][0]) - float(cumulative[i][0]),
                duration_min=float(cumulative[i + 1][1]) - float(cumulative[i][1]),
            )
            for i in range(len(points) - 1)
        ]
    straight = [geo.distance_km(points[i], points[i + 1]) for i in range(len(points) - 1)]
    total = sum(straight) or 1.0
    return [
        Leg(distance_km=km * part / total, duration_min=minutes * part / total) for part in straight
    ]


class ArcgisClient:
    def __init__(
        self,
        api_key: str,
        db: Database,
        *,
        geocode_for_storage: bool = False,
        http: httpx.AsyncClient | None = None,
    ) -> None:
        self.api_key = api_key
        self.http = http
        # Резултатите от геокодиране може да се пазят само със forStorage=true (платено).
        self.for_storage = geocode_for_storage
        self.geocode_cache = CacheRepository(db, "cache_geocode", timedelta(days=30))
        self.route_cache = CacheRepository(db, "cache_routes", timedelta(days=7))

    async def _post(self, url: str, data: dict[str, str]) -> dict[str, Any]:
        if not self.api_key:
            raise AppError("maps_not_configured", "Картовата услуга не е настроена.", 503)
        form = {**data, "f": "json", "token": self.api_key}
        try:
            if self.http is not None:
                response = await self.http.post(url, data=form)
            else:
                async with httpx.AsyncClient(timeout=15) as client:
                    response = await client.post(url, data=form)
            response.raise_for_status()
            body: dict[str, Any] = response.json()
        except (httpx.HTTPError, ValueError) as exc:
            raise AppError(
                "maps_error", "Картовата услуга не отговаря. Опитайте отново.", 502
            ) from exc.__class__(exc.__class__.__name__)
        error = body.get("error")
        if isinstance(error, dict):
            code = error.get("code")
            if code in AUTH_ERRORS:
                raise AppError("maps_not_configured", "Картовата услуга не е настроена.", 503)
            raise AppError("maps_error", "Картовата услуга не отговаря. Опитайте отново.", 502)
        return body

    async def _geocode_request(self, key: str, url: str, data: dict[str, str]) -> dict[str, Any]:
        if not self.for_storage:
            return await self._post(url, data)
        cached = await run_in_threadpool(self.geocode_cache.get, key)
        if cached is not None:
            return cached
        value = await self._post(url, {**data, "forStorage": "true"})
        await run_in_threadpool(self.geocode_cache.put, key, value)
        return value

    async def suggest(self, query: str) -> list[AddressHint]:
        """Подсказки при писане. Esri не ги таксува и работят с непълен текст."""
        value = await self._post(
            f"{GEOCODE_URL}/suggest",
            {
                "text": query,
                "countryCode": "BGR",
                "langCode": "BG",
                "maxSuggestions": "10",
                "searchExtent": BG_EXTENT,
            },
        )
        hints: dict[str, AddressHint] = {}
        for item in value.get("suggestions", []):
            # Колекциите („бензиностанция“) нямат едно място, което да се избере.
            if item.get("isCollection") or not item.get("magicKey"):
                continue
            hint = AddressHint(text=item["text"], magic_key=item["magicKey"])
            hints.setdefault(_hint_key(hint.text), hint)
        return list(hints.values())[:8]

    async def resolve(self, text: str, magic_key: str) -> PlaceSuggestion:
        """Координатите на избраната подсказка."""
        data = {
            "SingleLine": text,
            "magicKey": magic_key,
            "countryCode": "BGR",
            "langCode": "BG",
            "maxLocations": "1",
            "outFields": OUT_FIELDS,
            "outSR": "4326",
        }
        key = _cache_key("resolve", text, magic_key)
        value = await self._geocode_request(key, f"{GEOCODE_URL}/findAddressCandidates", data)
        for item in value.get("candidates", []):
            if "location" in item:
                return _suggestion(
                    item.get("attributes", {}),
                    item["location"]["x"],
                    item["location"]["y"],
                    item.get("address", text),
                )
        raise AppError("place_not_found", "Мястото не е намерено. Изберете друго.", 404)

    async def reverse(self, lat: float, lng: float) -> list[PlaceSuggestion]:
        data = {"location": f"{lng:.5f},{lat:.5f}", "langCode": "BG", "outSR": "4326"}
        key = _cache_key("reverse", data["location"])
        value = await self._geocode_request(key, f"{GEOCODE_URL}/reverseGeocode", data)
        address = value.get("address")
        location = value.get("location")
        if not address or not location:
            return []
        return [_suggestion(address, location["x"], location["y"], address.get("Match_addr", ""))]

    async def directions(self, points: Sequence[geo.LatLng]) -> list[Route]:
        stops = ";".join(f"{lng:.5f},{lat:.5f}" for lat, lng in points)
        key = _cache_key("driving", stops)
        cached = await run_in_threadpool(self.route_cache.get, key)
        if cached is not None:
            return [Route.model_validate(item) for item in cached["routes"]]

        data = await self._post(
            ROUTE_URL,
            {
                "stops": stops,
                "returnStops": "true",
                "returnRoutes": "true",
                "returnDirections": "false",
                "outSR": "4326",
                "accumulateAttributeNames": "Kilometers,TravelTime",
                "directionsLengthUnits": "esriNAUKilometers",
            },
        )
        features = (data.get("routes") or {}).get("features") or []
        if not features:
            raise AppError("no_route", "Няма маршрут по шосе между избраните точки.")
        feature = features[0]
        attributes = feature.get("attributes", {})
        path = [
            (float(y), float(x))
            for part in (feature.get("geometry") or {}).get("paths", [])
            for x, y, *_ in part
        ]
        if len(path) < 2:
            raise AppError("no_route", "Няма маршрут по шосе между избраните точки.")
        km = float(attributes.get("Total_Kilometers") or 0)
        minutes = float(attributes.get("Total_TravelTime") or 0)
        route = Route(
            distance_km=round(km, 1),
            duration_min=round(minutes),
            geometry=geo.encode(geo.simplify_route(path)),
            legs=_legs((data.get("stops") or {}).get("features") or [], points, km, minutes),
        )
        await run_in_threadpool(
            self.route_cache.put, key, {"routes": [route.model_dump(by_alias=True)]}
        )
        return [route]

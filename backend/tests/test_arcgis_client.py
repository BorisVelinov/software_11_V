"""ArcGIS клиентът срещу записани отговори (без мрежа)."""

from typing import Any
from urllib.parse import parse_qs

import httpx
import pytest

from app.core.errors import AppError
from app.repositories.base import Database
from app.services import geo
from app.services.arcgis_client import ArcgisClient

SOFIA = (42.6977, 23.3219)
PLOVDIV = (42.1354, 24.7453)
BURGAS = (42.5048, 27.4626)


def client(
    db: Database, responses: dict[str, Any], calls: list[dict[str, str]], **kwargs: Any
) -> ArcgisClient:
    def handler(request: httpx.Request) -> httpx.Response:
        form = {key: values[0] for key, values in parse_qs(request.content.decode()).items()}
        calls.append({"path": request.url.path, **form})
        assert "token" not in request.url.query.decode()
        name = request.url.path.rsplit("/", 1)[-1]
        return httpx.Response(200, json=responses[name])

    http = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    return ArcgisClient("key-123", db, http=http, **kwargs)


SUGGEST = {
    "suggestions": [
        {"text": "Пловдив", "magicKey": "k1", "isCollection": False},
        {
            "text": "Пловдив, Община Пловдив, Област Пловдив",
            "magicKey": "k2",
            "isCollection": False,
        },
        {"text": "Пловдивци, Рудозем, Смолян", "magicKey": "k3", "isCollection": False},
        {
            "text": "Пловдивци, Община Рудозем, Област Смолян",
            "magicKey": "k4",
            "isCollection": False,
        },
        {"text": "Плувен басейн", "magicKey": "k5", "isCollection": True},
    ]
}
CANDIDATE = {
    "candidates": [
        {
            "address": "Пловдив",
            "location": {"x": 24.7453, "y": 42.1354},
            "attributes": {"Addr_type": "Locality", "PlaceName": "Пловдив", "LongLabel": "Пловдив"},
        }
    ]
}


async def test_suggest_drops_duplicates_and_collections(db: Database) -> None:
    calls: list[dict[str, str]] = []
    hints = await client(db, {"suggest": SUGGEST}, calls).suggest("Плов")
    assert [h.magic_key for h in hints] == ["k1", "k3"]
    assert calls[0]["token"] == "key-123" and calls[0]["countryCode"] == "BGR"


async def test_resolve_returns_the_selected_place(db: Database) -> None:
    calls: list[dict[str, str]] = []
    place = await client(db, {"findAddressCandidates": CANDIDATE}, calls).resolve("Пловдив", "k1")
    assert (place.name, place.city) == ("Пловдив", "Пловдив")
    assert (place.lat, place.lng) == (42.1354, 24.7453)
    assert calls[0]["magicKey"] == "k1" and "forStorage" not in calls[0]


async def test_place_outside_a_settlement_gets_its_region_as_city(db: Database) -> None:
    lake = {
        "address": "Бургаско езеро",
        "location": {"x": 27.40237, "y": 42.50254},
        "attributes": {
            "Addr_type": "POI",
            "PlaceName": "Бургаско езеро",
            "LongLabel": "Бургаско езеро, Бургас",
            "City": "",
        },
    }
    maps = client(db, {"findAddressCandidates": {"candidates": [lake]}}, [])
    place = await maps.resolve("Бургаско езеро, Бургас", "k")
    assert (place.name, place.city) == ("Бургаско езеро", "Бургас")


async def test_resolve_unknown_place(db: Database) -> None:
    with pytest.raises(AppError) as error:
        await client(db, {"findAddressCandidates": {"candidates": []}}, []).resolve("x", "k")
    assert error.value.code == "place_not_found"


async def test_resolve_is_not_cached_unless_stored(db: Database) -> None:
    calls: list[dict[str, str]] = []
    maps = client(db, {"findAddressCandidates": CANDIDATE}, calls)
    await maps.resolve("Пловдив", "k1")
    await maps.resolve("Пловдив", "k1")
    assert len(calls) == 2

    stored: list[dict[str, str]] = []
    maps = client(db, {"findAddressCandidates": CANDIDATE}, stored, geocode_for_storage=True)
    await maps.resolve("Пловдив", "k1")
    await maps.resolve("Пловдив", "k1")
    assert len(stored) == 1 and stored[0]["forStorage"] == "true"


async def test_reverse(db: Database) -> None:
    calls: list[dict[str, str]] = []
    response = {
        "address": {
            "Match_addr": "Бургас",
            "LongLabel": "Бургас, България",
            "Addr_type": "Locality",
            "City": "",
        },
        "location": {"x": 27.4626, "y": 42.5048},
    }
    results = await client(db, {"reverseGeocode": response}, calls).reverse(*BURGAS)
    assert len(results) == 1 and results[0].city == "Бургас"
    assert calls[0]["location"] == "27.46260,42.50480"


def solve_response(with_cumulative: bool = True) -> dict[str, Any]:
    stops = [
        {"attributes": {"Sequence": 1, "Cumul_Kilometers": 0, "Cumul_TravelTime": 0}},
        {"attributes": {"Sequence": 3, "Cumul_Kilometers": 400, "Cumul_TravelTime": 270}},
        {"attributes": {"Sequence": 2, "Cumul_Kilometers": 145, "Cumul_TravelTime": 95}},
    ]
    if not with_cumulative:
        stops = [{"attributes": {"Sequence": s["attributes"]["Sequence"]}} for s in stops]
    return {
        "routes": {
            "features": [
                {
                    "attributes": {"Total_Kilometers": 400.04, "Total_TravelTime": 270.4},
                    "geometry": {
                        "paths": [
                            [[SOFIA[1], SOFIA[0]], [PLOVDIV[1], PLOVDIV[0]], [BURGAS[1], BURGAS[0]]]
                        ]
                    },
                }
            ]
        },
        "stops": {"features": stops},
    }


async def test_directions_uses_cumulative_legs_and_caches(db: Database) -> None:
    calls: list[dict[str, str]] = []
    maps = client(db, {"solve": solve_response()}, calls)
    routes = await maps.directions([SOFIA, PLOVDIV, BURGAS])
    assert len(routes) == 1
    route = routes[0]
    assert (route.distance_km, route.duration_min) == (400.0, 270)
    assert [(leg.distance_km, leg.duration_min) for leg in route.legs] == [(145, 95), (255, 175)]
    assert geo.decode(route.geometry)[0] == pytest.approx(SOFIA, abs=1e-4)
    assert calls[0]["stops"] == "23.32190,42.69770;24.74530,42.13540;27.46260,42.50480"
    await maps.directions([SOFIA, PLOVDIV, BURGAS])
    assert len(calls) == 1


async def test_directions_splits_legs_when_cumulative_missing(db: Database) -> None:
    calls: list[dict[str, str]] = []
    route = (
        await client(db, {"solve": solve_response(False)}, calls).directions(
            [SOFIA, PLOVDIV, BURGAS]
        )
    )[0]
    assert sum(leg.distance_km for leg in route.legs) == pytest.approx(400.04)
    assert route.legs[0].distance_km < route.legs[1].distance_km


@pytest.mark.parametrize(
    ("body", "code"),
    [
        ({"error": {"code": 498, "message": "Invalid token."}}, "maps_not_configured"),
        ({"error": {"code": 400, "message": "Unable to complete operation."}}, "maps_error"),
        ({"routes": {"features": []}}, "no_route"),
    ],
)
async def test_directions_errors(db: Database, body: dict[str, Any], code: str) -> None:
    with pytest.raises(AppError) as error:
        await client(db, {"solve": body}, []).directions([SOFIA, BURGAS])
    assert error.value.code == code
    assert "key-123" not in str(error.value)


async def test_missing_key(db: Database) -> None:
    with pytest.raises(AppError) as error:
        await ArcgisClient("", db).suggest("София")
    assert error.value.code == "maps_not_configured"

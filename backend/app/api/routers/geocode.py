from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request

from app.api.deps import get_maps
from app.core.rate_limit import limiter
from app.schemas.common import Lat, Lng
from app.schemas.geo import (
    AddressHintsResponse,
    GeocodeResponse,
    PlaceSuggestion,
    RouteLineResponse,
    StopInput,
)
from app.services.arcgis_client import ArcgisClient

router = APIRouter(prefix="/api", tags=["geo"])


@router.get("/geocode", response_model=AddressHintsResponse)
@limiter.limit("90/minute")
async def geocode(
    request: Request,
    q: Annotated[str, Query(min_length=2, max_length=120)],
    maps: ArcgisClient = Depends(get_maps),
) -> AddressHintsResponse:
    return AddressHintsResponse(results=await maps.suggest(q.strip()))


@router.get("/geocode/resolve", response_model=PlaceSuggestion)
@limiter.limit("30/minute")
async def resolve_place(
    request: Request,
    text: Annotated[str, Query(min_length=1, max_length=300)],
    key: Annotated[str, Query(min_length=1, max_length=2000)],
    maps: ArcgisClient = Depends(get_maps),
) -> PlaceSuggestion:
    return await maps.resolve(text, key)


@router.get("/geocode/reverse", response_model=GeocodeResponse)
@limiter.limit("60/minute")
async def reverse_geocode(
    request: Request,
    lat: Lat,
    lng: Lng,
    maps: ArcgisClient = Depends(get_maps),
) -> GeocodeResponse:
    return GeocodeResponse(results=await maps.reverse(lat, lng))


@router.post("/route", response_model=RouteLineResponse)
@limiter.limit("30/minute")
async def route_line(
    request: Request,
    stops: list[StopInput],
    maps: ArcgisClient = Depends(get_maps),
) -> RouteLineResponse:
    """Само линията между точки, за визуализация."""
    routes = await maps.directions([(s.lat, s.lng) for s in stops[:7]])
    return RouteLineResponse(**routes[0].model_dump(exclude={"legs"}))

from typing import Annotated

from pydantic import Field

from app.schemas.common import CamelModel, Cents, Lat, Lng, ShortText


class Point(CamelModel):
    lat: Lat
    lng: Lng


class Place(Point):
    name: ShortText
    place_id: str = Field(default="", max_length=300)
    city: str = Field(default="", max_length=80)


class StopInput(Place):
    meeting_point: Place | None = None


class PlaceSuggestion(CamelModel):
    name: str
    full_name: str
    place_id: str
    city: str
    lat: float
    lng: float
    type: str


class AddressHint(CamelModel):
    """Подсказка при писане; координатите идват от /geocode/resolve след избор."""

    text: str
    magic_key: str


class AddressHintsResponse(CamelModel):
    results: list[AddressHint]


class GeocodeResponse(CamelModel):
    results: list[PlaceSuggestion]


class RouteRequest(CamelModel):
    stops: Annotated[list[StopInput], Field(min_length=2, max_length=7)]
    seats: Annotated[int, Field(ge=1, le=8)] = 3
    consumption: Annotated[float, Field(ge=2, le=30)] | None = None
    price_cents: Cents | None = Field(
        default=None, description="Цена за целия маршрут, за преизчисляване на сегментите"
    )


class Leg(CamelModel):
    distance_km: float
    duration_min: float


class Route(CamelModel):
    distance_km: float
    duration_min: int
    geometry: str
    legs: list[Leg]


class RoutePreview(Route):
    suggested_price_cents: int
    price_cap_cents: int
    segment_prices: dict[str, int]
    segment_caps: dict[str, int]


class RoutePreviewResponse(CamelModel):
    routes: list[RoutePreview]
    fuel_price_per_liter: float
    consumption: float
    price_cap_multiplier: float


class RouteLineResponse(CamelModel):
    geometry: str
    distance_km: float
    duration_min: int

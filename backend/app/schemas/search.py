from datetime import date, datetime
from enum import StrEnum
from typing import Annotated

from pydantic import Field

from app.schemas.common import CamelModel, Document, Lat, Lng, utcnow
from app.schemas.geo import Place
from app.schemas.trip import Trip

Day = date


class SortBy(StrEnum):
    DEPARTURE = "departure"
    PRICE = "price"
    DISTANCE = "distance"
    RATING = "rating"


class SearchQuery(CamelModel):
    from_lat: Lat
    from_lng: Lng
    to_lat: Lat
    to_lng: Lng
    date: Day | None = None
    seats: Annotated[int, Field(ge=1, le=8)] = 1
    radius_km: Annotated[int, Field(ge=1, le=30)] | None = None
    sort: SortBy = SortBy.DEPARTURE
    instant_only: bool = False
    max_two_back: bool = False
    no_smoking: bool = False
    pets_allowed: bool = False
    verified_only: bool = False
    hour_from: Annotated[int, Field(ge=0, le=23)] | None = None
    hour_to: Annotated[int, Field(ge=1, le=24)] | None = None


class SearchResult(CamelModel):
    trip: Trip
    from_stop_index: int
    to_stop_index: int
    price_cents: int
    seats_available: int
    pickup_at: datetime
    dropoff_at: datetime
    pickup_detour_km: float
    dropoff_detour_km: float
    pass_through: bool


class SearchResponse(CamelModel):
    results: list[SearchResult]
    radius_km: int


class SavedSearchInput(CamelModel):
    from_place: Place = Field(alias="from")
    to_place: Place = Field(alias="to")
    date: Day | None = None
    radius_km: Annotated[int, Field(ge=1, le=30)] = 10


class SavedSearch(Document):
    user_id: str
    from_place: Place = Field(alias="from")
    to_place: Place = Field(alias="to")
    date: str | None = None
    radius_km: int = 10
    from_cells: list[str] = Field(default_factory=list)
    created_at: datetime = Field(default_factory=utcnow)


class SavedSearchList(CamelModel):
    items: list[SavedSearch]

from datetime import datetime
from enum import StrEnum
from typing import Annotated

from pydantic import AwareDatetime, Field

from app.schemas.common import CamelModel, Cents, Document, utcnow
from app.schemas.geo import Place, StopInput
from app.schemas.user import LuggageSize, Preferences
from app.schemas.vehicle import PublicVehicle


class TripStatus(StrEnum):
    ACTIVE = "active"
    FULL = "full"
    CANCELLED = "cancelled"
    COMPLETED = "completed"


class BookingMode(StrEnum):
    INSTANT = "instant"
    MANUAL = "manual"


class Stop(CamelModel):
    name: str
    place_id: str = ""
    city: str = ""
    lat: float
    lng: float
    order: int
    eta_offset_min: int
    distance_km: float
    meeting_point: Place | None = None


class TripPreferences(Preferences):
    max_two_back: bool = False


class DriverSnapshot(CamelModel):
    name: str
    photo_url: str = Field(default="", alias="photoURL")
    rating: float = 0
    rating_count: int = 0
    verified: bool = False


class Trip(Document):
    driver_id: str
    driver_snapshot: DriverSnapshot
    vehicle_id: str
    stops: list[Stop]
    route_geometry: str
    route_geohashes: list[str]
    distance_km: float
    duration_min: int
    departure_at: datetime
    arrival_at: datetime
    seats_total: int
    segment_seats: dict[str, int]
    segment_prices: dict[str, int]
    suggested_price_cents: int
    currency: str = "EUR"
    booking_mode: BookingMode = BookingMode.INSTANT
    preferences: TripPreferences = Field(default_factory=TripPreferences)
    note: str = ""
    status: TripStatus = TripStatus.ACTIVE
    hidden: bool = False
    recurring_group_id: str | None = None
    origin_city: str
    destination_city: str
    created_at: datetime = Field(default_factory=utcnow)


class TripCreate(CamelModel):
    stops: Annotated[list[StopInput], Field(min_length=2, max_length=7)]
    route_index: Annotated[int, Field(ge=0, le=2)] = 0
    departure_at: AwareDatetime
    repeat_weekdays: Annotated[list[Annotated[int, Field(ge=0, le=6)]], Field(max_length=7)] = (
        Field(default_factory=list, description="0 = понеделник")
    )
    vehicle_id: Annotated[str, Field(min_length=1, max_length=128)]
    seats: Annotated[int, Field(ge=1, le=8)]
    price_cents: Cents
    segment_prices: dict[str, Cents] = Field(default_factory=dict)
    booking_mode: BookingMode = BookingMode.INSTANT
    preferences: TripPreferences = Field(default_factory=TripPreferences)
    luggage: LuggageSize | None = None
    note: Annotated[str, Field(max_length=1000)] = ""


class TripUpdate(CamelModel):
    departure_at: AwareDatetime | None = None
    seats: Annotated[int, Field(ge=1, le=8)] | None = None
    note: Annotated[str, Field(max_length=1000)] | None = None


class TripCreated(CamelModel):
    ids: list[str]


class PublicPassenger(CamelModel):
    uid: str
    name: str
    photo_url: str = Field(default="", alias="photoURL")
    from_stop_index: int
    to_stop_index: int
    seats: int


class TripDetail(Trip):
    vehicle: PublicVehicle | None = None
    passengers: list[PublicPassenger] = Field(default_factory=list)
    blocked: bool = False


class Contact(CamelModel):
    uid: str
    name: str
    phone: str


class TripPrivate(CamelModel):
    """Данни, видими само след потвърдена резервация (или за шофьора)."""

    plate: str = ""
    contacts: list[Contact] = Field(default_factory=list)


class TripList(CamelModel):
    trips: list[Trip]


class PopularRoute(CamelModel):
    origin_city: str
    destination_city: str
    trips: int
    min_price_cents: int


class PopularRoutes(CamelModel):
    routes: list[PopularRoute]

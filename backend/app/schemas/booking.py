from datetime import datetime
from enum import StrEnum
from typing import Annotated

from pydantic import Field

from app.schemas.common import CamelModel, Cents, Document, utcnow
from app.schemas.trip import Trip


class BookingStatus(StrEnum):
    PENDING = "pending"
    ACCEPTED = "accepted"
    REJECTED = "rejected"
    CANCELLED_BY_PASSENGER = "cancelled_by_passenger"
    CANCELLED_BY_DRIVER = "cancelled_by_driver"
    COMPLETED = "completed"
    NO_SHOW = "no_show"


# Статуси, при които резервацията заема места.
HOLDING = (BookingStatus.PENDING, BookingStatus.ACCEPTED)


class Booking(Document):
    trip_id: str
    passenger_id: str
    driver_id: str
    passenger_name: str = ""
    passenger_photo_url: str = Field(default="", alias="passengerPhotoURL")
    from_stop_index: int
    to_stop_index: int
    seats: int
    price_cents: int
    original_price_cents: int
    price_change_pending: int | None = None
    status: BookingStatus = BookingStatus.PENDING
    note: str = ""
    expired: bool = False
    expires_at: datetime | None = None
    departure_at: datetime
    created_at: datetime = Field(default_factory=utcnow)
    updated_at: datetime = Field(default_factory=utcnow)


class BookingCreate(CamelModel):
    trip_id: Annotated[str, Field(min_length=1, max_length=128)]
    from_stop_index: Annotated[int, Field(ge=0, le=6)]
    to_stop_index: Annotated[int, Field(ge=1, le=6)]
    seats: Annotated[int, Field(ge=1, le=8)] = 1
    note: Annotated[str, Field(max_length=500)] = ""


class PriceChange(CamelModel):
    price_cents: Cents


class BookingWithTrip(CamelModel):
    booking: Booking
    trip: Trip


class MyTrips(CamelModel):
    as_driver: list[Trip]
    as_passenger: list[BookingWithTrip]
    driver_bookings: list[Booking]

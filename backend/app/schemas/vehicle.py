from datetime import datetime
from typing import Annotated

from pydantic import Field, field_validator

from app.schemas.common import CamelModel, Document, utcnow
from app.schemas.user import validate_photo_url


class VehicleInput(CamelModel):
    make: Annotated[str, Field(min_length=1, max_length=40)]
    model: Annotated[str, Field(min_length=1, max_length=40)]
    color: Annotated[str, Field(min_length=1, max_length=30)]
    year: Annotated[int, Field(ge=1970, le=2100)]
    seats: Annotated[int, Field(ge=1, le=8, description="Места за пътници")]
    plate: Annotated[str, Field(min_length=4, max_length=12)]
    photo_url: str = Field(default="", alias="photoURL", max_length=1000)
    consumption: Annotated[float, Field(ge=2, le=30)] | None = None

    @field_validator("plate")
    @classmethod
    def upper_plate(cls, value: str) -> str:
        return value.upper()

    @field_validator("photo_url")
    @classmethod
    def photo_host(cls, value: str) -> str:
        return validate_photo_url(value)


class Vehicle(Document, VehicleInput):
    created_at: datetime = Field(default_factory=utcnow)


class PublicVehicle(CamelModel):
    id: str
    make: str
    model: str
    color: str
    year: int
    seats: int
    photo_url: str = Field(default="", alias="photoURL")

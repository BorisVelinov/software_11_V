import re
from datetime import datetime
from enum import StrEnum
from typing import Annotated
from urllib.parse import urlparse

from pydantic import Field, field_validator

from app.core.config import get_settings
from app.schemas.common import CamelModel, Document, utcnow

PHONE_RE = re.compile(r"^\+?[0-9 ]{8,16}$")
# Снимки от Google профила и от Supabase Storage на проекта.
PHOTO_HOSTS = ("googleusercontent.com", "localhost", "127.0.0.1")


class Chattiness(StrEnum):
    QUIET = "quiet"
    NORMAL = "normal"
    CHATTY = "chatty"


class LuggageSize(StrEnum):
    SMALL = "small"
    MEDIUM = "medium"
    LARGE = "large"


class Preferences(CamelModel):
    smoking: bool = False
    pets: bool = False
    music: bool = True
    chattiness: Chattiness = Chattiness.NORMAL
    luggage: LuggageSize = LuggageSize.MEDIUM


class Rating(CamelModel):
    avg: float = 0
    count: int = 0


class User(Document):
    display_name: str = ""
    photo_url: str = Field(default="", alias="photoURL")
    email: str = ""
    email_verified: bool = False
    phone: str = ""
    phone_verified: bool = False
    city: str = ""
    bio: str = ""
    birth_year: int | None = None
    languages: list[str] = Field(default_factory=lambda: ["bg"])
    preferences: Preferences = Field(default_factory=Preferences)
    rating_as_driver: Rating = Field(default_factory=Rating)
    rating_as_passenger: Rating = Field(default_factory=Rating)
    trips_completed: int = 0
    late_cancellations: int = 0
    cancellation_rate: float = 0
    created_at: datetime = Field(default_factory=utcnow)
    blocked_user_ids: list[str] = Field(default_factory=list)
    role: str = "user"
    disabled: bool = False
    onboarded: bool = False


def photo_hosts() -> tuple[str, ...]:
    supabase = get_settings().supabase_host
    return (*PHOTO_HOSTS, supabase) if supabase else PHOTO_HOSTS


def validate_photo_url(value: str) -> str:
    if not value:
        return value
    parsed = urlparse(value)
    host = parsed.hostname or ""
    local = host in ("localhost", "127.0.0.1")
    if parsed.scheme != ("http" if local else "https") or not any(
        host == allowed or host.endswith("." + allowed) for allowed in photo_hosts()
    ):
        raise ValueError("снимката трябва да е качена в приложението")
    return value


class ProfileUpdate(CamelModel):
    display_name: Annotated[str, Field(min_length=2, max_length=60)]
    phone: str
    city: Annotated[str, Field(min_length=2, max_length=60)]
    bio: Annotated[str, Field(max_length=500)] = ""
    birth_year: Annotated[int, Field(ge=1920, le=2100)]
    photo_url: str = Field(default="", alias="photoURL", max_length=1000)
    languages: Annotated[list[str], Field(max_length=6)] = Field(default_factory=lambda: ["bg"])
    preferences: Preferences = Field(default_factory=Preferences)

    @field_validator("phone")
    @classmethod
    def phone_format(cls, value: str) -> str:
        if not PHONE_RE.match(value):
            raise ValueError("невалиден телефонен номер")
        return value.replace(" ", "")

    @field_validator("photo_url")
    @classmethod
    def photo_host(cls, value: str) -> str:
        return validate_photo_url(value)


class Me(User):
    is_admin: bool = False


class Badges(CamelModel):
    email: bool
    phone: bool
    photo: bool

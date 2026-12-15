"""Чат, известия, отзиви и доклади."""

from datetime import datetime
from enum import StrEnum
from typing import Annotated, Any

from pydantic import Field

from app.schemas.common import CamelModel, Document, utcnow
from app.schemas.user import Badges, Preferences, Rating
from app.schemas.vehicle import PublicVehicle


class ConversationType(StrEnum):
    DIRECT = "direct"
    GROUP = "group"


class Participant(CamelModel):
    name: str
    photo_url: str = Field(default="", alias="photoURL")


class Conversation(Document):
    type: ConversationType
    trip_id: str
    participant_ids: list[str]
    participants: dict[str, Participant] = Field(default_factory=dict)
    title: str = ""
    last_message: str = ""
    last_message_at: datetime = Field(default_factory=utcnow)
    unread: dict[str, int] = Field(default_factory=dict)


class Message(Document):
    sender_id: str
    text: str
    created_at: datetime = Field(default_factory=utcnow)
    read_by: list[str] = Field(default_factory=list)


class ConversationCreate(CamelModel):
    trip_id: Annotated[str, Field(min_length=1, max_length=128)]
    type: ConversationType = ConversationType.DIRECT
    other_user_id: Annotated[str, Field(max_length=128)] = ""


class ConversationCreated(CamelModel):
    id: str


class MessageCreate(CamelModel):
    text: Annotated[str, Field(min_length=1, max_length=2000)]


class NotificationType(StrEnum):
    BOOKING_REQUESTED = "booking_requested"
    BOOKING_CONFIRMED = "booking_confirmed"
    BOOKING_ACCEPTED = "booking_accepted"
    BOOKING_REJECTED = "booking_rejected"
    BOOKING_EXPIRED = "booking_expired"
    BOOKING_CANCELLED = "booking_cancelled"
    PRICE_CHANGED = "price_changed"
    PRICE_CHANGE_REQUESTED = "price_change_requested"
    PRICE_ACCEPTED = "price_accepted"
    PRICE_REJECTED = "price_rejected"
    TIME_CHANGED = "time_changed"
    TRIP_CANCELLED = "trip_cancelled"
    NEW_MESSAGE = "new_message"
    DEPARTURE_REMINDER = "departure_reminder"
    REVIEW_INVITE = "review_invite"
    REVIEW_PUBLISHED = "review_published"
    SAVED_SEARCH_MATCH = "saved_search_match"


class Notification(Document):
    user_id: str
    type: NotificationType
    payload: dict[str, Any] = Field(default_factory=dict)
    read: bool = False
    created_at: datetime = Field(default_factory=utcnow)


class ReviewRole(StrEnum):
    DRIVER = "driver"  # отзивът е за шофьор
    PASSENGER = "passenger"  # отзивът е за пътник


REVIEW_TAGS = ("punctual", "safe_driving", "pleasant_talk", "clean_car", "polite")


class Review(Document):
    trip_id: str
    booking_id: str
    author_id: str
    author_name: str = ""
    target_id: str
    role: ReviewRole
    stars: int
    text: str = ""
    tags: list[str] = Field(default_factory=list)
    published: bool = False
    created_at: datetime = Field(default_factory=utcnow)


class ReviewCreate(CamelModel):
    booking_id: Annotated[str, Field(min_length=1, max_length=128)]
    stars: Annotated[int, Field(ge=1, le=5)]
    text: Annotated[str, Field(max_length=1000)] = ""
    tags: Annotated[list[str], Field(max_length=5)] = Field(default_factory=list)


class PendingReview(CamelModel):
    booking_id: str
    trip_id: str
    target_id: str
    target_name: str
    role: ReviewRole
    origin_city: str
    destination_city: str
    departure_at: datetime


class PendingReviews(CamelModel):
    items: list[PendingReview]


class PublicProfile(CamelModel):
    id: str
    display_name: str
    photo_url: str = Field(default="", alias="photoURL")
    city: str
    bio: str
    member_since: datetime
    languages: list[str]
    rating_as_driver: Rating
    rating_as_passenger: Rating
    badges: Badges
    preferences: Preferences
    vehicles: list[PublicVehicle]
    trips_completed: int
    cancellation_rate: float
    reviews: list[Review]
    blocked_by_me: bool = False


class ReportTarget(StrEnum):
    USER = "user"
    TRIP = "trip"


class ReportCreate(CamelModel):
    target_type: ReportTarget
    target_id: Annotated[str, Field(min_length=1, max_length=128)]
    reason: Annotated[str, Field(min_length=5, max_length=1000)]


class ReportStatus(StrEnum):
    OPEN = "open"
    RESOLVED = "resolved"
    DISMISSED = "dismissed"


class Report(Document):
    reporter_id: str
    target_type: ReportTarget
    target_id: str
    reason: str
    status: ReportStatus = ReportStatus.OPEN
    created_at: datetime = Field(default_factory=utcnow)

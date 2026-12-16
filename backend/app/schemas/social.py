"""Чат, известия, отзиви и доклади."""

from datetime import datetime
from enum import StrEnum
from typing import Annotated, Any

from pydantic import Field, model_validator

from app.schemas.common import CamelModel, Document, utcnow
from app.schemas.user import Badges, Preferences, Rating
from app.schemas.vehicle import PublicVehicle


class ConversationType(StrEnum):
    DIRECT = "direct"
    GROUP = "group"
    FRIEND = "friend"  # между приятели, без пътуване


class Participant(CamelModel):
    name: str
    photo_url: str = Field(default="", alias="photoURL")


class Conversation(Document):
    type: ConversationType
    trip_id: str = ""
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
    trip_id: Annotated[str, Field(max_length=128)] = ""
    type: ConversationType = ConversationType.DIRECT
    other_user_id: Annotated[str, Field(max_length=128)] = ""

    @model_validator(mode="after")
    def has_target(self) -> "ConversationCreate":
        friend = self.type == ConversationType.FRIEND
        if not (self.other_user_id if friend else self.trip_id):
            raise ValueError("изберете приятел" if friend else "изберете пътуване")
        return self


class ConversationCreated(CamelModel):
    id: str


class MessageCreate(CamelModel):
    text: Annotated[str, Field(min_length=1, max_length=2000)]


class FriendshipStatus(StrEnum):
    PENDING = "pending"
    ACCEPTED = "accepted"


class Friendship(Document):
    user_ids: list[str]
    requester_id: str
    status: FriendshipStatus = FriendshipStatus.PENDING
    created_at: datetime = Field(default_factory=utcnow)


class FriendshipState(StrEnum):
    """Приятелството, погледнато от единия потребител."""

    NONE = "none"
    INCOMING = "incoming"
    OUTGOING = "outgoing"
    FRIENDS = "friends"


class FriendshipChange(CamelModel):
    friendship: FriendshipState


class Person(CamelModel):
    id: str
    name: str
    photo_url: str = Field(default="", alias="photoURL")
    city: str = ""
    friendship: FriendshipState


class People(CamelModel):
    items: list[Person]


class FriendList(CamelModel):
    friends: list[Person]
    incoming: list[Person]
    outgoing: list[Person]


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
    FRIEND_REQUESTED = "friend_requested"
    FRIEND_ACCEPTED = "friend_accepted"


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
    friendship: FriendshipState = FriendshipState.NONE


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

"""Repository клас за всяка таблица (виж supabase/migrations)."""

from datetime import timedelta
from typing import Any

from app.repositories.base import Database, Json, Repository
from app.schemas.admin import AppConfig
from app.schemas.booking import Booking
from app.schemas.common import utcnow
from app.schemas.search import SavedSearch
from app.schemas.social import (
    Conversation,
    Friendship,
    Message,
    Notification,
    Report,
    Review,
)
from app.schemas.trip import Trip
from app.schemas.user import User
from app.schemas.vehicle import Vehicle


class UserRepository(Repository[User]):
    model = User
    table = "users"


class VehicleRepository(Repository[Vehicle]):
    """Колите на един потребител."""

    model = Vehicle
    table = "vehicles"

    def __init__(self, db: Database, user_id: str) -> None:
        super().__init__(db)
        self.scope = ("user_id", user_id)


class TripRepository(Repository[Trip]):
    model = Trip
    table = "trips"


class BookingRepository(Repository[Booking]):
    model = Booking
    table = "bookings"


class ConversationRepository(Repository[Conversation]):
    model = Conversation
    table = "conversations"


class MessageRepository(Repository[Message]):
    """Съобщенията на един разговор."""

    model = Message
    table = "messages"

    def __init__(self, db: Database, conversation_id: str) -> None:
        super().__init__(db)
        self.scope = ("conversation_id", conversation_id)


class FriendshipRepository(Repository[Friendship]):
    model = Friendship
    table = "friendships"


class ReviewRepository(Repository[Review]):
    model = Review
    table = "reviews"


class NotificationRepository(Repository[Notification]):
    model = Notification
    table = "notifications"


class SavedSearchRepository(Repository[SavedSearch]):
    model = SavedSearch
    table = "saved_searches"


class ReportRepository(Repository[Report]):
    model = Report
    table = "reports"


class ConfigRepository:
    """Един ред с id = 'app'."""

    def __init__(self, db: Database) -> None:
        self.db = db

    def get(self) -> AppConfig:
        rows = self.db.select("app_config", [("id", "==", "app")], limit=1)
        return AppConfig.model_validate(rows[0] if rows else {})

    def save(self, config: AppConfig) -> None:
        self.db.upsert("app_config", [{"id": "app", **config.model_dump(by_alias=False)}])


class CacheRepository:
    """Кеш с TTL; изтеклите редове се трият от cron."""

    def __init__(self, db: Database, table: str, ttl: timedelta) -> None:
        self.db = db
        self.table = table
        self.ttl = ttl

    def get(self, key: str) -> dict[str, Any] | None:
        rows = self.db.select(
            self.table, [("id", "==", key), ("expires_at", ">", utcnow())], limit=1
        )
        if not rows:
            return None
        value: dict[str, Any] = rows[0]["value"]
        return value

    def put(self, key: str, value: dict[str, Any]) -> None:
        self.db.upsert(
            self.table, [{"id": key, "value": Json(value), "expires_at": utcnow() + self.ttl}]
        )

    def purge(self) -> None:
        self.db.delete(self.table, [("expires_at", "<=", utcnow())])


class RateRepository:
    """Брояч на действия в прозорец от една минута, общ за всички инстанции."""

    def __init__(self, db: Database) -> None:
        self.db = db

    def hit(self, key: str, limit: int) -> bool:
        return self.db.rate_hit(key, limit, timedelta(minutes=1))

    def purge(self) -> None:
        self.db.delete("rate_limits", [("expires_at", "<=", utcnow())])

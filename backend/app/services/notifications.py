"""Известията се създават само тук. Клиентът ги получава в реално време от Supabase Realtime."""

from typing import Any

from app.repositories.base import Database
from app.repositories.collections import NotificationRepository
from app.schemas.social import Notification, NotificationType
from app.schemas.trip import Trip


def trip_payload(trip: Trip, **extra: Any) -> dict[str, Any]:
    return {
        "tripId": trip.id,
        "originCity": trip.origin_city,
        "destinationCity": trip.destination_city,
        "departureAt": trip.departure_at.isoformat(),
        **extra,
    }


class NotificationService:
    def __init__(self, db: Database) -> None:
        self.repo = NotificationRepository(db)

    def notify(
        self,
        user_id: str,
        kind: NotificationType,
        payload: dict[str, Any],
        *,
        doc_id: str = "",
        tx: Any = None,
    ) -> None:
        self.repo.save(Notification(id=doc_id, user_id=user_id, type=kind, payload=payload), tx=tx)

    def notify_once(
        self, user_id: str, kind: NotificationType, payload: dict[str, Any], doc_id: str
    ) -> bool:
        if self.repo.get(doc_id) is not None:
            return False
        self.notify(user_id, kind, payload, doc_id=doc_id)
        return True

    def mark_all_read(self, user_id: str) -> None:
        for item in self.repo.find([("userId", "==", user_id), ("read", "==", False)], limit=400):
            self.repo.update(item.id, {"read": True})

    def mark_read(self, user_id: str, notification_id: str) -> None:
        item = self.repo.get(notification_id)
        if item is not None and item.user_id == user_id:
            self.repo.update(item.id, {"read": True})

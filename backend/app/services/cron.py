"""Периодични задачи. Всяка е идемпотентна и може да се пуска колкото често е нужно."""

from datetime import timedelta
from typing import Any

from app.repositories.base import Database
from app.repositories.collections import (
    BookingRepository,
    CacheRepository,
    RateRepository,
    TripRepository,
    UserRepository,
)
from app.schemas.booking import BookingStatus
from app.schemas.common import utcnow
from app.schemas.social import NotificationType
from app.schemas.trip import TripStatus
from app.services.bookings import BookingService
from app.services.notifications import NotificationService, trip_payload
from app.services.reviews import REVIEW_DELAY, ReviewService

REMINDER_WINDOW = timedelta(hours=2, minutes=15)
LIMIT = 200


class CronService:
    def __init__(self, db: Database) -> None:
        self.db = db
        self.trips = TripRepository(db)
        self.bookings = BookingRepository(db)
        self.users = UserRepository(db)
        self.notifications = NotificationService(db)

    def expire_bookings(self) -> int:
        return BookingService(self.db).expire_due()

    def publish_reviews(self) -> int:
        return ReviewService(self.db).publish_due()

    def complete_trips(self) -> int:
        completed = 0
        for status in (TripStatus.ACTIVE, TripStatus.FULL):
            for trip in self.trips.find(
                [("status", "==", status), ("arrivalAt", "<=", utcnow())], limit=LIMIT
            ):
                completed += self._complete(trip.id)
        return completed

    def _complete(self, trip_id: str) -> bool:
        def operation(tx: Any) -> bool:
            trip = self.trips.get(trip_id, tx)
            if trip is None or trip.status not in (TripStatus.ACTIVE, TripStatus.FULL):
                return False
            bookings = self.bookings.find([("tripId", "==", trip_id)], tx=tx)
            accepted = [b for b in bookings if b.status == BookingStatus.ACCEPTED]
            pending = [b for b in bookings if b.status == BookingStatus.PENDING]
            riders = (
                [trip.driver_id, *dict.fromkeys(b.passenger_id for b in accepted)]
                if accepted
                else []
            )
            users = [user for uid in riders if (user := self.users.get(uid, tx))]

            self.trips.update(trip_id, {"status": TripStatus.COMPLETED}, tx)
            for booking in accepted:
                self.bookings.update(
                    booking.id, {"status": BookingStatus.COMPLETED, "updatedAt": utcnow()}, tx
                )
            for booking in pending:
                self.bookings.update(
                    booking.id,
                    {"status": BookingStatus.REJECTED, "expired": True, "updatedAt": utcnow()},
                    tx,
                )
            for user in users:
                done = user.trips_completed + 1
                self.users.update(
                    user.id,
                    {
                        "tripsCompleted": done,
                        "cancellationRate": round(
                            user.late_cancellations / (user.late_cancellations + done), 3
                        ),
                    },
                    tx,
                )
            return True

        return self.db.run_transaction(operation)

    def send_reminders(self) -> int:
        sent = 0
        for status in (TripStatus.ACTIVE, TripStatus.FULL):
            for trip in self.trips.find(
                [
                    ("status", "==", status),
                    ("departureAt", ">", utcnow()),
                    ("departureAt", "<=", utcnow() + REMINDER_WINDOW),
                ],
                limit=LIMIT,
            ):
                riders = [
                    b.passenger_id
                    for b in self.bookings.find([("tripId", "==", trip.id)])
                    if b.status == BookingStatus.ACCEPTED
                ]
                if not riders:
                    continue
                for uid in (trip.driver_id, *riders):
                    sent += self.notifications.notify_once(
                        uid,
                        NotificationType.DEPARTURE_REMINDER,
                        trip_payload(trip),
                        f"reminder_{trip.id}_{uid}",
                    )
        return sent

    def send_review_invites(self) -> int:
        sent = 0
        for trip in self.trips.find(
            [
                ("status", "==", TripStatus.COMPLETED),
                ("arrivalAt", "<=", utcnow() - REVIEW_DELAY),
                ("arrivalAt", ">", utcnow() - timedelta(days=3)),
            ],
            limit=LIMIT,
        ):
            riders = [
                b.passenger_id
                for b in self.bookings.find([("tripId", "==", trip.id)])
                if b.status == BookingStatus.COMPLETED
            ]
            if not riders:
                continue
            for uid in (trip.driver_id, *riders):
                sent += self.notifications.notify_once(
                    uid,
                    NotificationType.REVIEW_INVITE,
                    trip_payload(trip),
                    f"review_{trip.id}_{uid}",
                )
        return sent

    def purge_expired(self) -> int:
        """Трие изтекъл кеш на картовата услуга и стари броячи за лимити."""
        for table in ("cache_geocode", "cache_routes"):
            CacheRepository(self.db, table, timedelta(0)).purge()
        RateRepository(self.db).purge()
        return 1

    def run_all(self) -> dict[str, int]:
        return {
            "purged": self.purge_expired(),
            "expiredBookings": self.expire_bookings(),
            "reminders": self.send_reminders(),
            "completedTrips": self.complete_trips(),
            "reviewInvites": self.send_review_invites(),
            "publishedReviews": self.publish_reviews(),
        }

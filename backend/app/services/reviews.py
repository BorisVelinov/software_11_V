"""Отзиви. Стават видими, когато и двете страни ги оставят, или след 14 дни."""

from datetime import datetime, timedelta
from typing import Any

from app.core.errors import AppError, ConflictError, ForbiddenError, NotFoundError
from app.repositories.base import Database
from app.repositories.collections import (
    BookingRepository,
    ReviewRepository,
    TripRepository,
    UserRepository,
)
from app.schemas.booking import Booking, BookingStatus
from app.schemas.common import utcnow
from app.schemas.social import (
    REVIEW_TAGS,
    NotificationType,
    PendingReview,
    Review,
    ReviewCreate,
    ReviewRole,
)
from app.schemas.trip import Trip
from app.schemas.user import Rating, User
from app.services.notifications import NotificationService, trip_payload
from app.services.trips import TripService

REVIEW_DELAY = timedelta(hours=2)
BLIND_PERIOD = timedelta(days=14)
REVIEW_WINDOW = timedelta(days=30)
REVIEWABLE = (BookingStatus.ACCEPTED, BookingStatus.COMPLETED)


def review_open(arrival_at: datetime) -> bool:
    return arrival_at + REVIEW_DELAY <= utcnow() <= arrival_at + REVIEW_WINDOW


def add_rating(rating: Rating, stars: int) -> dict[str, Any]:
    count = rating.count + 1
    return {"avg": round((rating.avg * rating.count + stars) / count, 3), "count": count}


def rating_fields(user: User, role: ReviewRole, stars: int) -> dict[str, Any]:
    if role == ReviewRole.DRIVER:
        return {"ratingAsDriver": add_rating(user.rating_as_driver, stars)}
    return {"ratingAsPassenger": add_rating(user.rating_as_passenger, stars)}


class ReviewService:
    def __init__(self, db: Database) -> None:
        self.db = db
        self.reviews = ReviewRepository(db)
        self.bookings = BookingRepository(db)
        self.trips = TripRepository(db)
        self.users = UserRepository(db)
        self.notifications = NotificationService(db)

    def pending(self, user_id: str) -> list[PendingReview]:
        bookings = self.bookings.find([("passengerId", "==", user_id)]) + self.bookings.find(
            [("driverId", "==", user_id)]
        )
        items = []
        for booking in bookings:
            if booking.status not in REVIEWABLE or booking.departure_at > utcnow():
                continue
            trip = self.trips.get(booking.trip_id)
            if trip is None or not review_open(trip.arrival_at):
                continue
            if self.reviews.get(f"{booking.id}_{user_id}"):
                continue
            as_passenger = booking.passenger_id == user_id
            items.append(
                PendingReview(
                    booking_id=booking.id,
                    trip_id=trip.id,
                    target_id=booking.driver_id if as_passenger else booking.passenger_id,
                    target_name=trip.driver_snapshot.name
                    if as_passenger
                    else booking.passenger_name,
                    role=ReviewRole.DRIVER if as_passenger else ReviewRole.PASSENGER,
                    origin_city=trip.origin_city,
                    destination_city=trip.destination_city,
                    departure_at=trip.departure_at,
                )
            )
        return items

    def _load(self, booking_id: str, tx: Any) -> tuple[Booking, Trip]:
        booking = self.bookings.get(booking_id, tx)
        trip = self.trips.get(booking.trip_id, tx) if booking else None
        if booking is None or trip is None:
            raise NotFoundError("Резервацията не е намерена.")
        return booking, trip

    def create(self, author_id: str, data: ReviewCreate) -> Review:
        if any(tag not in REVIEW_TAGS for tag in data.tags):
            raise AppError("invalid_tag", "Непознат етикет.")

        def operation(tx: Any) -> tuple[Review, bool]:
            booking, trip = self._load(data.booking_id, tx)
            if author_id not in (booking.passenger_id, booking.driver_id):
                raise ForbiddenError()
            if booking.status not in REVIEWABLE or not review_open(trip.arrival_at):
                raise AppError("review_closed", "За тази резервация не може да се оставя отзив.")
            as_passenger = author_id == booking.passenger_id
            target_id = booking.driver_id if as_passenger else booking.passenger_id
            review_id = f"{booking.id}_{author_id}"
            if self.reviews.get(review_id, tx):
                raise ConflictError("Вече сте оставили отзив.")
            other = self.reviews.get(f"{booking.id}_{target_id}", tx)
            author = self.users.get(author_id, tx)
            target = self.users.get(target_id, tx)

            review = Review(
                id=review_id,
                trip_id=trip.id,
                booking_id=booking.id,
                author_id=author_id,
                author_name=author.display_name if author else "",
                target_id=target_id,
                role=ReviewRole.DRIVER if as_passenger else ReviewRole.PASSENGER,
                stars=data.stars,
                text=data.text,
                tags=data.tags,
                published=other is not None,
            )
            self.reviews.save(review, tx)
            if other is None:
                return review, False

            if target:
                self.users.update(target_id, rating_fields(target, review.role, review.stars), tx)
            if not other.published:
                self.reviews.update(other.id, {"published": True}, tx)
                if author:
                    self.users.update(author_id, rating_fields(author, other.role, other.stars), tx)
            for uid in (target_id, author_id):
                self.notifications.notify(
                    uid, NotificationType.REVIEW_PUBLISHED, trip_payload(trip), tx=tx
                )
            return review, True

        review, published = self.db.run_transaction(operation)
        if published:
            for uid in (review.author_id, review.target_id):
                TripService(self.db).refresh_driver_snapshot(uid)
        return review

    def publish(self, review_id: str) -> bool:
        def operation(tx: Any) -> str:
            review = self.reviews.get(review_id, tx)
            if review is None or review.published:
                return ""
            target = self.users.get(review.target_id, tx)
            self.reviews.update(review.id, {"published": True}, tx)
            if target:
                self.users.update(target.id, rating_fields(target, review.role, review.stars), tx)
            return review.target_id

        target_id = self.db.run_transaction(operation)
        if target_id:
            TripService(self.db).refresh_driver_snapshot(target_id)
        return bool(target_id)

    def publish_due(self, limit: int = 200) -> int:
        due = self.reviews.find(
            [("published", "==", False), ("createdAt", "<=", utcnow() - BLIND_PERIOD)],
            limit=limit,
        )
        return sum(self.publish(review.id) for review in due)

    def for_user(self, user_id: str, limit: int = 50) -> list[Review]:
        items = self.reviews.find([("targetId", "==", user_id), ("published", "==", True)])
        return sorted(items, key=lambda item: item.created_at, reverse=True)[:limit]

"""Резервации. Всяка промяна на места минава през транзакция със заключен ред на пътуването."""

from datetime import datetime, timedelta
from typing import Any

from app.core.errors import AppError, ConflictError, ForbiddenError, NotFoundError
from app.repositories.base import Database
from app.repositories.collections import (
    BookingRepository,
    ConfigRepository,
    TripRepository,
    UserRepository,
)
from app.schemas.booking import HOLDING, Booking, BookingCreate, BookingStatus, BookingWithTrip
from app.schemas.common import utcnow
from app.schemas.social import NotificationType
from app.schemas.trip import BookingMode, Trip, TripStatus
from app.schemas.user import User
from app.services import pricing
from app.services.conversations import ConversationService
from app.services.notifications import NotificationService, trip_payload
from app.services.route_matching import legs, seats_available

APPROVAL_WINDOW = timedelta(hours=12)
FREE_CANCELLATION = timedelta(hours=24)


def booking_expiry(created_at: datetime, departure_at: datetime) -> datetime:
    """12 часа или до 1 час преди тръгване, което настъпи първо."""
    deadline = min(created_at + APPROVAL_WINDOW, departure_at - timedelta(hours=1))
    return deadline if deadline > created_at else departure_at


def late_cancellation_fields(user: User) -> dict[str, Any]:
    late = user.late_cancellations + 1
    return {
        "lateCancellations": late,
        "cancellationRate": round(late / (late + user.trips_completed), 3),
    }


def seat_fields(trip: Trip, start: int, end: int, delta: int) -> dict[str, Any]:
    """Нова заетост на сегментите; delta < 0 заема места."""
    seats = dict(trip.segment_seats)
    for key in legs(start, end):
        seats[key] = seats.get(key, 0) + delta
    fields: dict[str, Any] = {"segmentSeats": seats}
    if trip.status in (TripStatus.ACTIVE, TripStatus.FULL):
        fields["status"] = TripStatus.FULL if max(seats.values()) == 0 else TripStatus.ACTIVE
    return fields


class BookingService:
    def __init__(self, db: Database) -> None:
        self.db = db
        self.bookings = BookingRepository(db)
        self.trips = TripRepository(db)
        self.users = UserRepository(db)
        self.config = ConfigRepository(db)
        self.notifications = NotificationService(db)
        self.conversations = ConversationService(db)

    def _load(self, booking_id: str, tx: Any) -> tuple[Booking, Trip]:
        booking = self.bookings.get(booking_id, tx)
        if booking is None:
            raise NotFoundError("Резервацията не е намерена.")
        trip = self.trips.get(booking.trip_id, tx)
        if trip is None:
            raise NotFoundError("Пътуването не е намерено.")
        return booking, trip

    def _payload(self, trip: Trip, booking: Booking, actor: str, **extra: Any) -> dict[str, Any]:
        return trip_payload(trip, bookingId=booking.id, actorName=actor, **extra)

    def create(self, passenger_id: str, data: BookingCreate) -> Booking:
        booking_id = self.bookings.new_id()

        def operation(tx: Any) -> Booking:
            trip = self.trips.get(data.trip_id, tx)
            passenger = self.users.get(passenger_id, tx)
            if trip is None or trip.hidden:
                raise NotFoundError("Пътуването не е намерено.")
            if passenger is None or not passenger.onboarded:
                raise AppError("onboarding_required", "Първо попълнете профила си.", 403)
            driver = self.users.get(trip.driver_id, tx)
            existing = self.bookings.find(
                [("tripId", "==", trip.id), ("passengerId", "==", passenger_id)], tx=tx
            )

            if trip.driver_id == passenger_id:
                raise AppError("own_trip", "Не можете да резервирате собственото си пътуване.")
            if (driver and passenger_id in driver.blocked_user_ids) or (
                trip.driver_id in passenger.blocked_user_ids
            ):
                raise ForbiddenError("Не можете да резервирате при този потребител.")
            if trip.status not in (TripStatus.ACTIVE, TripStatus.FULL):
                raise AppError("trip_closed", "Пътуването не приема резервации.")
            if trip.departure_at <= utcnow():
                raise AppError("trip_departed", "Пътуването вече е тръгнало.")
            if not data.from_stop_index < data.to_stop_index < len(trip.stops):
                raise AppError("invalid_segment", "Невалиден участък от маршрута.")
            if any(item.status in HOLDING for item in existing):
                raise ConflictError("Вече имате резервация за това пътуване.", "already_booked")
            if seats_available(trip, data.from_stop_index, data.to_stop_index) < data.seats:
                raise ConflictError("Няма достатъчно свободни места.", "no_seats")

            now = utcnow()
            instant = trip.booking_mode == BookingMode.INSTANT
            price = trip.segment_prices[f"{data.from_stop_index}-{data.to_stop_index}"]
            booking = Booking(
                id=booking_id,
                trip_id=trip.id,
                passenger_id=passenger_id,
                driver_id=trip.driver_id,
                passenger_name=passenger.display_name,
                passenger_photo_url=passenger.photo_url,
                from_stop_index=data.from_stop_index,
                to_stop_index=data.to_stop_index,
                seats=data.seats,
                price_cents=price,
                original_price_cents=price,
                status=BookingStatus.ACCEPTED if instant else BookingStatus.PENDING,
                note=data.note,
                expires_at=None if instant else booking_expiry(now, trip.departure_at),
                departure_at=trip.departure_at,
                created_at=now,
                updated_at=now,
            )
            self.bookings.save(booking, tx)
            self.trips.update(
                trip.id,
                seat_fields(trip, data.from_stop_index, data.to_stop_index, -data.seats),
                tx,
            )
            self.notifications.notify(
                trip.driver_id,
                NotificationType.BOOKING_CONFIRMED
                if instant
                else NotificationType.BOOKING_REQUESTED,
                self._payload(trip, booking, passenger.display_name),
                tx=tx,
            )
            return booking

        booking = self.db.run_transaction(operation)
        self.conversations.sync_group(booking.trip_id)
        return booking

    def accept(self, booking_id: str, driver_id: str) -> Booking:
        def operation(tx: Any) -> Booking:
            booking, trip = self._load(booking_id, tx)
            if booking.driver_id != driver_id:
                raise ForbiddenError()
            if booking.status != BookingStatus.PENDING:
                raise ConflictError("Заявката вече е обработена.")
            if booking.expires_at and booking.expires_at <= utcnow():
                raise ConflictError("Заявката е изтекла.", "expired")
            booking.status = BookingStatus.ACCEPTED
            booking.updated_at = utcnow()
            self.bookings.save(booking, tx)
            self.notifications.notify(
                booking.passenger_id,
                NotificationType.BOOKING_ACCEPTED,
                self._payload(trip, booking, trip.driver_snapshot.name),
                tx=tx,
            )
            return booking

        booking = self.db.run_transaction(operation)
        self.conversations.sync_group(booking.trip_id)
        return booking

    def _release(
        self,
        booking: Booking,
        trip: Trip,
        status: BookingStatus,
        tx: Any,
        *,
        expired: bool = False,
    ) -> None:
        booking.status = status
        booking.expired = expired
        booking.price_change_pending = None
        booking.updated_at = utcnow()
        self.bookings.save(booking, tx)
        self.trips.update(
            trip.id,
            seat_fields(trip, booking.from_stop_index, booking.to_stop_index, booking.seats),
            tx,
        )

    def reject(self, booking_id: str, driver_id: str) -> Booking:
        def operation(tx: Any) -> Booking:
            booking, trip = self._load(booking_id, tx)
            if booking.driver_id != driver_id:
                raise ForbiddenError()
            if booking.status != BookingStatus.PENDING:
                raise ConflictError("Заявката вече е обработена.")
            self._release(booking, trip, BookingStatus.REJECTED, tx)
            self.notifications.notify(
                booking.passenger_id,
                NotificationType.BOOKING_REJECTED,
                self._payload(trip, booking, trip.driver_snapshot.name),
                tx=tx,
            )
            return booking

        return self.db.run_transaction(operation)

    def expire(self, booking_id: str) -> bool:
        def operation(tx: Any) -> bool:
            booking, trip = self._load(booking_id, tx)
            if booking.status != BookingStatus.PENDING or not booking.expires_at:
                return False
            if booking.expires_at > utcnow():
                return False
            self._release(booking, trip, BookingStatus.REJECTED, tx, expired=True)
            self.notifications.notify(
                booking.passenger_id,
                NotificationType.BOOKING_EXPIRED,
                self._payload(trip, booking, trip.driver_snapshot.name),
                tx=tx,
            )
            return True

        return self.db.run_transaction(operation)

    def expire_due(self, limit: int = 200) -> int:
        due = self.bookings.find(
            [("status", "==", BookingStatus.PENDING), ("expiresAt", "<=", utcnow())], limit=limit
        )
        return sum(self.expire(booking.id) for booking in due)

    def cancel(self, booking_id: str, user_id: str) -> Booking:
        def operation(tx: Any) -> Booking:
            booking, trip = self._load(booking_id, tx)
            if user_id not in (booking.passenger_id, booking.driver_id):
                raise ForbiddenError()
            if booking.status not in HOLDING:
                raise ConflictError("Резервацията вече е приключена.")
            if trip.departure_at <= utcnow():
                raise AppError("trip_departed", "Пътуването вече е тръгнало.")
            actor = self.users.get(user_id, tx)
            by_driver = user_id == booking.driver_id
            # Отказ заради предложена по-висока цена не се брои за късен.
            late = (
                booking.status == BookingStatus.ACCEPTED
                and booking.price_change_pending is None
                and trip.departure_at - utcnow() < FREE_CANCELLATION
            )
            self._release(
                booking,
                trip,
                BookingStatus.CANCELLED_BY_DRIVER
                if by_driver
                else BookingStatus.CANCELLED_BY_PASSENGER,
                tx,
            )
            if late and actor:
                self.users.update(user_id, late_cancellation_fields(actor), tx)
            self.notifications.notify(
                booking.passenger_id if by_driver else booking.driver_id,
                NotificationType.BOOKING_CANCELLED,
                self._payload(trip, booking, actor.display_name if actor else ""),
                tx=tx,
            )
            return booking

        booking = self.db.run_transaction(operation)
        self.conversations.sync_group(booking.trip_id)
        return booking

    def change_price(self, booking_id: str, driver_id: str, price_cents: int) -> Booking:
        multiplier = self.config.get().price_cap_multiplier

        def operation(tx: Any) -> Booking:
            booking, trip = self._load(booking_id, tx)
            if booking.driver_id != driver_id:
                raise ForbiddenError()
            if booking.status not in HOLDING or trip.departure_at <= utcnow():
                raise ConflictError("Цената на тази резервация вече не може да се променя.")
            full = f"0-{len(trip.stops) - 1}"
            share = (
                trip.stops[booking.to_stop_index].distance_km
                - trip.stops[booking.from_stop_index].distance_km
            ) / (trip.stops[-1].distance_km or 1)
            segment_suggested = (
                trip.suggested_price_cents
                if f"{booking.from_stop_index}-{booking.to_stop_index}" == full
                else pricing.round_price(trip.suggested_price_cents * share)
            )
            cap = pricing.price_cap_cents(segment_suggested, multiplier)
            if price_cents > cap:
                raise AppError(
                    "price_above_cap", f"Максималната цена за този участък е {cap / 100:.2f} €."
                )
            higher = price_cents > booking.price_cents
            if higher:
                booking.price_change_pending = price_cents
            else:
                booking.price_cents = price_cents
                booking.price_change_pending = None
            booking.updated_at = utcnow()
            self.bookings.save(booking, tx)
            self.notifications.notify(
                booking.passenger_id,
                NotificationType.PRICE_CHANGE_REQUESTED
                if higher
                else NotificationType.PRICE_CHANGED,
                self._payload(trip, booking, trip.driver_snapshot.name, priceCents=price_cents),
                tx=tx,
            )
            return booking

        return self.db.run_transaction(operation)

    def answer_price(self, booking_id: str, passenger_id: str, accept: bool) -> Booking:
        def operation(tx: Any) -> Booking:
            booking, trip = self._load(booking_id, tx)
            if booking.passenger_id != passenger_id:
                raise ForbiddenError()
            if booking.status not in HOLDING or booking.price_change_pending is None:
                raise ConflictError("Няма чакаща промяна на цената.")
            offered = booking.price_change_pending
            if accept:
                booking.price_cents = offered
            booking.price_change_pending = None
            booking.updated_at = utcnow()
            self.bookings.save(booking, tx)
            self.notifications.notify(
                booking.driver_id,
                NotificationType.PRICE_ACCEPTED if accept else NotificationType.PRICE_REJECTED,
                self._payload(trip, booking, booking.passenger_name, priceCents=offered),
                tx=tx,
            )
            return booking

        return self.db.run_transaction(operation)

    def mark_no_show(self, booking_id: str, driver_id: str) -> Booking:
        def operation(tx: Any) -> Booking:
            booking, trip = self._load(booking_id, tx)
            if booking.driver_id != driver_id:
                raise ForbiddenError()
            if booking.status not in (BookingStatus.ACCEPTED, BookingStatus.COMPLETED):
                raise ConflictError("Само потвърдена резервация може да се отбележи.")
            if trip.departure_at > utcnow():
                raise AppError("too_early", "Пътуването още не е тръгнало.")
            booking.status = BookingStatus.NO_SHOW
            booking.updated_at = utcnow()
            self.bookings.save(booking, tx)
            return booking

        return self.db.run_transaction(operation)

    def for_passenger(self, passenger_id: str) -> list[BookingWithTrip]:
        items = []
        for booking in self.bookings.find([("passengerId", "==", passenger_id)]):
            trip = self.trips.get(booking.trip_id)
            if trip:
                items.append(BookingWithTrip(booking=booking, trip=trip))
        return sorted(items, key=lambda item: item.trip.departure_at, reverse=True)

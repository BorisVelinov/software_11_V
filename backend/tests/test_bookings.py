from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta

import pytest

from app.core.errors import AppError
from app.repositories.base import Database
from app.repositories.collections import BookingRepository, TripRepository, UserRepository
from app.schemas.booking import BookingCreate, BookingStatus
from app.schemas.common import utcnow
from app.schemas.trip import BookingMode, TripStatus
from app.services.bookings import BookingService, booking_expiry
from tests.factories import make_trip, make_user


def setup(db: Database, *passengers: str, **trip_args: object) -> BookingService:
    make_user(db, "driver")
    for uid in passengers:
        make_user(db, uid)
    make_trip(db, **trip_args)  # type: ignore[arg-type]
    return BookingService(db)


def request(start: int = 0, end: int = 1, seats: int = 1) -> BookingCreate:
    return BookingCreate(trip_id="trip", from_stop_index=start, to_stop_index=end, seats=seats)


def seats_of(db: Database) -> dict[str, int]:
    trip = TripRepository(db).get("trip")
    assert trip
    return trip.segment_seats


def test_instant_booking_takes_only_its_segments(db: Database) -> None:
    service = setup(db, "ana", stops_at=(0, 1, 2, 3))
    booking = service.create("ana", request(1, 3, 2))
    assert booking.status == BookingStatus.ACCEPTED
    assert seats_of(db) == {"0-1": 3, "1-2": 1, "2-3": 1}


def test_concurrent_requests_never_overbook(db: Database) -> None:
    riders = [f"rider{i}" for i in range(12)]
    service = setup(db, *riders, seats=3)

    def book(uid: str) -> bool:
        try:
            service.create(uid, request())
        except AppError:
            return False
        return True

    with ThreadPoolExecutor(max_workers=12) as pool:
        assert sum(pool.map(book, riders)) == 3
    trip = TripRepository(db).get("trip")
    assert trip and trip.segment_seats == {"0-1": 0} and trip.status == TripStatus.FULL


def test_cannot_book_twice_or_own_trip(db: Database) -> None:
    service = setup(db, "ana")
    service.create("ana", request())
    with pytest.raises(AppError) as error:
        service.create("ana", request())
    assert error.value.code == "already_booked"
    with pytest.raises(AppError):
        service.create("driver", request())


def test_blocked_passenger(db: Database) -> None:
    service = setup(db, "ana")
    UserRepository(db).update("driver", {"blockedUserIds": ["ana"]})
    with pytest.raises(AppError) as error:
        service.create("ana", request())
    assert error.value.status == 403


def test_manual_flow_reject_restores_seats(db: Database) -> None:
    service = setup(db, "ana", mode=BookingMode.MANUAL)
    booking = service.create("ana", request(seats=2))
    assert booking.status == BookingStatus.PENDING
    assert seats_of(db)["0-1"] == 1
    with pytest.raises(AppError):
        service.accept(booking.id, "ana")
    service.reject(booking.id, "driver")
    assert seats_of(db)["0-1"] == 3


def test_pending_request_expires(db: Database) -> None:
    service = setup(db, "ana", mode=BookingMode.MANUAL)
    booking = service.create("ana", request())
    BookingRepository(db).update(booking.id, {"expiresAt": utcnow() - timedelta(minutes=1)})
    with pytest.raises(AppError):
        service.accept(booking.id, "driver")
    assert service.expire_due() == 1
    assert seats_of(db)["0-1"] == 3
    stored = BookingRepository(db).get(booking.id)
    assert stored and stored.expired and stored.status == BookingStatus.REJECTED


def test_expiry_deadline() -> None:
    now = utcnow()
    assert booking_expiry(now, now + timedelta(days=2)) == now + timedelta(hours=12)
    assert booking_expiry(now, now + timedelta(hours=5)) == now + timedelta(hours=4)
    assert booking_expiry(now, now + timedelta(minutes=30)) == now + timedelta(minutes=30)


def test_late_cancellation_counts(db: Database) -> None:
    service = setup(db, "ana", departure=utcnow() + timedelta(hours=3))
    booking = service.create("ana", request())
    service.cancel(booking.id, "ana")
    user = UserRepository(db).get("ana")
    assert user and user.late_cancellations == 1 and user.cancellation_rate == 1
    assert seats_of(db)["0-1"] == 3


def test_individual_price(db: Database) -> None:
    service = setup(db, "ana")
    booking = service.create("ana", request())
    assert booking.price_cents == 1100
    lower = service.change_price(booking.id, "driver", 500)
    assert lower.price_cents == 500 and lower.price_change_pending is None
    higher = service.change_price(booking.id, "driver", 900)
    assert higher.price_cents == 500 and higher.price_change_pending == 900
    accepted = service.answer_price(booking.id, "ana", True)
    assert accepted.price_cents == 900 and accepted.price_change_pending is None
    with pytest.raises(AppError):
        service.change_price(booking.id, "driver", 5000)
    with pytest.raises(AppError):
        service.change_price(booking.id, "ana", 100)

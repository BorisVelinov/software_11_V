from fastapi import APIRouter, Depends, Request

from app.api.deps import get_db
from app.core.rate_limit import limiter
from app.core.security import CurrentUser, get_current_user
from app.repositories.base import Database
from app.schemas.booking import Booking, BookingCreate, PriceChange
from app.services.bookings import BookingService

router = APIRouter(prefix="/api/bookings", tags=["bookings"])


@router.post("", response_model=Booking, status_code=201)
@limiter.limit("20/minute")
def create_booking(
    request: Request,
    data: BookingCreate,
    user: CurrentUser = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> Booking:
    return BookingService(db).create(user.uid, data)


@router.post("/{booking_id}/accept", response_model=Booking)
def accept(
    booking_id: str,
    user: CurrentUser = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> Booking:
    return BookingService(db).accept(booking_id, user.uid)


@router.post("/{booking_id}/reject", response_model=Booking)
def reject(
    booking_id: str,
    user: CurrentUser = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> Booking:
    return BookingService(db).reject(booking_id, user.uid)


@router.post("/{booking_id}/cancel", response_model=Booking)
def cancel(
    booking_id: str,
    user: CurrentUser = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> Booking:
    return BookingService(db).cancel(booking_id, user.uid)


@router.patch("/{booking_id}/price", response_model=Booking)
def change_price(
    booking_id: str,
    data: PriceChange,
    user: CurrentUser = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> Booking:
    return BookingService(db).change_price(booking_id, user.uid, data.price_cents)


@router.post("/{booking_id}/price/accept", response_model=Booking)
def accept_price(
    booking_id: str,
    user: CurrentUser = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> Booking:
    return BookingService(db).answer_price(booking_id, user.uid, True)


@router.post("/{booking_id}/price/reject", response_model=Booking)
def reject_price(
    booking_id: str,
    user: CurrentUser = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> Booking:
    return BookingService(db).answer_price(booking_id, user.uid, False)


@router.post("/{booking_id}/no-show", response_model=Booking)
def no_show(
    booking_id: str,
    user: CurrentUser = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> Booking:
    return BookingService(db).mark_no_show(booking_id, user.uid)

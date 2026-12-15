from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request
from starlette.concurrency import run_in_threadpool

from app.api.deps import get_db, get_maps
from app.core.rate_limit import limiter
from app.core.security import CurrentUser, get_current_user, get_optional_user
from app.repositories.base import Database
from app.schemas.booking import MyTrips
from app.schemas.common import Ok
from app.schemas.geo import RoutePreviewResponse, RouteRequest
from app.schemas.trip import (
    PopularRoutes,
    Trip,
    TripCreate,
    TripCreated,
    TripDetail,
    TripList,
    TripPrivate,
    TripUpdate,
)
from app.services.arcgis_client import ArcgisClient
from app.services.bookings import BookingService
from app.services.trips import TripService, check_departure

router = APIRouter(prefix="/api", tags=["trips"])


@router.post("/route/preview", response_model=RoutePreviewResponse)
@limiter.limit("30/minute")
async def preview_route(
    request: Request,
    data: RouteRequest,
    user: CurrentUser = Depends(get_current_user),
    db: Database = Depends(get_db),
    maps: ArcgisClient = Depends(get_maps),
) -> RoutePreviewResponse:
    routes = await maps.directions([(s.lat, s.lng) for s in data.stops])
    return await run_in_threadpool(TripService(db).preview, routes, data)


@router.post("/trips", response_model=TripCreated, status_code=201)
@limiter.limit("10/minute")
async def create_trip(
    request: Request,
    data: TripCreate,
    user: CurrentUser = Depends(get_current_user),
    db: Database = Depends(get_db),
    maps: ArcgisClient = Depends(get_maps),
) -> TripCreated:
    check_departure(data.departure_at)
    routes = await maps.directions([(s.lat, s.lng) for s in data.stops])
    ids = await run_in_threadpool(TripService(db).create, user.uid, data, routes)
    return TripCreated(ids=ids)


@router.get("/trips", response_model=TripList)
def upcoming_trips(
    limit: Annotated[int, Query(ge=1, le=50)] = 20, db: Database = Depends(get_db)
) -> TripList:
    return TripList(trips=TripService(db).upcoming(limit))


@router.get("/trips/popular", response_model=PopularRoutes)
def popular_routes(db: Database = Depends(get_db)) -> PopularRoutes:
    return PopularRoutes(routes=TripService(db).popular())


@router.get("/my-trips", response_model=MyTrips)
def my_trips(
    user: CurrentUser = Depends(get_current_user), db: Database = Depends(get_db)
) -> MyTrips:
    trips = TripService(db)
    bookings = BookingService(db)
    # Изтеклите заявки се освобождават и без да чакаме планираната задача.
    bookings.expire_due(limit=20)
    driver_trips = sorted(
        trips.trips.find([("driverId", "==", user.uid)]),
        key=lambda trip: trip.departure_at,
        reverse=True,
    )
    return MyTrips(
        as_driver=driver_trips,
        as_passenger=bookings.for_passenger(user.uid),
        driver_bookings=bookings.bookings.find([("driverId", "==", user.uid)]),
    )


@router.get("/trips/{trip_id}", response_model=TripDetail)
def trip_detail(
    trip_id: str,
    viewer: CurrentUser | None = Depends(get_optional_user),
    db: Database = Depends(get_db),
) -> TripDetail:
    return TripService(db).detail(
        trip_id, viewer.uid if viewer else None, bool(viewer and viewer.admin)
    )


@router.get("/trips/{trip_id}/private", response_model=TripPrivate)
def trip_private(
    trip_id: str,
    user: CurrentUser = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> TripPrivate:
    return TripService(db).private(trip_id, user.uid)


@router.patch("/trips/{trip_id}", response_model=Trip)
def update_trip(
    trip_id: str,
    data: TripUpdate,
    user: CurrentUser = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> Trip:
    return TripService(db).update(trip_id, user.uid, data)


@router.post("/trips/{trip_id}/cancel", response_model=Ok)
def cancel_trip(
    trip_id: str,
    user: CurrentUser = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> Ok:
    service = TripService(db)
    service.cancel(trip_id, user.uid)
    BookingService(db).conversations.sync_group(trip_id)
    return Ok()

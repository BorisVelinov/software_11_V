"""Публикуване и управление на пътувания."""

import uuid
from collections import defaultdict
from collections.abc import Sequence
from datetime import datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

from app.core.errors import AppError, ForbiddenError, NotFoundError
from app.repositories.base import Database
from app.repositories.collections import (
    BookingRepository,
    ConfigRepository,
    TripRepository,
    UserRepository,
    VehicleRepository,
)
from app.schemas.booking import HOLDING, BookingStatus
from app.schemas.common import utcnow
from app.schemas.geo import Route, RoutePreview, RoutePreviewResponse, RouteRequest, StopInput
from app.schemas.social import NotificationType
from app.schemas.trip import (
    Contact,
    DriverSnapshot,
    PopularRoute,
    PublicPassenger,
    Stop,
    Trip,
    TripCreate,
    TripDetail,
    TripPrivate,
    TripStatus,
    TripUpdate,
)
from app.schemas.user import User
from app.schemas.vehicle import PublicVehicle
from app.services import geo, pricing
from app.services.bookings import booking_expiry, late_cancellation_fields
from app.services.notifications import NotificationService, trip_payload
from app.services.saved_searches import SavedSearchService

SOFIA = ZoneInfo("Europe/Sofia")
RECURRING_DAYS = 28
MIN_AGE = 18


def require_adult_driver(user: User | None) -> User:
    if user is None or not user.onboarded or user.birth_year is None:
        raise AppError("onboarding_required", "Първо попълнете профила си.", 403)
    if utcnow().year - user.birth_year < MIN_AGE:
        raise AppError("too_young", "Шофьорите трябва да са навършили 18 години.", 403)
    return user


def driver_snapshot(user: User) -> DriverSnapshot:
    return DriverSnapshot(
        name=user.display_name,
        photo_url=user.photo_url,
        rating=user.rating_as_driver.avg,
        rating_count=user.rating_as_driver.count,
        verified=user.email_verified and bool(user.photo_url),
    )


def stop_distances(route: Route) -> list[float]:
    distances = [0.0]
    for leg in route.legs:
        distances.append(distances[-1] + leg.distance_km)
    return distances


def build_stops(inputs: Sequence[StopInput], route: Route) -> list[Stop]:
    distances = stop_distances(route)
    offset = 0.0
    stops = []
    for order, item in enumerate(inputs):
        if order:
            offset += route.legs[order - 1].duration_min
        stops.append(
            Stop(
                name=item.name,
                place_id=item.place_id,
                city=item.city or item.name,
                lat=item.lat,
                lng=item.lng,
                meeting_point=item.meeting_point,
                order=order,
                eta_offset_min=round(offset),
                distance_km=round(distances[order], 2),
            )
        )
    return stops


def departure_dates(first: datetime, weekdays: Sequence[int]) -> list[datetime]:
    """Повторенията пазят местния час и при смяна на лятно/зимно време."""
    if not weekdays:
        return [first]
    local = first.astimezone(SOFIA)
    candidates = (local + timedelta(days=day) for day in range(RECURRING_DAYS))
    return [item for item in candidates if item.weekday() in set(weekdays)]


def check_departure(departure: datetime) -> None:
    if departure < utcnow() + timedelta(minutes=15):
        raise AppError("departure_too_soon", "Тръгването трябва да е поне след 15 минути.")
    if departure > utcnow() + timedelta(days=180):
        raise AppError("departure_too_far", "Пътуване може да се публикува до 6 месеца напред.")


class TripService:
    def __init__(self, db: Database) -> None:
        self.db = db
        self.trips = TripRepository(db)
        self.users = UserRepository(db)
        self.bookings = BookingRepository(db)
        self.config = ConfigRepository(db)
        self.notifications = NotificationService(db)

    def preview(self, routes: Sequence[Route], request: RouteRequest) -> RoutePreviewResponse:
        config = self.config.get()
        consumption = request.consumption or config.default_consumption
        previews = []
        for route in routes:
            suggested = pricing.suggested_price_cents(
                route.distance_km, consumption, config.fuel_price_per_liter, request.seats
            )
            distances = stop_distances(route)
            previews.append(
                RoutePreview(
                    **route.model_dump(),
                    suggested_price_cents=suggested,
                    price_cap_cents=pricing.price_cap_cents(suggested, config.price_cap_multiplier),
                    segment_prices=pricing.segment_price_table(
                        distances,
                        suggested if request.price_cents is None else request.price_cents,
                    ),
                    segment_caps=pricing.segment_cap_table(
                        distances, suggested, config.price_cap_multiplier
                    ),
                )
            )
        return RoutePreviewResponse(
            routes=previews,
            fuel_price_per_liter=config.fuel_price_per_liter,
            consumption=consumption,
            price_cap_multiplier=config.price_cap_multiplier,
        )

    def create(self, driver_id: str, data: TripCreate, routes: Sequence[Route]) -> list[str]:
        driver = require_adult_driver(self.users.get(driver_id))
        vehicle = VehicleRepository(self.db, driver_id).get(data.vehicle_id)
        if vehicle is None:
            raise NotFoundError("Автомобилът не е намерен.")
        if data.seats > vehicle.seats:
            raise AppError("too_many_seats", f"Колата има {vehicle.seats} места за пътници.")
        if data.route_index >= len(routes):
            raise AppError("route_changed", "Маршрутът се промени. Изберете го отново.")
        check_departure(data.departure_at)

        route = routes[data.route_index]
        config = self.config.get()
        suggested = pricing.suggested_price_cents(
            route.distance_km,
            vehicle.consumption or config.default_consumption,
            config.fuel_price_per_liter,
            data.seats,
        )
        prices = pricing.build_segment_prices(
            stop_distances(route),
            data.price_cents,
            data.segment_prices,
            suggested,
            config.price_cap_multiplier,
        )
        stops = build_stops(data.stops, route)
        points = geo.decode(route.geometry)
        preferences = data.preferences.model_copy()
        if data.luggage:
            preferences.luggage = data.luggage

        departures = departure_dates(data.departure_at, data.repeat_weekdays)
        departures = [item for item in departures if item > utcnow()]
        if not departures:
            raise AppError("no_dates", "Няма дати в следващите 4 седмици за избраните дни.")
        group = uuid.uuid4().hex if data.repeat_weekdays else None
        geohashes = geo.route_geohashes(points)
        trips = [
            Trip(
                driver_id=driver_id,
                driver_snapshot=driver_snapshot(driver),
                vehicle_id=vehicle.id,
                stops=stops,
                route_geometry=route.geometry,
                route_geohashes=geohashes,
                distance_km=route.distance_km,
                duration_min=route.duration_min,
                departure_at=departure,
                arrival_at=departure + timedelta(minutes=route.duration_min),
                seats_total=data.seats,
                segment_seats={f"{i}-{i + 1}": data.seats for i in range(len(stops) - 1)},
                segment_prices=prices,
                suggested_price_cents=suggested,
                booking_mode=data.booking_mode,
                preferences=preferences,
                note=data.note,
                recurring_group_id=group,
                origin_city=stops[0].city,
                destination_city=stops[-1].city,
            )
            for departure in departures
        ]
        self.trips.save_many(trips)
        SavedSearchService(self.db).notify_matches(trips)
        return [trip.id for trip in trips]

    def get(self, trip_id: str) -> Trip:
        trip = self.trips.get(trip_id)
        if trip is None:
            raise NotFoundError("Пътуването не е намерено.")
        return trip

    def detail(self, trip_id: str, viewer_id: str | None, is_admin: bool = False) -> TripDetail:
        trip = self.get(trip_id)
        if trip.hidden and viewer_id != trip.driver_id and not is_admin:
            raise NotFoundError("Пътуването не е намерено.")
        vehicle = VehicleRepository(self.db, trip.driver_id).get(trip.vehicle_id)
        passengers = []
        blocked = False
        if viewer_id:
            passengers = [
                PublicPassenger(
                    uid=b.passenger_id,
                    name=b.passenger_name,
                    photo_url=b.passenger_photo_url,
                    from_stop_index=b.from_stop_index,
                    to_stop_index=b.to_stop_index,
                    seats=b.seats,
                )
                for b in self.bookings.find([("tripId", "==", trip_id)])
                if b.status in (BookingStatus.ACCEPTED, BookingStatus.COMPLETED)
            ]
            driver = self.users.get(trip.driver_id)
            viewer = self.users.get(viewer_id)
            blocked = bool(
                (driver and viewer_id in driver.blocked_user_ids)
                or (viewer and trip.driver_id in viewer.blocked_user_ids)
            )
        return TripDetail(
            **trip.model_dump(),
            vehicle=PublicVehicle.model_validate(vehicle.model_dump()) if vehicle else None,
            passengers=passengers,
            blocked=blocked,
        )

    def private(self, trip_id: str, viewer_id: str) -> TripPrivate:
        """Телефони и регистрационен номер: само при потвърдена резервация."""
        trip = self.get(trip_id)
        confirmed = [
            b
            for b in self.bookings.find([("tripId", "==", trip_id)])
            if b.status in (BookingStatus.ACCEPTED, BookingStatus.COMPLETED)
        ]
        if viewer_id == trip.driver_id:
            contact_ids = [b.passenger_id for b in confirmed]
        elif any(b.passenger_id == viewer_id for b in confirmed):
            contact_ids = [trip.driver_id]
        else:
            raise ForbiddenError("Контактите се виждат след потвърдена резервация.")
        contacts = []
        for uid in dict.fromkeys(contact_ids):
            user = self.users.get(uid)
            if user:
                contacts.append(Contact(uid=uid, name=user.display_name, phone=user.phone))
        vehicle = VehicleRepository(self.db, trip.driver_id).get(trip.vehicle_id)
        return TripPrivate(plate=vehicle.plate if vehicle else "", contacts=contacts)

    def upcoming(self, limit: int = 20) -> list[Trip]:
        return self.trips.find(
            [
                ("status", "==", TripStatus.ACTIVE),
                ("hidden", "==", False),
                ("departureAt", ">", utcnow()),
            ],
            order_by="departureAt",
            limit=limit,
        )

    def popular(self, limit: int = 8) -> list[PopularRoute]:
        since = utcnow() - timedelta(days=90)
        prices: dict[tuple[str, str], list[int]] = defaultdict(list)
        for trip in self.trips.find(
            [("departureAt", ">", since)], order_by="departureAt", descending=True, limit=500
        ):
            if not trip.hidden and trip.status != TripStatus.CANCELLED:
                key = (trip.origin_city, trip.destination_city)
                prices[key].append(trip.segment_prices[f"0-{len(trip.stops) - 1}"])
        ranked = sorted(prices.items(), key=lambda item: len(item[1]), reverse=True)[:limit]
        return [
            PopularRoute(
                origin_city=origin,
                destination_city=destination,
                trips=len(values),
                min_price_cents=min(values),
            )
            for (origin, destination), values in ranked
        ]

    def update(self, trip_id: str, driver_id: str, data: TripUpdate) -> Trip:
        if data.departure_at:
            check_departure(data.departure_at)

        def operation(tx: Any) -> Trip:
            trip = self.trips.get(trip_id, tx)
            if trip is None:
                raise NotFoundError("Пътуването не е намерено.")
            if trip.driver_id != driver_id:
                raise ForbiddenError()
            if trip.status not in (TripStatus.ACTIVE, TripStatus.FULL):
                raise AppError("trip_closed", "Пътуването вече не може да се редактира.")
            vehicle = VehicleRepository(self.db, driver_id).get(trip.vehicle_id, tx)
            bookings = self.bookings.find([("tripId", "==", trip_id)], tx=tx)

            if data.note is not None:
                trip.note = data.note
            if data.seats is not None and data.seats != trip.seats_total:
                if vehicle and data.seats > vehicle.seats:
                    raise AppError("too_many_seats", f"Колата има {vehicle.seats} места.")
                delta = data.seats - trip.seats_total
                seats = {key: value + delta for key, value in trip.segment_seats.items()}
                if min(seats.values()) < 0:
                    raise AppError("seats_taken", "Вече има резервирани повече места.")
                trip.segment_seats = seats
                trip.seats_total = data.seats
                trip.status = TripStatus.FULL if max(seats.values()) == 0 else TripStatus.ACTIVE

            time_changed = bool(data.departure_at and data.departure_at != trip.departure_at)
            if data.departure_at and time_changed:
                trip.departure_at = data.departure_at
                trip.arrival_at = data.departure_at + timedelta(minutes=trip.duration_min)

            self.trips.save(trip, tx)
            if time_changed:
                for booking in bookings:
                    if booking.status not in HOLDING:
                        continue
                    fields: dict[str, Any] = {
                        "departureAt": trip.departure_at,
                        "updatedAt": utcnow(),
                    }
                    if booking.status == BookingStatus.PENDING:
                        fields["expiresAt"] = booking_expiry(utcnow(), trip.departure_at)
                    self.bookings.update(booking.id, fields, tx)
                    self.notifications.notify(
                        booking.passenger_id,
                        NotificationType.TIME_CHANGED,
                        trip_payload(trip, bookingId=booking.id),
                        tx=tx,
                    )
            return trip

        return self.db.run_transaction(operation)

    def cancel(self, trip_id: str, driver_id: str) -> None:
        def operation(tx: Any) -> None:
            trip = self.trips.get(trip_id, tx)
            if trip is None:
                raise NotFoundError("Пътуването не е намерено.")
            if trip.driver_id != driver_id:
                raise ForbiddenError()
            if trip.status not in (TripStatus.ACTIVE, TripStatus.FULL):
                raise AppError("trip_closed", "Пътуването вече е приключено или отменено.")
            driver = self.users.get(driver_id, tx)
            bookings = [
                b
                for b in self.bookings.find([("tripId", "==", trip_id)], tx=tx)
                if b.status in HOLDING
            ]
            self.trips.update(trip_id, {"status": TripStatus.CANCELLED}, tx)
            for booking in bookings:
                self.bookings.update(
                    booking.id,
                    {"status": BookingStatus.CANCELLED_BY_DRIVER, "updatedAt": utcnow()},
                    tx,
                )
                self.notifications.notify(
                    booking.passenger_id,
                    NotificationType.TRIP_CANCELLED,
                    trip_payload(trip, bookingId=booking.id),
                    tx=tx,
                )
            had_passengers = any(b.status == BookingStatus.ACCEPTED for b in bookings)
            late = trip.departure_at - utcnow() < timedelta(hours=24)
            if driver and had_passengers and late:
                self.users.update(driver_id, late_cancellation_fields(driver), tx)

        self.db.run_transaction(operation)

    def refresh_driver_snapshot(self, driver_id: str) -> None:
        driver = self.users.get(driver_id)
        if driver is None:
            return
        snapshot = driver_snapshot(driver).model_dump(by_alias=True)
        for trip in self.trips.find([("driverId", "==", driver_id)]):
            if trip.status in (TripStatus.ACTIVE, TripStatus.FULL):
                self.trips.update(trip.id, {"driverSnapshot": snapshot})

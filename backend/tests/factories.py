"""Тестови данни: прав маршрут София → Пловдив → Стара Загора → Бургас."""

import itertools
from datetime import datetime, timedelta

from app.repositories.base import Database
from app.repositories.collections import TripRepository, UserRepository, VehicleRepository
from app.schemas.common import utcnow
from app.schemas.geo import Leg, Route, StopInput
from app.schemas.trip import BookingMode, DriverSnapshot, Stop, Trip
from app.schemas.user import User
from app.schemas.vehicle import Vehicle
from app.services import geo

SOFIA = (42.6977, 23.3219)
PLOVDIV = (42.1354, 24.7453)
STARA_ZAGORA = (42.4258, 25.6345)
BURGAS = (42.5048, 27.4626)
VARNA = (43.2141, 27.9147)
ROUTE = [SOFIA, PLOVDIV, STARA_ZAGORA, BURGAS]


def make_user(db: Database, uid: str, **kwargs: object) -> User:
    data = {
        "id": uid,
        "display_name": uid.title(),
        "email": f"{uid}@example.com",
        "phone": "0888000000",
        "city": "София",
        "birth_year": 1990,
        "onboarded": True,
        **kwargs,
    }
    return UserRepository(db).save(User.model_validate(data))


def make_vehicle(db: Database, uid: str) -> Vehicle:
    return VehicleRepository(db, uid).save(
        Vehicle(
            id="car", make="VW", model="Golf", color="син", year=2020, seats=4, plate="CB1234AB"
        )
    )


def make_route(points: list[tuple[float, float]]) -> Route:
    legs = [
        Leg(distance_km=geo.distance_km(a, b), duration_min=geo.distance_km(a, b))
        for a, b in itertools.pairwise(points)
    ]
    return Route(
        distance_km=round(sum(leg.distance_km for leg in legs), 1),
        duration_min=round(sum(leg.duration_min for leg in legs)),
        geometry=geo.encode(points),
        legs=legs,
    )


def stop_inputs(points: list[tuple[float, float]]) -> list[StopInput]:
    return [StopInput(name=f"Спирка {i}", lat=lat, lng=lng) for i, (lat, lng) in enumerate(points)]


def make_trip(
    db: Database | None = None,
    *,
    stops_at: tuple[int, ...] = (0, 3),
    seats: int = 3,
    mode: BookingMode = BookingMode.INSTANT,
    departure: datetime | None = None,
    driver: str = "driver",
    trip_id: str = "trip",
) -> Trip:
    route = make_route(ROUTE)
    cumulative = [0.0]
    for leg in route.legs:
        cumulative.append(cumulative[-1] + leg.distance_km)
    stops = [
        Stop(
            name=f"Спирка {order}",
            city=f"Град {index}",
            lat=ROUTE[index][0],
            lng=ROUTE[index][1],
            order=order,
            eta_offset_min=round(cumulative[index]),
            distance_km=cumulative[index],
        )
        for order, index in enumerate(stops_at)
    ]
    departure = departure or utcnow() + timedelta(days=3)
    last = len(stops) - 1
    trip = Trip(
        id=trip_id,
        driver_id=driver,
        driver_snapshot=DriverSnapshot(name="Шофьор"),
        vehicle_id="car",
        stops=stops,
        route_geometry=route.geometry,
        route_geohashes=geo.route_geohashes(ROUTE),
        distance_km=route.distance_km,
        duration_min=route.duration_min,
        departure_at=departure,
        arrival_at=departure + timedelta(minutes=route.duration_min),
        seats_total=seats,
        segment_seats={f"{i}-{i + 1}": seats for i in range(last)},
        segment_prices={
            f"{i}-{j}": 1000 + 100 * (j - i) for i in range(last) for j in range(i + 1, last + 1)
        },
        suggested_price_cents=1000,
        booking_mode=mode,
        origin_city=stops[0].city,
        destination_city=stops[-1].city,
    )
    if db is not None:
        TripRepository(db).save(trip)
    return trip

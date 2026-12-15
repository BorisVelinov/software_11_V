"""Тестови данни: 20 потребители и 60 пътувания между български градове.

    python -m scripts.seed              # маршрути от ArcGIS Routing
    python -m scripts.seed --offline    # прави линии, без ArcGIS ключ (само за разработка)

Паролата на тестовите акаунти се генерира при всяко пускане и се отпечатва.
Задайте SEED_PASSWORD, ако искате постоянна. Не пускайте в production.
"""

import argparse
import asyncio
import itertools
import os
import random
import secrets
import sys
from datetime import timedelta

from dotenv import load_dotenv

from app.core.config import get_settings
from app.core.supabase import get_supabase_admin
from app.repositories.collections import UserRepository, VehicleRepository
from app.repositories.postgres import PostgresDatabase, get_pool
from app.schemas.common import utcnow
from app.schemas.geo import Leg, Route, StopInput
from app.schemas.trip import BookingMode, TripCreate, TripPreferences
from app.schemas.user import User
from app.schemas.vehicle import Vehicle
from app.services import geo, pricing
from app.services.arcgis_client import ArcgisClient
from app.services.trips import TripService, stop_distances

CITIES: dict[str, tuple[float, float]] = {
    "София": (42.6977, 23.3219),
    "Пловдив": (42.1354, 24.7453),
    "Варна": (43.2141, 27.9147),
    "Бургас": (42.5048, 27.4626),
    "Русе": (43.8356, 25.9657),
    "Стара Загора": (42.4258, 25.6345),
    "Плевен": (43.4170, 24.6067),
    "Велико Търново": (43.0757, 25.6172),
    "Благоевград": (42.0116, 23.0946),
    "Шумен": (43.2712, 26.9361),
    "Добрич": (43.5726, 27.8273),
    "Хасково": (41.9344, 25.5555),
}

ROUTES: list[list[str]] = [
    ["София", "Пловдив"],
    ["София", "Пловдив", "Стара Загора", "Бургас"],
    ["София", "Велико Търново", "Шумен", "Варна"],
    ["Варна", "Бургас"],
    ["София", "Плевен", "Русе"],
    ["Пловдив", "София"],
    ["София", "Благоевград"],
    ["Русе", "Велико Търново", "Стара Загора"],
    ["Пловдив", "Хасково"],
    ["Варна", "Добрич"],
    ["Бургас", "Стара Загора", "Пловдив", "София"],
    ["Варна", "Шумен", "Велико Търново", "София"],
]

NAMES = [
    "Иван Петров",
    "Мария Георгиева",
    "Георги Димитров",
    "Елена Николова",
    "Николай Стоянов",
    "Десислава Иванова",
    "Петър Колев",
    "Виктория Тодорова",
    "Стефан Ангелов",
    "Радостина Маринова",
    "Димитър Василев",
    "Калина Христова",
    "Борислав Илиев",
    "Теодора Атанасова",
    "Христо Пенев",
    "Силвия Добрева",
    "Мартин Желев",
    "Ивайла Кирилова",
    "Александър Русев",
    "Гергана Попова",
]
CARS = [("Skoda", "Octavia"), ("VW", "Golf"), ("Toyota", "Corolla"), ("Dacia", "Duster")]


def straight_route(points: list[tuple[float, float]]) -> Route:
    """Приблизителен маршрут по права линия (1,25x за пътя), само за --offline."""
    legs = []
    for start, end in itertools.pairwise(points):
        km = geo.distance_km(start, end) * 1.25
        legs.append(Leg(distance_km=km, duration_min=km / 80 * 60))
    return Route(
        distance_km=round(sum(leg.distance_km for leg in legs), 1),
        duration_min=round(sum(leg.duration_min for leg in legs)),
        geometry=geo.encode(points),
        legs=legs,
    )


async def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")  # type: ignore[union-attr]  # cp1252 на Windows
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--offline", action="store_true")
    parser.add_argument("--yes", action="store_true", help="потвърждава записа в проекта")
    args = parser.parse_args()

    load_dotenv()
    settings = get_settings()
    if not args.yes:
        raise SystemExit(
            f"Това ще създаде 20 тестови акаунта и 60 пътувания в {settings.supabase_url}. "
            "Добавете --yes, ако наистина го искате."
        )
    random.seed(42)
    db = PostgresDatabase(get_pool())
    admin = get_supabase_admin()
    maps = ArcgisClient(settings.arcgis_api_key.get_secret_value(), db)
    password = os.getenv("SEED_PASSWORD") or secrets.token_urlsafe(12)

    drivers = []
    for index, name in enumerate(NAMES):
        email = f"seed{index:02d}@example.com"
        uid = admin.create_user(email, password, name)
        UserRepository(db).save(
            User(
                id=uid,
                display_name=name,
                email=email,
                email_verified=True,
                phone=f"0888{index:06d}",
                city=list(CITIES)[index % len(CITIES)],
                birth_year=1975 + index,
                onboarded=True,
                bio="Тестов профил.",
            )
        )
        if index < 12:
            make, model = CARS[index % len(CARS)]
            VehicleRepository(db, uid).save(
                Vehicle(
                    id=f"seed-car-{index:02d}",
                    make=make,
                    model=model,
                    color="сив",
                    year=2018 + index % 6,
                    seats=4,
                    plate=f"CB{1000 + index}AB",
                    consumption=6.5,
                )
            )
            drivers.append(uid)

    service = TripService(db)
    cars = {uid: f"seed-car-{index:02d}" for index, uid in enumerate(drivers)}
    config = service.config.get()
    cache: dict[tuple[str, ...], Route] = {}
    for number in range(60):
        cities = ROUTES[number % len(ROUTES)]
        points = [CITIES[city] for city in cities]
        key = tuple(cities)
        if key not in cache:
            cache[key] = (
                straight_route(points) if args.offline else (await maps.directions(points))[0]
            )
        route = cache[key]
        suggested = pricing.suggested_price_cents(
            route.distance_km, 6.5, config.fuel_price_per_liter, 3
        )
        departure = (utcnow() + timedelta(days=1 + number % 14)).replace(
            hour=random.randint(4, 17),
            minute=random.choice([0, 15, 30, 45]),
            second=0,
            microsecond=0,
        )
        stops = [
            StopInput(name=city, city=city, lat=lat, lng=lng)
            for city, (lat, lng) in zip(cities, points, strict=True)
        ]
        assert len(stop_distances(route)) == len(stops)
        driver = drivers[number % len(drivers)]
        service.create(
            driver,
            TripCreate(
                stops=stops,
                departure_at=departure,
                vehicle_id=cars[driver],
                seats=3,
                price_cents=suggested,
                booking_mode=random.choice(list(BookingMode)),
                preferences=TripPreferences(
                    pets=random.random() < 0.3, max_two_back=random.random() < 0.5
                ),
            ),
            [route],
        )
    print("Създадени: 20 потребители и 60 пътувания.")
    print(f"Вход: seed00@example.com … seed19@example.com, парола: {password}")


if __name__ == "__main__":
    asyncio.run(main())

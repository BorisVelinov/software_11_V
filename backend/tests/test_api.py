from datetime import timedelta

import httpx

from app.repositories.base import Database
from app.repositories.collections import TripRepository, UserRepository
from app.schemas.common import utcnow
from app.schemas.trip import TripStatus
from tests.factories import BURGAS, PLOVDIV, SOFIA, STARA_ZAGORA, make_trip, make_user, make_vehicle


def as_user(uid: str) -> dict[str, str]:
    return {"X-Test-User": uid}


def trip_body(**overrides: object) -> dict[str, object]:
    names = ["София", "Пловдив", "Бургас"]
    return {
        "stops": [
            {"name": name, "city": name, "lat": lat, "lng": lng}
            for name, (lat, lng) in zip(names, [SOFIA, PLOVDIV, BURGAS], strict=True)
        ],
        "departureAt": (utcnow() + timedelta(days=2)).isoformat(),
        "vehicleId": "car",
        "seats": 3,
        "priceCents": 1000,
        **overrides,
    }


async def test_health_and_error_format(client: httpx.AsyncClient) -> None:
    assert (await client.get("/health")).json() == {"ok": True}
    response = await client.get("/api/me")
    assert response.status_code == 401
    assert response.json()["error"]["code"] == "unauthorized"
    response = await client.get("/api/search?from_lat=0")
    assert response.status_code == 422
    assert "Проверете данните" in response.json()["error"]["message"]
    response = await client.get(
        "/api/search?from_lat=42&from_lng=23&to_lat=43&to_lng=24&radius_km=500"
    )
    assert response.status_code == 422


async def test_onboarding_validation(client: httpx.AsyncClient) -> None:
    profile = {"displayName": "Ана", "phone": "0888 123 456", "city": "София", "birthYear": 1995}
    bad = await client.put("/api/me", json={**profile, "phone": "abc"}, headers=as_user("ana"))
    assert "телефон" in bad.json()["error"]["message"]
    good = await client.put("/api/me", json=profile, headers=as_user("ana"))
    assert good.json()["onboarded"] is True
    assert good.json()["phone"] == "0888123456"


async def test_publish_search_book_and_contacts(
    client: httpx.AsyncClient, db: Database
) -> None:
    make_user(db, "driver")
    make_user(db, "ana")
    make_vehicle(db, "driver")

    preview = await client.post(
        "/api/route/preview",
        json={"stops": trip_body()["stops"], "seats": 3},
        headers=as_user("driver"),
    )
    route = preview.json()["routes"][0]
    assert set(route["segmentPrices"]) == {"0-1", "0-2", "1-2"}

    too_expensive = await client.post(
        "/api/trips", json=trip_body(priceCents=90000), headers=as_user("driver")
    )
    assert too_expensive.json()["error"]["code"] == "price_above_cap"
    created = await client.post("/api/trips", json=trip_body(), headers=as_user("driver"))
    assert created.status_code == 201, created.text
    trip_id = created.json()["ids"][0]

    search = await client.get(
        "/api/search",
        params={
            "from_lat": STARA_ZAGORA[0],
            "from_lng": STARA_ZAGORA[1],
            "to_lat": BURGAS[0],
            "to_lng": BURGAS[1],
            "radius_km": 30,
        },
    )
    assert [r["trip"]["id"] for r in search.json()["results"]] == [trip_id]

    private = f"/api/trips/{trip_id}/private"
    assert (await client.get(private, headers=as_user("ana"))).status_code == 403
    booked = await client.post(
        "/api/bookings",
        json={"tripId": trip_id, "fromStopIndex": 1, "toStopIndex": 2},
        headers=as_user("ana"),
    )
    assert booked.status_code == 201, booked.text
    contacts = (await client.get(private, headers=as_user("ana"))).json()
    assert contacts["plate"] == "CB1234AB"
    assert contacts["contacts"][0]["phone"] == "0888000000"

    public = (await client.get("/api/users/driver")).json()
    assert "phone" not in public and "plate" not in public["vehicles"][0]
    detail = (await client.get(f"/api/trips/{trip_id}")).json()
    assert detail["passengers"] == []  # само за влезли потребители


async def test_recurring_trip(client: httpx.AsyncClient, db: Database) -> None:
    make_user(db, "driver")
    make_vehicle(db, "driver")
    created = await client.post(
        "/api/trips",
        json=trip_body(repeatWeekdays=[0, 1, 2, 3, 4]),
        headers=as_user("driver"),
    )
    assert 18 <= len(created.json()["ids"]) <= 20


async def test_chat_masks_contacts_until_confirmed(
    client: httpx.AsyncClient, db: Database
) -> None:
    make_user(db, "driver")
    make_user(db, "ana")
    make_user(db, "eve")
    make_trip(db)
    opened = await client.post(
        "/api/conversations", json={"tripId": "trip"}, headers=as_user("ana")
    )
    conversation = opened.json()["id"]
    url = f"/api/conversations/{conversation}/messages"
    sent = await client.post(
        url, json={"text": "Звънни на 0888 123 456 или www.abc.bg"}, headers=as_user("ana")
    )
    assert "0888" not in sent.json()["text"] and "abc.bg" not in sent.json()["text"]
    outsider = await client.post(url, json={"text": "здрасти"}, headers=as_user("eve"))
    assert outsider.status_code == 404


async def test_message_rate_limit(client: httpx.AsyncClient, db: Database) -> None:
    make_user(db, "driver")
    make_user(db, "ana")
    make_trip(db)
    conversation = (
        await client.post("/api/conversations", json={"tripId": "trip"}, headers=as_user("ana"))
    ).json()["id"]
    url = f"/api/conversations/{conversation}/messages"
    codes = [
        (await client.post(url, json={"text": "a"}, headers=as_user("ana"))).status_code
        for _ in range(21)
    ]
    assert codes == [200] * 20 + [429]


async def test_cron_completes_trip_and_reviews_are_blind(
    client: httpx.AsyncClient, db: Database
) -> None:
    make_user(db, "driver")
    make_user(db, "ana")
    make_trip(db)
    booking = (
        await client.post(
            "/api/bookings",
            json={"tripId": "trip", "fromStopIndex": 0, "toStopIndex": 1},
            headers=as_user("ana"),
        )
    ).json()
    past = utcnow() - timedelta(hours=8)
    TripRepository(db).update("trip", {"departureAt": past, "arrivalAt": past})

    assert (await client.get("/internal/cron/all")).status_code == 403
    result = await client.get("/internal/cron/all", headers={"Authorization": "Bearer test-secret"})
    assert result.json()["completedTrips"] == 1 and result.json()["reviewInvites"] == 2
    trip = TripRepository(db).get("trip")
    assert trip and trip.status == TripStatus.COMPLETED

    review = {"bookingId": booking["id"], "stars": 5, "tags": ["punctual"]}
    first = await client.post("/api/reviews", json=review, headers=as_user("ana"))
    assert first.json()["published"] is False
    assert (await client.get("/api/users/driver")).json()["reviews"] == []
    again = await client.post("/api/reviews", json=review, headers=as_user("ana"))
    assert again.status_code == 409

    second = await client.post(
        "/api/reviews", json={**review, "stars": 4}, headers=as_user("driver")
    )
    assert second.json()["published"] is True
    driver = UserRepository(db).get("driver")
    ana = UserRepository(db).get("ana")
    assert driver and driver.rating_as_driver.avg == 5
    assert ana and ana.rating_as_passenger.avg == 4


async def test_admin_requires_claim(client: httpx.AsyncClient, db: Database) -> None:
    assert (await client.get("/api/admin/stats", headers=as_user("ana"))).status_code == 403
    stats = await client.get("/api/admin/stats", headers=as_user("admin"))
    assert stats.status_code == 200
    saved = await client.put(
        "/api/admin/config", json={"fuelPricePerLiter": 1.6}, headers=as_user("admin")
    )
    assert saved.json()["fuelPricePerLiter"] == 1.6


async def test_delete_account_anonymises(client: httpx.AsyncClient, db: Database) -> None:
    make_user(db, "driver")
    make_user(db, "ana")
    make_trip(db)
    await client.post(
        "/api/bookings",
        json={"tripId": "trip", "fromStopIndex": 0, "toStopIndex": 1},
        headers=as_user("ana"),
    )
    assert (await client.delete("/api/me", headers=as_user("driver"))).status_code == 200
    driver = UserRepository(db).get("driver")
    trip = TripRepository(db).get("trip")
    assert driver and driver.phone == "" and driver.email == ""
    assert trip and trip.status == TripStatus.CANCELLED
    assert trip.driver_snapshot.name == "Изтрит потребител"

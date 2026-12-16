"""Какво вижда и какво може браузърът (роли anon/authenticated) според supabase/migrations.

Пуска се само с `pytest --postgres`.
"""

import json
import uuid
from collections.abc import Iterator
from typing import Any

import psycopg
import pytest

A, B, C = (str(uuid.uuid4()) for _ in range(3))
NAMES = {A: "A", B: "B", C: "C", None: "-"}


@pytest.fixture(scope="module")
def conn(postgres_url: str | None) -> Iterator[psycopg.Connection[Any]]:
    if postgres_url is None:
        pytest.skip("изисква --postgres")
    with psycopg.connect(postgres_url, autocommit=True) as connection:
        seed(connection)
        yield connection


def seed(c: psycopg.Connection[Any]) -> None:
    tables = [
        row[0] for row in c.execute("select tablename from pg_tables where schemaname = 'public'")
    ]
    c.execute("truncate " + ", ".join(f"public.{table}" for table in tables))
    c.execute(
        "insert into users (id, email, phone) values (%s, 'a@x', '1'), (%s, 'b@x', '2')", (A, B)
    )
    c.execute(
        "insert into vehicles (id, user_id, make, model, color, year, seats, plate)"
        " values ('v1', %s, 'VW', 'Golf', 'син', 2020, 4, 'CB1')",
        (A,),
    )
    trip = (
        "insert into trips (id, driver_id, driver_snapshot, vehicle_id, stops, route_geometry,"
        " route_geohashes, distance_km, duration_min, departure_at, arrival_at, seats_total,"
        " segment_seats, segment_prices, suggested_price_cents, origin_city, destination_city,"
        " hidden) values (%s, %s, '{}', 'v1', '[]', '', array['sx8'], 1, 1, now(), now(), 3,"
        " '{}', '{}', 100, 'A', 'B', %s)"
    )
    c.execute(trip, ("open", A, False))
    c.execute(trip, ("hidden", A, True))
    c.execute(
        "insert into bookings (id, trip_id, passenger_id, driver_id, from_stop_index,"
        " to_stop_index, seats, price_cents, original_price_cents, departure_at)"
        " values ('b1', 'open', %s, %s, 0, 1, 1, 100, 100, now())",
        (B, A),
    )
    c.execute(
        "insert into conversations (id, type, trip_id, participant_ids)"
        " values ('c1', 'direct', 'open', array[%s, %s])",
        (A, B),
    )
    c.execute(
        "insert into messages (id, conversation_id, sender_id, text)"
        " values ('m1', 'c1', %s, 'здравей')",
        (A,),
    )
    c.execute("insert into notifications (id, user_id, type) values ('n1', %s, 'x')", (B,))
    c.execute(
        "insert into saved_searches (id, user_id, from_place, to_place)"
        " values ('s1', %s, '{}', '{}')",
        (B,),
    )
    c.execute(
        "insert into reviews (id, trip_id, booking_id, author_id, target_id, role, stars,"
        " published) values ('r1', 'open', 'b1', %s, %s, 'driver', 5, true),"
        " ('r2', 'open', 'b1', %s, %s, 'driver', 5, false)",
        (B, A, B, A),
    )
    c.execute(
        "insert into reports (id, reporter_id, target_type, target_id, reason)"
        " values ('rep1', %s, 'user', %s, 'причина')",
        (B, A),
    )
    c.execute("insert into app_config values ('app', 1.4, 7, 2, 10)")
    c.execute("insert into rate_limits values ('k', now(), 1, now())")
    c.execute("insert into cache_routes values ('k', '{}', now())")


def as_role(c: psycopg.Connection[Any], role: str, uid: str | None) -> None:
    c.execute(f"set local role {role}")
    claims = json.dumps({"sub": uid}) if uid else ""
    c.execute("select set_config('request.jwt.claims', %s, true)", (claims,))


def visible(c: psycopg.Connection[Any], role: str, uid: str | None, table: str) -> object:
    try:
        with c.transaction():
            as_role(c, role, uid)
            return sorted(row[0] for row in c.execute(f"select id from public.{table}"))
    except psycopg.errors.InsufficientPrivilege:
        return "denied"


def changes(c: psycopg.Connection[Any], uid: str, statement: str, *params: object) -> bool:
    """True, ако заявката е засегнала поне един ред."""
    try:
        with c.transaction():
            as_role(c, "authenticated", uid)
            return c.execute(statement, params).rowcount > 0
    except psycopg.errors.InsufficientPrivilege:
        return False


READS: list[tuple[str, str | None, str, object]] = [
    ("authenticated", A, "users", [A]),
    ("authenticated", B, "users", [B]),
    ("anon", None, "users", []),
    ("authenticated", A, "vehicles", ["v1"]),
    ("authenticated", B, "vehicles", []),
    ("anon", None, "trips", ["open"]),
    ("authenticated", B, "trips", ["open"]),
    ("authenticated", A, "trips", ["hidden", "open"]),
    ("authenticated", A, "bookings", ["b1"]),
    ("authenticated", B, "bookings", ["b1"]),
    ("authenticated", C, "bookings", []),
    ("anon", None, "bookings", []),
    ("authenticated", B, "conversations", ["c1"]),
    ("authenticated", C, "conversations", []),
    ("authenticated", B, "messages", ["m1"]),
    ("authenticated", C, "messages", []),
    ("anon", None, "messages", []),
    ("authenticated", B, "notifications", ["n1"]),
    ("authenticated", A, "notifications", []),
    ("authenticated", B, "saved_searches", ["s1"]),
    ("authenticated", A, "saved_searches", []),
    ("anon", None, "reviews", ["r1"]),
    ("authenticated", A, "reviews", ["r1"]),
    ("authenticated", B, "reports", "denied"),
    ("authenticated", A, "app_config", "denied"),
    ("anon", None, "rate_limits", "denied"),
    ("authenticated", A, "cache_routes", "denied"),
    ("authenticated", A, "cache_geocode", "denied"),
    ("authenticated", A, "friendships", "denied"),
]


@pytest.mark.parametrize(
    ("role", "uid", "table", "expected"),
    READS,
    ids=[f"{table}-{role}-{NAMES[uid]}" for role, uid, table, _ in READS],
)
def test_reads(
    conn: psycopg.Connection[Any], role: str, uid: str | None, table: str, expected: object
) -> None:
    assert visible(conn, role, uid, table) == expected


WRITES: list[tuple[str, str]] = [
    ("update users set phone = '0' where id = %s", A),
    ("insert into notifications (id, user_id, type) values ('n2', %s, 'x')", A),
    ("update bookings set price_cents = 1 where passenger_id = %s", B),
    ("delete from trips where driver_id = %s", A),
    ("insert into messages (id, conversation_id, sender_id, text) values ('m2', 'c1', %s, 'x')", A),
    ("update reviews set published = true where target_id = %s", A),
    ("update conversations set title = 'x' where %s = any(participant_ids)", A),
]


@pytest.mark.parametrize(("statement", "uid"), WRITES)
def test_client_cannot_write(conn: psycopg.Connection[Any], statement: str, uid: str) -> None:
    assert not changes(conn, uid, statement, uid)


def test_photos_only_in_own_folder(conn: psycopg.Connection[Any]) -> None:
    insert = "insert into storage.objects (bucket_id, name) values ('photos', %s)"
    assert changes(conn, A, insert, f"{A}/avatar.jpg")
    assert not changes(conn, B, insert, f"{A}/other.jpg")
    assert not changes(conn, A, insert, "avatar.jpg")
    assert not changes(conn, A, insert.replace("'photos'", "'other'"), f"{A}/x.jpg")
    with conn.transaction():
        conn.execute(
            "insert into storage.objects (bucket_id, name) values ('photos', %s)",
            (f"{A}/keep.jpg",),
        )
    assert not changes(conn, B, "delete from storage.objects where name = %s", f"{A}/keep.jpg")
    assert changes(conn, A, "delete from storage.objects where name = %s", f"{A}/keep.jpg")


def test_photos_bucket(conn: psycopg.Connection[Any]) -> None:
    row = conn.execute(
        "select public, file_size_limit, 'image/jpeg' = any(allowed_mime_types),"
        " 'text/html' = any(allowed_mime_types) from storage.buckets where id = 'photos'"
    ).fetchone()
    assert row == (True, 5 * 1024 * 1024, True, False)


def test_realtime_publication(conn: psycopg.Connection[Any]) -> None:
    tables = sorted(
        row[0]
        for row in conn.execute(
            "select tablename from pg_publication_tables where pubname = 'supabase_realtime'"
        )
    )
    assert tables == ["bookings", "conversations", "messages", "notifications", "trips"]

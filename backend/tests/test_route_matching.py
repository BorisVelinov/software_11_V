from app.repositories.base import Database
from app.schemas.search import SearchQuery
from app.services import geo
from app.services.route_matching import match_trip, seats_available
from app.services.search import SearchService
from tests.factories import (
    BURGAS,
    PLOVDIV,
    ROUTE,
    SOFIA,
    STARA_ZAGORA,
    VARNA,
    make_trip,
)


def test_exact_match() -> None:
    match = match_trip(make_trip(), SOFIA, BURGAS, 10)
    assert match and match.exact
    assert (match.from_stop_index, match.to_stop_index) == (0, 1)


def test_passes_through_without_extra_stops() -> None:
    match = match_trip(make_trip(), STARA_ZAGORA, BURGAS, 10)
    assert match and not match.exact
    assert match.pickup_offset_min > 150  # качване по средата на маршрута


def test_snaps_to_intermediate_stops() -> None:
    trip = make_trip(stops_at=(0, 1, 2, 3))
    match = match_trip(trip, STARA_ZAGORA, BURGAS, 10)
    assert match and (match.from_stop_index, match.to_stop_index) == (2, 3)
    match = match_trip(trip, PLOVDIV, STARA_ZAGORA, 10)
    assert match and (match.from_stop_index, match.to_stop_index) == (1, 2)


def test_reverse_direction_is_excluded() -> None:
    assert match_trip(make_trip(), BURGAS, SOFIA, 10) is None
    assert match_trip(make_trip(), BURGAS, STARA_ZAGORA, 30) is None


def test_outside_radius() -> None:
    assert match_trip(make_trip(), SOFIA, VARNA, 30) is None
    off_route = (STARA_ZAGORA[0] + 0.14, STARA_ZAGORA[1])  # ~15 км встрани
    assert match_trip(make_trip(), off_route, BURGAS, 10) is None
    assert match_trip(make_trip(), off_route, BURGAS, 20) is not None


def test_seats_are_per_segment() -> None:
    trip = make_trip(stops_at=(0, 1, 2, 3), seats=2)
    trip.segment_seats["1-2"] = 0
    assert seats_available(trip, 0, 1) == 2
    assert seats_available(trip, 0, 3) == 0
    assert seats_available(trip, 2, 3) == 2


def test_geohashes_cover_route_and_radius() -> None:
    hashes = set(geo.route_geohashes(ROUTE))
    for radius in (5, 30):
        assert hashes & set(geo.covering_geohashes(*STARA_ZAGORA, radius))
    near = (STARA_ZAGORA[0] + 0.22, STARA_ZAGORA[1])  # ~25 км
    assert hashes & set(geo.covering_geohashes(*near, 30))


def test_search_finds_pass_through_and_skips_full_segment(db: Database) -> None:
    make_trip(db, stops_at=(0, 1, 2, 3))
    full = make_trip(None, stops_at=(0, 1, 2, 3), trip_id="full")
    full.segment_seats["2-3"] = 0
    from app.repositories.collections import TripRepository

    TripRepository(db).save(full)
    query = SearchQuery(
        from_lat=STARA_ZAGORA[0], from_lng=STARA_ZAGORA[1], to_lat=BURGAS[0], to_lng=BURGAS[1]
    )
    results = SearchService(db).search(query, None).results
    assert [r.trip.id for r in results] == ["trip"]
    assert results[0].pass_through
    assert results[0].price_cents == 1100
    assert results[0].pickup_at > results[0].trip.departure_at

    reverse = query.model_copy(
        update={
            "from_lat": BURGAS[0],
            "from_lng": BURGAS[1],
            "to_lat": STARA_ZAGORA[0],
            "to_lng": STARA_ZAGORA[1],
        }
    )
    assert SearchService(db).search(reverse, None).results == []

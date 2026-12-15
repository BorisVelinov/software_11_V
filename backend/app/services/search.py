"""Търсене: груб филтър по геохеш в Postgres, точен филтър със shapely."""

from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from app.repositories.base import Database, Filter
from app.repositories.collections import ConfigRepository, TripRepository, UserRepository
from app.schemas.common import utcnow
from app.schemas.search import SearchQuery, SearchResponse, SearchResult, SortBy
from app.schemas.trip import BookingMode, Trip, TripStatus
from app.services import geo
from app.services.route_matching import match_trip, seats_available

SOFIA = ZoneInfo("Europe/Sofia")
QUERY_CHUNK = 30
MAX_PER_QUERY = 200


def day_bounds(day: date) -> tuple[datetime, datetime]:
    start = datetime.combine(day, time.min, tzinfo=SOFIA)
    return start, datetime.combine(day + timedelta(days=1), time.min, tzinfo=SOFIA)


def passes_filters(trip: Trip, query: SearchQuery) -> bool:
    preferences = trip.preferences
    hour = trip.departure_at.astimezone(SOFIA).hour
    return not (
        (query.instant_only and trip.booking_mode != BookingMode.INSTANT)
        or (query.max_two_back and not preferences.max_two_back)
        or (query.no_smoking and preferences.smoking)
        or (query.pets_allowed and not preferences.pets)
        or (query.verified_only and not trip.driver_snapshot.verified)
        or (query.hour_from is not None and hour < query.hour_from)
        or (query.hour_to is not None and hour >= query.hour_to)
    )


class SearchService:
    def __init__(self, db: Database) -> None:
        self.trips = TripRepository(db)
        self.users = UserRepository(db)
        self.config = ConfigRepository(db)

    def _candidates(self, query: SearchQuery, radius_km: int) -> list[Trip]:
        time_filters: list[Filter] = [("departureAt", ">", utcnow())]
        if query.date:
            start, end = day_bounds(query.date)
            time_filters = [
                ("departureAt", ">", max(start, utcnow())),
                ("departureAt", "<", end),
            ]
        cells = geo.covering_geohashes(query.from_lat, query.from_lng, radius_km)
        found: dict[str, Trip] = {}
        for start_index in range(0, len(cells), QUERY_CHUNK):
            chunk = cells[start_index : start_index + QUERY_CHUNK]
            for trip in self.trips.find(
                [
                    ("routeGeohashes", "array_contains_any", chunk),
                    ("status", "==", TripStatus.ACTIVE),
                    *time_filters,
                ],
                order_by="departureAt",
                limit=MAX_PER_QUERY,
            ):
                found[trip.id] = trip
        return list(found.values())

    def _hidden_drivers(self, viewer_id: str | None, driver_ids: set[str]) -> set[str]:
        if not viewer_id:
            return set()
        viewer = self.users.get(viewer_id)
        hidden = set(viewer.blocked_user_ids) if viewer else set()
        for driver_id in driver_ids - hidden:
            driver = self.users.get(driver_id)
            if driver and viewer_id in driver.blocked_user_ids:
                hidden.add(driver_id)
        return hidden

    def search(self, query: SearchQuery, viewer_id: str | None) -> SearchResponse:
        radius = query.radius_km or self.config.get().default_radius_km
        results = []
        for trip in self._candidates(query, radius):
            if trip.hidden or not passes_filters(trip, query):
                continue
            match = match_trip(
                trip,
                (query.from_lat, query.from_lng),
                (query.to_lat, query.to_lng),
                radius,
            )
            if match is None:
                continue
            seats = seats_available(trip, match.from_stop_index, match.to_stop_index)
            if seats < query.seats:
                continue
            results.append(
                SearchResult(
                    trip=trip,
                    from_stop_index=match.from_stop_index,
                    to_stop_index=match.to_stop_index,
                    price_cents=trip.segment_prices[
                        f"{match.from_stop_index}-{match.to_stop_index}"
                    ],
                    seats_available=seats,
                    pickup_at=trip.departure_at + timedelta(minutes=match.pickup_offset_min),
                    dropoff_at=trip.departure_at + timedelta(minutes=match.dropoff_offset_min),
                    pickup_detour_km=match.pickup_detour_km,
                    dropoff_detour_km=match.dropoff_detour_km,
                    pass_through=not match.exact,
                )
            )

        hidden = self._hidden_drivers(viewer_id, {r.trip.driver_id for r in results})
        results = [r for r in results if r.trip.driver_id not in hidden]
        keys = {
            SortBy.DEPARTURE: lambda r: (r.pickup_at.timestamp(), r.price_cents),
            SortBy.PRICE: lambda r: (r.price_cents, r.pickup_at.timestamp()),
            SortBy.DISTANCE: lambda r: (r.pickup_detour_km, r.pickup_at.timestamp()),
            SortBy.RATING: lambda r: (-r.trip.driver_snapshot.rating, r.pickup_at.timestamp()),
        }
        results.sort(key=keys[query.sort])
        return SearchResponse(results=results, radius_km=radius)

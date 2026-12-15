"""„Сигнал за пътуване“: запазени търсения."""

from collections.abc import Sequence
from zoneinfo import ZoneInfo

from app.core.errors import AppError, NotFoundError
from app.repositories.base import Database
from app.repositories.collections import SavedSearchRepository
from app.schemas.search import SavedSearch, SavedSearchInput
from app.schemas.social import NotificationType
from app.schemas.trip import Trip
from app.services import geo
from app.services.notifications import NotificationService, trip_payload
from app.services.route_matching import match_trip, seats_available

MAX_PER_USER = 10
QUERY_CHUNK = 30


class SavedSearchService:
    def __init__(self, db: Database) -> None:
        self.repo = SavedSearchRepository(db)
        self.notifications = NotificationService(db)

    def list_for(self, user_id: str) -> list[SavedSearch]:
        return self.repo.find([("userId", "==", user_id)])

    def create(self, user_id: str, data: SavedSearchInput) -> SavedSearch:
        if len(self.list_for(user_id)) >= MAX_PER_USER:
            raise AppError("too_many", f"Можете да имате до {MAX_PER_USER} сигнала.")
        origin = data.from_place
        return self.repo.save(
            SavedSearch(
                user_id=user_id,
                from_place=origin,
                to_place=data.to_place,
                date=data.date.isoformat() if data.date else None,
                radius_km=data.radius_km,
                from_cells=geo.covering_geohashes(origin.lat, origin.lng, data.radius_km),
            )
        )

    def delete(self, user_id: str, search_id: str) -> None:
        item = self.repo.get(search_id)
        if item is None or item.user_id != user_id:
            raise NotFoundError("Сигналът не е намерен.")
        self.repo.delete(search_id)

    def notify_matches(self, trips: Sequence[Trip]) -> None:
        """Всички подадени пътувания споделят един маршрут (повтарящи се дати)."""
        if not trips:
            return
        cells = trips[0].route_geohashes
        candidates: dict[str, SavedSearch] = {}
        for start in range(0, len(cells), QUERY_CHUNK):
            chunk = cells[start : start + QUERY_CHUNK]
            for item in self.repo.find([("fromCells", "array_contains_any", chunk)], limit=200):
                candidates[item.id] = item

        for search in candidates.values():
            if search.user_id == trips[0].driver_id:
                continue
            for trip in trips:
                local_date = trip.departure_at.astimezone(ZoneInfo("Europe/Sofia")).date()
                if search.date and local_date.isoformat() != search.date:
                    continue
                match = match_trip(
                    trip,
                    (search.from_place.lat, search.from_place.lng),
                    (search.to_place.lat, search.to_place.lng),
                    search.radius_km,
                )
                if match is None:
                    break
                if seats_available(trip, match.from_stop_index, match.to_stop_index) < 1:
                    continue
                self.notifications.notify(
                    search.user_id,
                    NotificationType.SAVED_SEARCH_MATCH,
                    trip_payload(trip),
                )
                break

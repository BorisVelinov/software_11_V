"""Администрация: статистика, модерация и конфигурация."""

from app.core.errors import NotFoundError
from app.repositories.base import Database
from app.repositories.collections import (
    BookingRepository,
    ConfigRepository,
    ReportRepository,
    TripRepository,
    UserRepository,
)
from app.schemas.admin import AdminStats, AppConfig
from app.schemas.social import Report, ReportCreate, ReportStatus, ReportTarget
from app.services.trips import TripService


class AdminService:
    def __init__(self, db: Database) -> None:
        self.db = db
        self.users = UserRepository(db)
        self.trips = TripRepository(db)
        self.bookings = BookingRepository(db)
        self.reports = ReportRepository(db)
        self.config = ConfigRepository(db)

    def stats(self) -> AdminStats:
        return AdminStats(
            users=self.users.count(),
            trips=self.trips.count(),
            bookings=self.bookings.count(),
            open_reports=self.reports.count([("status", "==", ReportStatus.OPEN)]),
            top_routes=TripService(self.db).popular(10),
        )

    def report(self, reporter_id: str, data: ReportCreate) -> Report:
        repo = self.users if data.target_type == ReportTarget.USER else self.trips
        if repo.get(data.target_id) is None:
            raise NotFoundError("Обектът на сигнала не съществува.")
        return self.reports.save(Report(reporter_id=reporter_id, **data.model_dump()))

    def list_reports(self, status: ReportStatus) -> list[Report]:
        items = self.reports.find([("status", "==", status)], limit=200)
        return sorted(items, key=lambda item: item.created_at, reverse=True)

    def resolve_report(self, report_id: str, status: ReportStatus) -> None:
        if self.reports.get(report_id) is None:
            raise NotFoundError("Докладът не е намерен.")
        self.reports.update(report_id, {"status": status})

    def set_trip_hidden(self, trip_id: str, hidden: bool) -> None:
        if self.trips.get(trip_id) is None:
            raise NotFoundError("Пътуването не е намерено.")
        self.trips.update(trip_id, {"hidden": hidden})

    def set_user_disabled(self, user_id: str, disabled: bool) -> None:
        if self.users.get(user_id) is None:
            raise NotFoundError("Потребителят не е намерен.")
        self.users.update(user_id, {"disabled": disabled})
        for trip in self.trips.find([("driverId", "==", user_id)]):
            self.trips.update(trip.id, {"hidden": disabled})

    def get_config(self) -> AppConfig:
        return self.config.get()

    def save_config(self, config: AppConfig) -> AppConfig:
        self.config.save(config)
        return config

from collections.abc import Callable

from fastapi import APIRouter, Depends

from app.api.deps import get_account_blocker, get_db
from app.core.security import require_admin
from app.repositories.base import Database
from app.schemas.admin import (
    AdminStats,
    AppConfig,
    Disabled,
    ReportList,
    ReportUpdate,
    Visibility,
)
from app.schemas.common import Ok
from app.schemas.social import ReportStatus
from app.services.admin import AdminService

router = APIRouter(prefix="/api/admin", tags=["admin"], dependencies=[Depends(require_admin)])


@router.get("/stats", response_model=AdminStats)
def stats(db: Database = Depends(get_db)) -> AdminStats:
    return AdminService(db).stats()


@router.get("/reports", response_model=ReportList)
def reports(status: ReportStatus = ReportStatus.OPEN, db: Database = Depends(get_db)) -> ReportList:
    return ReportList(items=AdminService(db).list_reports(status))


@router.patch("/reports/{report_id}", response_model=Ok)
def update_report(report_id: str, data: ReportUpdate, db: Database = Depends(get_db)) -> Ok:
    AdminService(db).resolve_report(report_id, data.status)
    return Ok()


@router.patch("/trips/{trip_id}", response_model=Ok)
def moderate_trip(trip_id: str, data: Visibility, db: Database = Depends(get_db)) -> Ok:
    AdminService(db).set_trip_hidden(trip_id, data.hidden)
    return Ok()


@router.patch("/users/{user_id}", response_model=Ok)
def moderate_user(
    user_id: str,
    data: Disabled,
    db: Database = Depends(get_db),
    block: Callable[[str, bool], None] = Depends(get_account_blocker),
) -> Ok:
    AdminService(db).set_user_disabled(user_id, data.disabled)
    block(user_id, data.disabled)
    return Ok()


@router.get("/config", response_model=AppConfig)
def get_config(db: Database = Depends(get_db)) -> AppConfig:
    return AdminService(db).get_config()


@router.put("/config", response_model=AppConfig)
def save_config(data: AppConfig, db: Database = Depends(get_db)) -> AppConfig:
    return AdminService(db).save_config(data)

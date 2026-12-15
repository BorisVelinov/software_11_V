"""Vercel Cron извиква с GET; POST остава за ръчно пускане."""

from collections.abc import Callable

from fastapi import APIRouter, Depends

from app.api.deps import get_db
from app.core.errors import NotFoundError
from app.core.security import require_cron
from app.repositories.base import Database
from app.services.cron import CronService

router = APIRouter(
    prefix="/internal/cron",
    tags=["cron"],
    dependencies=[Depends(require_cron)],
    include_in_schema=False,
)

JOBS: dict[str, Callable[[CronService], int]] = {
    "expire-bookings": CronService.expire_bookings,
    "reminders": CronService.send_reminders,
    "complete-trips": CronService.complete_trips,
    "review-invites": CronService.send_review_invites,
    "publish-reviews": CronService.publish_reviews,
    "purge": CronService.purge_expired,
}


@router.api_route("/all", methods=["GET", "POST"], response_model=dict[str, int])
def run_all(db: Database = Depends(get_db)) -> dict[str, int]:
    return CronService(db).run_all()


@router.api_route("/{job}", methods=["GET", "POST"], response_model=dict[str, int])
def run_job(job: str, db: Database = Depends(get_db)) -> dict[str, int]:
    if job not in JOBS:
        raise NotFoundError("Непозната задача.")
    return {job: JOBS[job](CronService(db))}

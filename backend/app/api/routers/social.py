"""Разговори, известия, отзиви и доклади."""

from fastapi import APIRouter, Depends, Request

from app.api.deps import get_db
from app.core.config import Settings, get_settings
from app.core.rate_limit import limiter
from app.core.security import CurrentUser, get_current_user
from app.repositories.base import Database
from app.schemas.common import Ok
from app.schemas.social import (
    ConversationCreate,
    ConversationCreated,
    Message,
    MessageCreate,
    PendingReviews,
    ReportCreate,
    Review,
    ReviewCreate,
)
from app.services.admin import AdminService
from app.services.conversations import ConversationService
from app.services.notifications import NotificationService
from app.services.reviews import ReviewService

router = APIRouter(prefix="/api", tags=["social"])


@router.post("/conversations", response_model=ConversationCreated)
@limiter.limit("30/minute")
def open_conversation(
    request: Request,
    data: ConversationCreate,
    user: CurrentUser = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> ConversationCreated:
    return ConversationCreated(id=ConversationService(db).open(user.uid, data))


@router.post("/conversations/{conversation_id}/messages", response_model=Message)
@limiter.limit("40/minute")
def send_message(
    request: Request,
    conversation_id: str,
    data: MessageCreate,
    user: CurrentUser = Depends(get_current_user),
    db: Database = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> Message:
    service = ConversationService(db, settings.message_limit_per_minute)
    return service.send(user.uid, conversation_id, data.text)


@router.post("/conversations/{conversation_id}/read", response_model=Ok)
def read_conversation(
    conversation_id: str,
    user: CurrentUser = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> Ok:
    ConversationService(db).mark_read(user.uid, conversation_id)
    return Ok()


@router.post("/notifications/read-all", response_model=Ok)
def read_all_notifications(
    user: CurrentUser = Depends(get_current_user), db: Database = Depends(get_db)
) -> Ok:
    NotificationService(db).mark_all_read(user.uid)
    return Ok()


@router.post("/notifications/{notification_id}/read", response_model=Ok)
def read_notification(
    notification_id: str,
    user: CurrentUser = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> Ok:
    NotificationService(db).mark_read(user.uid, notification_id)
    return Ok()


@router.get("/reviews/pending", response_model=PendingReviews)
def pending_reviews(
    user: CurrentUser = Depends(get_current_user), db: Database = Depends(get_db)
) -> PendingReviews:
    return PendingReviews(items=ReviewService(db).pending(user.uid))


@router.post("/reviews", response_model=Review, status_code=201)
def create_review(
    data: ReviewCreate,
    user: CurrentUser = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> Review:
    return ReviewService(db).create(user.uid, data)


@router.post("/reports", response_model=Ok, status_code=201)
@limiter.limit("10/hour")
def create_report(
    request: Request,
    data: ReportCreate,
    user: CurrentUser = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> Ok:
    AdminService(db).report(user.uid, data)
    return Ok()

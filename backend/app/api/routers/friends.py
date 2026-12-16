"""Приятели и търсене на хора."""

from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request

from app.api.deps import get_db
from app.core.rate_limit import limiter
from app.core.security import CurrentUser, get_current_user
from app.repositories.base import Database
from app.schemas.common import Ok
from app.schemas.social import FriendList, FriendshipChange, People
from app.services.friends import FriendService

router = APIRouter(prefix="/api/friends", tags=["friends"])


@router.get("", response_model=FriendList)
def friends(
    user: CurrentUser = Depends(get_current_user), db: Database = Depends(get_db)
) -> FriendList:
    return FriendService(db).overview(user.uid)


@router.get("/search", response_model=People)
@limiter.limit("60/minute")
def search_people(
    request: Request,
    q: Annotated[str, Query(min_length=2, max_length=254)],
    user: CurrentUser = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> People:
    return People(items=FriendService(db).search(user.uid, q.strip()))


@router.post("/{user_id}", response_model=FriendshipChange)
@limiter.limit("30/hour")
def add_friend(
    request: Request,
    user_id: str,
    user: CurrentUser = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> FriendshipChange:
    return FriendshipChange(friendship=FriendService(db).add(user.uid, user_id))


@router.delete("/{user_id}", response_model=Ok)
def remove_friend(
    user_id: str,
    user: CurrentUser = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> Ok:
    FriendService(db).remove(user.uid, user_id)
    return Ok()

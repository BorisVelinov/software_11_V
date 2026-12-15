from fastapi import APIRouter, Depends

from app.api.deps import get_db
from app.core.security import CurrentUser, get_current_user, get_optional_user
from app.repositories.base import Database
from app.schemas.common import Ok
from app.schemas.social import PublicProfile
from app.services.users import UserService

router = APIRouter(prefix="/api/users", tags=["users"])


@router.get("/{user_id}", response_model=PublicProfile)
def profile(
    user_id: str,
    viewer: CurrentUser | None = Depends(get_optional_user),
    db: Database = Depends(get_db),
) -> PublicProfile:
    return UserService(db).public_profile(user_id, viewer.uid if viewer else None)


@router.post("/{user_id}/block", response_model=Ok)
def block(
    user_id: str,
    user: CurrentUser = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> Ok:
    UserService(db).set_block(user, user_id, True)
    return Ok()


@router.delete("/{user_id}/block", response_model=Ok)
def unblock(
    user_id: str,
    user: CurrentUser = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> Ok:
    UserService(db).set_block(user, user_id, False)
    return Ok()

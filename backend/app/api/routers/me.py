from collections.abc import Callable

from fastapi import APIRouter, Depends

from app.api.deps import get_account_remover, get_db
from app.core.security import CurrentUser, get_current_user
from app.repositories.base import Database
from app.schemas.common import Ok
from app.schemas.user import Me, ProfileUpdate
from app.schemas.vehicle import Vehicle, VehicleInput
from app.services.users import UserService

router = APIRouter(prefix="/api/me", tags=["me"])


@router.get("", response_model=Me)
def get_me(user: CurrentUser = Depends(get_current_user), db: Database = Depends(get_db)) -> Me:
    return UserService(db).me(user)


@router.put("", response_model=Me)
def update_me(
    data: ProfileUpdate,
    user: CurrentUser = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> Me:
    return UserService(db).update_profile(user, data)


@router.delete("", response_model=Ok)
def delete_me(
    user: CurrentUser = Depends(get_current_user),
    db: Database = Depends(get_db),
    remover: Callable[[str], None] = Depends(get_account_remover),
) -> Ok:
    UserService(db).delete_account(user.uid, remover)
    return Ok()


@router.get("/vehicles", response_model=list[Vehicle])
def list_vehicles(
    user: CurrentUser = Depends(get_current_user), db: Database = Depends(get_db)
) -> list[Vehicle]:
    return UserService(db).vehicles(user.uid)


@router.post("/vehicles", response_model=Vehicle, status_code=201)
def add_vehicle(
    data: VehicleInput,
    user: CurrentUser = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> Vehicle:
    return UserService(db).save_vehicle(user.uid, data)


@router.put("/vehicles/{vehicle_id}", response_model=Vehicle)
def edit_vehicle(
    vehicle_id: str,
    data: VehicleInput,
    user: CurrentUser = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> Vehicle:
    return UserService(db).save_vehicle(user.uid, data, vehicle_id)


@router.delete("/vehicles/{vehicle_id}", response_model=Ok)
def remove_vehicle(
    vehicle_id: str,
    user: CurrentUser = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> Ok:
    UserService(db).delete_vehicle(user.uid, vehicle_id)
    return Ok()

from collections.abc import Callable

from fastapi import Depends

from app.core.config import Settings, get_settings
from app.core.supabase import get_supabase_admin
from app.repositories.base import Database
from app.repositories.postgres import PostgresDatabase, get_pool
from app.services.arcgis_client import ArcgisClient


def get_db() -> Database:
    return PostgresDatabase(get_pool())


def get_maps(
    db: Database = Depends(get_db), settings: Settings = Depends(get_settings)
) -> ArcgisClient:
    return ArcgisClient(
        settings.arcgis_api_key.get_secret_value(),
        db,
        geocode_for_storage=settings.arcgis_geocode_for_storage,
    )


def get_account_remover() -> Callable[[str], None]:
    def remove(uid: str) -> None:
        admin = get_supabase_admin()
        admin.delete_user_files(uid)
        admin.delete_user(uid)

    return remove


def get_account_blocker() -> Callable[[str, bool], None]:
    def block(uid: str, disabled: bool) -> None:
        get_supabase_admin().set_banned(uid, disabled)

    return block

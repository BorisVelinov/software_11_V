from functools import lru_cache
from typing import Annotated
from urllib.parse import urlparse

from pydantic import Field, SecretStr, field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_name: str = "ПътУвай"
    timezone: str = "Europe/Sofia"

    # Supabase: адрес на проекта, secret ключ и връзка към Postgres (transaction pooler).
    supabase_url: str = ""
    supabase_secret_key: SecretStr = SecretStr("")
    # Само за стари проекти, които подписват токените с общ JWT secret (HS256).
    supabase_jwt_secret: SecretStr = SecretStr("")
    database_url: SecretStr = SecretStr("")
    db_pool_size: int = 5
    photos_bucket: str = "photos"

    # ArcGIS Location Platform: ключ с права Geocoding и Routing (само в бекенда).
    arcgis_api_key: SecretStr = SecretStr("")
    # true: forStorage=true (платено геокодиране) и кеш на резултатите в базата.
    arcgis_geocode_for_storage: bool = False
    cron_secret: SecretStr = SecretStr("")
    allowed_origins: Annotated[list[str], NoDecode] = Field(
        default_factory=lambda: ["http://localhost:3000"]
    )

    message_limit_per_minute: int = 20

    @field_validator("allowed_origins", mode="before")
    @classmethod
    def split_origins(cls, value: object) -> object:
        if isinstance(value, str):
            return [item.strip() for item in value.split(",") if item.strip()]
        return value

    @field_validator("supabase_url")
    @classmethod
    def strip_slash(cls, value: str) -> str:
        return value.rstrip("/")

    @property
    def supabase_host(self) -> str:
        return urlparse(self.supabase_url).hostname or ""


@lru_cache
def get_settings() -> Settings:
    return Settings()

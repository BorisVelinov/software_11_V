"""Supabase Auth Admin API и Storage. Ползват secret ключа: само от бекенда и скриптовете."""

from functools import lru_cache
from typing import Any

import httpx

from app.core.config import get_settings

BAN_FOREVER = "876000h"  # 100 години


class SupabaseAdmin:
    def __init__(self, url: str, secret_key: str, bucket: str) -> None:
        if not url or not secret_key:
            raise RuntimeError("SUPABASE_URL и SUPABASE_SECRET_KEY не са зададени.")
        self.bucket = bucket
        self.http = httpx.Client(
            base_url=url,
            headers={"apikey": secret_key, "Authorization": f"Bearer {secret_key}"},
            timeout=15,
        )

    def _send(self, method: str, path: str, json: Any = None) -> Any:
        response = self.http.request(method, path, json=json)
        response.raise_for_status()
        return response.json() if response.content else None

    # --- Auth ---

    def create_user(self, email: str, password: str, name: str) -> str:
        """Създава потвърден потребител с имейл и парола; връща id-то му."""
        existing = self.find_user_id(email)
        if existing:
            self._send("PUT", f"/auth/v1/admin/users/{existing}", {"password": password})
            return existing
        user = self._send(
            "POST",
            "/auth/v1/admin/users",
            {
                "email": email,
                "password": password,
                "email_confirm": True,
                "user_metadata": {"full_name": name},
            },
        )
        return str(user["id"])

    def find_user_id(self, email: str) -> str | None:
        page = 1
        while True:
            data = self._send("GET", f"/auth/v1/admin/users?page={page}&per_page=1000")
            users = data.get("users", [])
            for user in users:
                if str(user.get("email", "")).lower() == email.lower():
                    return str(user["id"])
            if len(users) < 1000:
                return None
            page += 1

    def update_app_metadata(self, user_id: str, values: dict[str, Any]) -> None:
        self._send("PUT", f"/auth/v1/admin/users/{user_id}", {"app_metadata": values})

    def set_banned(self, user_id: str, banned: bool) -> None:
        duration = BAN_FOREVER if banned else "none"
        self._send("PUT", f"/auth/v1/admin/users/{user_id}", {"ban_duration": duration})

    def delete_user(self, user_id: str) -> None:
        response = self.http.delete(f"/auth/v1/admin/users/{user_id}")
        if response.status_code != 404:
            response.raise_for_status()

    # --- Storage ---

    def delete_user_files(self, user_id: str) -> None:
        """Трие всички файлове в папката на потребителя (<bucket>/<user_id>/...)."""
        while True:
            items = self._send(
                "POST",
                f"/storage/v1/object/list/{self.bucket}",
                {"prefix": user_id, "limit": 1000, "offset": 0},
            )
            names = [f"{user_id}/{item['name']}" for item in items or [] if item.get("id")]
            if not names:
                return
            self._send("DELETE", f"/storage/v1/object/{self.bucket}", {"prefixes": names})


@lru_cache
def get_supabase_admin() -> SupabaseAdmin:
    settings = get_settings()
    return SupabaseAdmin(
        settings.supabase_url,
        settings.supabase_secret_key.get_secret_value(),
        settings.photos_bucket,
    )

import time
from types import SimpleNamespace
from typing import Any

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec
from starlette.requests import Request

from app.core import security
from app.core.config import Settings

URL = "https://abc.supabase.co"
KEY = ec.generate_private_key(ec.SECP256R1())


@pytest.fixture
def settings(monkeypatch: pytest.MonkeyPatch) -> Settings:
    signing_key = SimpleNamespace(key=KEY.public_key())
    client = SimpleNamespace(get_signing_key_from_jwt=lambda _: signing_key)
    monkeypatch.setattr(security, "_jwks_client", lambda _: client)
    return Settings(supabase_url=URL, supabase_jwt_secret="legacy-secret-at-least-32-bytes-long!")


def token(key: Any = KEY, algorithm: str = "ES256", **overrides: Any) -> str:
    claims = {
        "sub": "8f8e5f9c-0000-4000-8000-000000000001",
        "aud": "authenticated",
        "iss": f"{URL}/auth/v1",
        "exp": int(time.time()) + 600,
        "role": "authenticated",
        "email": "ana@example.com",
        "user_metadata": {"full_name": "Ана", "avatar_url": "https://lh3.googleusercontent.com/a"},
        "app_metadata": {"provider": "google", "admin": True},
        **overrides,
    }
    return jwt.encode(claims, key, algorithm=algorithm)


def user_for(value: str, settings: Settings) -> security.CurrentUser | None:
    scope = {"type": "http", "headers": [(b"authorization", f"Bearer {value}".encode())]}
    return security.get_optional_user(Request(scope), settings)


def test_valid_token(settings: Settings) -> None:
    user = user_for(token(), settings)
    assert user is not None
    assert user.uid.startswith("8f8e5f9c")
    assert (user.name, user.email_verified, user.admin) == ("Ана", True, True)


def test_legacy_hs256_token(settings: Settings) -> None:
    secret = settings.supabase_jwt_secret.get_secret_value()
    assert user_for(token(secret, "HS256"), settings) is not None


@pytest.mark.parametrize(
    "overrides",
    [
        {"exp": int(time.time()) - 3600},
        {"aud": "other"},
        {"iss": "https://evil.supabase.co/auth/v1"},
        {"role": "anon"},
        {"is_anonymous": True},
    ],
)
def test_rejected_claims(settings: Settings, overrides: dict[str, Any]) -> None:
    assert user_for(token(**overrides), settings) is None


def test_wrong_key_and_garbage(settings: Settings) -> None:
    other = ec.generate_private_key(ec.SECP256R1())
    assert user_for(token(other), settings) is None
    assert user_for(token("wrong-secret-that-is-at-least-32-bytes", "HS256"), settings) is None
    assert user_for("not-a-token", settings) is None


def test_email_user_needs_confirmation_flag() -> None:
    claims = {"sub": "u1", "app_metadata": {"provider": "email"}, "user_metadata": {}}
    assert security.user_from_claims(claims).email_verified is False
    claims["user_metadata"] = {"email_verified": True}
    assert security.user_from_claims(claims).email_verified is True
    assert security.user_from_claims(claims).admin is False

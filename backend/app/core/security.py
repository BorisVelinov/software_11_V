"""Проверка на Supabase access token (JWT), който фронтендът праща в Authorization."""

import hmac
from dataclasses import dataclass
from functools import lru_cache
from typing import Any

import jwt
from fastapi import Depends, Request

from app.core.config import Settings, get_settings
from app.core.errors import ForbiddenError, UnauthorizedError


@dataclass(frozen=True)
class CurrentUser:
    uid: str
    email: str = ""
    name: str = ""
    picture: str = ""
    email_verified: bool = False
    admin: bool = False


@lru_cache
def _jwks_client(url: str) -> jwt.PyJWKClient:
    return jwt.PyJWKClient(f"{url}/auth/v1/.well-known/jwks.json", cache_keys=True, lifespan=600)


def decode_token(token: str, settings: Settings) -> dict[str, Any]:
    """Проверява подписа, срока, издателя и аудиторията. Хвърля jwt.PyJWTError."""
    options: jwt.types.Options = {"require": ["exp", "sub", "aud", "iss"]}
    issuer = f"{settings.supabase_url}/auth/v1"
    header = jwt.get_unverified_header(token)
    if header.get("alg") == "HS256":
        # Стари проекти с общ JWT secret; новите подписват с асиметричен ключ.
        secret = settings.supabase_jwt_secret.get_secret_value()
        if not secret:
            raise jwt.InvalidAlgorithmError("HS256 изисква SUPABASE_JWT_SECRET")
        key: Any = secret
        algorithms = ["HS256"]
    else:
        key = _jwks_client(settings.supabase_url).get_signing_key_from_jwt(token).key
        algorithms = ["ES256", "RS256", "EdDSA"]
    claims: dict[str, Any] = jwt.decode(
        token,
        key,
        algorithms=algorithms,
        audience="authenticated",
        issuer=issuer,
        options=options,
        leeway=30,
    )
    return claims


def user_from_claims(claims: dict[str, Any]) -> CurrentUser:
    metadata: dict[str, Any] = claims.get("user_metadata") or {}
    app_metadata: dict[str, Any] = claims.get("app_metadata") or {}
    verified = metadata.get("email_verified") is True or app_metadata.get("provider") == "google"
    return CurrentUser(
        uid=str(claims["sub"]),
        email=str(claims.get("email") or ""),
        name=str(metadata.get("full_name") or metadata.get("name") or ""),
        picture=str(metadata.get("avatar_url") or metadata.get("picture") or ""),
        email_verified=verified,
        admin=app_metadata.get("admin") is True,
    )


def get_optional_user(
    request: Request, settings: Settings = Depends(get_settings)
) -> CurrentUser | None:
    header = request.headers.get("authorization", "")
    if not header.lower().startswith("bearer "):
        return None
    try:
        claims = decode_token(header[7:], settings)
    except jwt.PyJWTError:
        return None
    if claims.get("role") != "authenticated" or claims.get("is_anonymous") is True:
        return None
    return user_from_claims(claims)


def get_current_user(user: CurrentUser | None = Depends(get_optional_user)) -> CurrentUser:
    if user is None:
        raise UnauthorizedError()
    return user


def require_admin(user: CurrentUser = Depends(get_current_user)) -> CurrentUser:
    if not user.admin:
        raise ForbiddenError("Достъпът е само за администратори.")
    return user


def require_cron(request: Request, settings: Settings = Depends(get_settings)) -> None:
    """Vercel Cron изпраща `Authorization: Bearer <CRON_SECRET>`."""
    secret = settings.cron_secret.get_secret_value()
    provided = request.headers.get("x-cron-secret") or request.headers.get(
        "authorization", ""
    ).removeprefix("Bearer ")
    if not secret or not hmac.compare_digest(provided.encode(), secret.encode()):
        raise ForbiddenError("Невалиден ключ за планирана задача.")

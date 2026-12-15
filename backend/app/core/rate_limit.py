"""Rate limiting със slowapi.

Броячите са в паметта на инстанцията (serverless), затова лимитът е защита от
злоупотреба на ниво инстанция. Строгият лимит за съобщения се пази в базата данни.
"""

from hashlib import sha256

from slowapi import Limiter
from starlette.requests import Request


def client_key(request: Request) -> str:
    credential = request.headers.get("authorization")
    if credential:
        return sha256(credential.encode()).hexdigest()
    forwarded = request.headers.get("x-forwarded-for", "")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


limiter = Limiter(key_func=client_key, default_limits=["240/minute"])

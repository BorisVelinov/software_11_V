import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from slowapi.middleware import SlowAPIMiddleware

from app.api.routers import (
    admin,
    bookings,
    cron,
    friends,
    geocode,
    me,
    search,
    social,
    trips,
    users,
)
from app.core.config import get_settings
from app.core.errors import register_error_handlers
from app.core.rate_limit import limiter
from app.schemas.common import ErrorResponse, Ok

logging.basicConfig(
    level=logging.INFO,
    format='{"time":"%(asctime)s","level":"%(levelname)s","logger":"%(name)s","msg":"%(message)s"}',
)
# httpx записва всяка заявка; ключовете не са в URL-ите, но логът е излишен.
logging.getLogger("httpx").setLevel(logging.WARNING)


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title=f"{settings.app_name} API",
        version="0.1.0",
        responses={400: {"model": ErrorResponse}},
    )
    app.state.limiter = limiter
    app.add_middleware(SlowAPIMiddleware)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.allowed_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
        allow_headers=["Authorization", "Content-Type"],
    )
    register_error_handlers(app)
    for module in (
        me,
        users,
        geocode,
        trips,
        search,
        bookings,
        social,
        friends,
        admin,
        cron,
    ):
        app.include_router(module.router)

    @app.get("/health", response_model=Ok)
    def health() -> Ok:
        return Ok()

    return app


app = create_app()

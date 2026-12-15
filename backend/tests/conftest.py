from collections.abc import AsyncIterator, Iterator

import httpx
import pytest
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool

from app.api.deps import get_account_blocker, get_account_remover, get_db, get_maps
from app.core.config import get_settings
from app.core.errors import UnauthorizedError
from app.core.rate_limit import limiter
from app.core.security import CurrentUser, get_current_user, get_optional_user
from app.main import app
from app.repositories.base import Database
from app.repositories.postgres import DbConnection, PostgresDatabase
from tests.factories import make_route
from tests.fake_db import FakeDatabase
from tests.postgres import temporary_database, truncate_all


class StubMaps:
    async def directions(self, points: list[tuple[float, float]]) -> list[object]:
        return [make_route(points)]


def pytest_addoption(parser: pytest.Parser) -> None:
    parser.addoption(
        "--postgres",
        action="store_true",
        help="тестове срещу истински Postgres със схемата от supabase/migrations",
    )


@pytest.fixture(scope="session")
def postgres_url(request: pytest.FixtureRequest) -> Iterator[str | None]:
    if not request.config.getoption("--postgres"):
        yield None
        return
    with temporary_database() as url:
        yield url


@pytest.fixture(scope="session")
def postgres_pool(postgres_url: str | None) -> Iterator[ConnectionPool[DbConnection] | None]:
    if postgres_url is None:
        yield None
        return
    pool: ConnectionPool[DbConnection] = ConnectionPool(
        postgres_url,
        min_size=1,
        max_size=20,
        kwargs={"prepare_threshold": None, "row_factory": dict_row},
        open=True,
    )
    yield pool
    pool.close()


@pytest.fixture
def db(postgres_pool: ConnectionPool[DbConnection] | None) -> Database:
    """In-memory база по подразбиране; с --postgres истинската, изчистена преди теста."""
    if postgres_pool is None:
        return FakeDatabase()
    with postgres_pool.connection() as connection:
        truncate_all(connection)
    return PostgresDatabase(postgres_pool)


@pytest.fixture
async def client(
    db: Database, monkeypatch: pytest.MonkeyPatch
) -> AsyncIterator[httpx.AsyncClient]:
    """Потребителят се задава с хедър X-Test-User; „admin“ има админ права."""
    from fastapi import Depends, Request

    def optional_user(request: Request) -> CurrentUser | None:
        uid = request.headers.get("x-test-user")
        if not uid:
            return None
        return CurrentUser(uid=uid, email=f"{uid}@example.com", admin=uid == "admin")

    def current_user(user: CurrentUser | None = Depends(optional_user)) -> CurrentUser:
        if user is None:
            raise UnauthorizedError()
        return user

    monkeypatch.setenv("CRON_SECRET", "test-secret")
    get_settings.cache_clear()
    limiter.enabled = False
    app.dependency_overrides.update(
        {
            get_db: lambda: db,
            get_maps: StubMaps,
            get_optional_user: optional_user,
            get_current_user: current_user,
            get_account_remover: lambda: lambda uid: None,
            get_account_blocker: lambda: lambda uid, disabled: None,
        }
    )
    transport = httpx.ASGITransport(app=app, raise_app_exceptions=False)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as http:
        yield http
    app.dependency_overrides.clear()
    get_settings.cache_clear()
    limiter.enabled = True

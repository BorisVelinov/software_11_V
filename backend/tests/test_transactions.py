from collections.abc import Iterator
from contextlib import contextmanager
from typing import Any

import pytest
from psycopg import errors

from app.core.errors import ConflictError
from app.repositories import postgres


class StubConnection:
    @contextmanager
    def transaction(self) -> Iterator[None]:
        yield


class StubPool:
    @contextmanager
    def connection(self) -> Iterator[StubConnection]:
        yield StubConnection()


@pytest.fixture
def database(monkeypatch: pytest.MonkeyPatch) -> postgres.PostgresDatabase:
    monkeypatch.setattr("app.repositories.postgres.time.sleep", lambda _: None)
    return postgres.PostgresDatabase(StubPool())  # type: ignore[arg-type]


def test_deadlock_is_retried(database: postgres.PostgresDatabase) -> None:
    calls: list[int] = []

    def operation(_: Any) -> str:
        calls.append(1)
        if len(calls) < 3:
            raise errors.DeadlockDetected("deadlock")
        return "ok"

    assert database.run_transaction(operation) == "ok"
    assert len(calls) == 3


def test_persistent_contention_becomes_conflict(database: postgres.PostgresDatabase) -> None:
    def operation(_: Any) -> None:
        raise errors.SerializationFailure("busy")

    with pytest.raises(ConflictError):
        database.run_transaction(operation)


def test_other_errors_are_not_retried(database: postgres.PostgresDatabase) -> None:
    calls: list[int] = []

    def operation(_: Any) -> None:
        calls.append(1)
        raise ValueError("bug")

    with pytest.raises(ValueError):
        database.run_transaction(operation)
    assert len(calls) == 1

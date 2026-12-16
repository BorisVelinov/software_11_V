"""In-memory `Database` за тестовете (без Postgres).

Пази редовете като речници, както ги връща psycopg: jsonb колоните са обикновени
dict/list, а транзакциите се изпълняват една по една и се връщат при грешка.
"""

import copy
import threading
from collections.abc import Callable, Sequence
from datetime import datetime, timedelta
from typing import Any, TypeVar

from app.repositories.base import Database, Filter, Json, Order, Row
from app.schemas.common import utcnow

R = TypeVar("R")


def _plain(value: Any) -> Any:
    return copy.deepcopy(value.value if isinstance(value, Json) else value)


def _matches(row: Row, column: str, op: str, expected: Any) -> bool:
    if column not in row:
        raise KeyError(f"няма колона {column}")
    value = row[column]
    expected = _plain(expected)
    if op == "==":
        return bool(value == expected)
    if op == "!=":
        return bool(value != expected)
    if op == "in":
        return value in expected
    if op == "array_contains":
        return expected in (value or [])
    if op == "array_contains_any":
        return bool(set(value or []) & set(expected))
    if value is None or expected is None:
        return False
    if op == "icontains":
        return expected.casefold() in value.casefold()
    return bool(
        {
            "<": value < expected,
            "<=": value <= expected,
            ">": value > expected,
            ">=": value >= expected,
        }[op]
    )


class FakeDatabase(Database):
    def __init__(self) -> None:
        self.tables: dict[str, dict[str, Row]] = {}
        self.lock = threading.RLock()
        self.local = threading.local()

    def _check(self, tx: Any) -> None:
        """В Postgres заявка без tx по време на транзакция ползва друга връзка и може да
        чака вечно ред, заключен от същата транзакция."""
        active = getattr(self.local, "tx", None)
        assert active is None or tx is active, "заявка без tx вътре в транзакция"

    def _table(self, name: str) -> dict[str, Row]:
        return self.tables.setdefault(name, {})

    def _rows(self, table: str, filters: Sequence[Filter]) -> list[Row]:
        return [
            row
            for row in self._table(table).values()
            if all(_matches(row, column, op, value) for column, op, value in filters)
        ]

    def run_transaction(self, operation: Callable[[Any], R]) -> R:
        with self.lock:
            assert getattr(self.local, "tx", None) is None, "вложена транзакция"
            snapshot = copy.deepcopy(self.tables)
            self.local.tx = object()
            try:
                return operation(self.local.tx)
            except BaseException:
                self.tables = snapshot
                raise
            finally:
                self.local.tx = None

    def select(
        self,
        table: str,
        filters: Sequence[Filter] = (),
        order: Order | None = None,
        limit: int | None = None,
        tx: Any = None,
    ) -> list[Row]:
        self._check(tx)
        with self.lock:
            rows = self._rows(table, filters)
            if order:
                rows.sort(key=lambda row: row[order.column], reverse=order.descending)
            return copy.deepcopy(rows[:limit] if limit else rows)

    def count(self, table: str, filters: Sequence[Filter] = ()) -> int:
        self._check(None)
        with self.lock:
            return len(self._rows(table, filters))

    def upsert(self, table: str, rows: Sequence[Row], tx: Any = None) -> None:
        self._check(tx)
        with self.lock:
            for row in rows:
                for value in row.values():
                    assert not isinstance(value, dict), "вложен обект без Json(...)"
                self._table(table)[row["id"]] = {key: _plain(value) for key, value in row.items()}

    def update(self, table: str, filters: Sequence[Filter], fields: Row, tx: Any = None) -> None:
        self._check(tx)
        with self.lock:
            for row in self._rows(table, filters):
                for column in fields:
                    assert column in row, f"няма колона {column}"
                row.update({key: _plain(value) for key, value in fields.items()})

    def delete(self, table: str, filters: Sequence[Filter], tx: Any = None) -> None:
        self._check(tx)
        with self.lock:
            for row in self._rows(table, filters):
                del self._table(table)[row["id"]]

    def rate_hit(self, key: str, limit: int, window: timedelta) -> bool:
        self._check(None)
        with self.lock:
            now = utcnow()
            row = self._table("rate_limits").get(key)
            start: datetime | None = row["window_start"] if row else None
            if row is None or start is None or start <= now - window:
                row = {"id": key, "window_start": now, "count": 0, "expires_at": now}
            row["count"] += 1
            row["expires_at"] = now + timedelta(hours=1)
            self._table("rate_limits")[key] = row
            return bool(row["count"] <= limit)

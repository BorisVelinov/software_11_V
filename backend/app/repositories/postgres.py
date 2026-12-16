"""Postgres (Supabase) реализация на `Database`."""

import random
import re
import time
from collections.abc import Callable, Iterator, Sequence
from contextlib import contextmanager
from datetime import timedelta
from functools import lru_cache
from typing import Any, TypeVar

from psycopg import Connection, errors, sql
from psycopg.rows import DictRow, dict_row
from psycopg.types.json import Jsonb
from psycopg_pool import ConnectionPool

from app.core.config import get_settings
from app.core.errors import ConflictError
from app.repositories.base import Database, Filter, Json, Order, Row

R = TypeVar("R")
TRANSACTION_ATTEMPTS = 5
RETRYABLE = (errors.SerializationFailure, errors.DeadlockDetected, errors.LockNotAvailable)

DbConnection = Connection[DictRow]


@lru_cache
def get_pool() -> ConnectionPool[DbConnection]:
    settings = get_settings()
    url = settings.database_url.get_secret_value()
    if not url:
        raise RuntimeError("DATABASE_URL не е зададен.")
    return ConnectionPool(
        url,
        min_size=1,
        max_size=max(1, settings.db_pool_size),
        max_idle=60,
        # Supabase transaction pooler не поддържа prepared statements.
        kwargs={"prepare_threshold": None, "row_factory": dict_row},
        check=ConnectionPool.check_connection,
        open=True,
    )


def _value(value: Any) -> Any:
    return Jsonb(value.value) if isinstance(value, Json) else value


def _where(filters: Sequence[Filter]) -> tuple[sql.Composable, list[Any]]:
    if not filters:
        return sql.SQL(""), []
    parts: list[sql.Composable] = []
    params: list[Any] = []
    for column, op, value in filters:
        name = sql.Identifier(column)
        if op in ("==", "!=") and value is None:
            null = "is null" if op == "==" else "is not null"
            parts.append(sql.SQL("{} " + null).format(name))
            continue
        if op == "array_contains":
            parts.append(sql.SQL("%s = any({})").format(name))
        elif op == "array_contains_any":
            parts.append(sql.SQL("{} && %s").format(name))
        elif op == "in":
            parts.append(sql.SQL("{} = any(%s)").format(name))
        elif op == "icontains":
            parts.append(sql.SQL("{} ilike %s").format(name))
            params.append("%" + re.sub(r"([\\%_])", r"\\\1", value) + "%")
            continue
        else:
            operator = {"==": "=", "!=": "<>"}.get(op, op)
            parts.append(sql.SQL("{} " + operator + " %s").format(name))
        params.append(_value(value))
    return sql.SQL(" where ") + sql.SQL(" and ").join(parts), params


class PostgresDatabase(Database):
    def __init__(self, pool: ConnectionPool[DbConnection]) -> None:
        self.pool = pool

    @contextmanager
    def _connection(self, tx: DbConnection | None) -> Iterator[DbConnection]:
        if tx is not None:
            yield tx
        else:
            with self.pool.connection() as connection:
                yield connection

    def run_transaction(self, operation: Callable[[Any], R]) -> R:
        for attempt in range(TRANSACTION_ATTEMPTS):
            try:
                with self.pool.connection() as connection, connection.transaction():
                    return operation(connection)
            except RETRYABLE:
                time.sleep(random.uniform(0, 0.05 * 2**attempt))
        raise ConflictError("В момента има много заявки. Опитайте отново.", "busy")

    def select(
        self,
        table: str,
        filters: Sequence[Filter] = (),
        order: Order | None = None,
        limit: int | None = None,
        tx: Any = None,
    ) -> list[Row]:
        where, params = _where(filters)
        query = sql.SQL("select * from {}").format(sql.Identifier(table)) + where
        if order:
            direction = sql.SQL(" desc" if order.descending else " asc")
            query += sql.SQL(" order by {}").format(sql.Identifier(order.column)) + direction
        if limit:
            query += sql.SQL(" limit %s")
            params.append(limit)
        if tx is not None:
            # Редовете, прочетени в транзакция, остават заключени до commit.
            query += sql.SQL(" for update")
        with self._connection(tx) as connection:
            return [dict(row) for row in connection.execute(query, params).fetchall()]

    def count(self, table: str, filters: Sequence[Filter] = ()) -> int:
        where, params = _where(filters)
        query = sql.SQL("select count(*) as n from {}").format(sql.Identifier(table)) + where
        with self._connection(None) as connection:
            row = connection.execute(query, params).fetchone()
        return int(row["n"]) if row else 0

    def upsert(self, table: str, rows: Sequence[Row], tx: Any = None) -> None:
        if not rows:
            return
        columns = list(rows[0])
        updates = [column for column in columns if column != "id"]
        query = sql.SQL(
            "insert into {table} ({columns}) values ({values}) on conflict (id) do update set {set}"
        ).format(
            table=sql.Identifier(table),
            columns=sql.SQL(", ").join(map(sql.Identifier, columns)),
            values=sql.SQL(", ").join(sql.Placeholder() * len(columns)),
            set=sql.SQL(", ").join(
                sql.SQL("{0} = excluded.{0}").format(sql.Identifier(column)) for column in updates
            ),
        )
        params = [[_value(row[column]) for column in columns] for row in rows]
        with self._connection(tx) as connection, connection.cursor() as cursor:
            cursor.executemany(query, params)

    def update(self, table: str, filters: Sequence[Filter], fields: Row, tx: Any = None) -> None:
        if not fields:
            return
        where, params = _where(filters)
        assignments = sql.SQL(", ").join(
            sql.SQL("{} = %s").format(sql.Identifier(column)) for column in fields
        )
        query = sql.SQL("update {} set ").format(sql.Identifier(table)) + assignments + where
        with self._connection(tx) as connection:
            connection.execute(query, [*map(_value, fields.values()), *params])

    def delete(self, table: str, filters: Sequence[Filter], tx: Any = None) -> None:
        where, params = _where(filters)
        query = sql.SQL("delete from {}").format(sql.Identifier(table)) + where
        with self._connection(tx) as connection:
            connection.execute(query, params)

    def rate_hit(self, key: str, limit: int, window: timedelta) -> bool:
        query = """
            insert into rate_limits as r (id, window_start, count, expires_at)
            values (%(key)s, now(), 1, now() + interval '1 hour')
            on conflict (id) do update set
              count = case when r.window_start <= now() - %(window)s then 1 else r.count + 1 end,
              window_start = case when r.window_start <= now() - %(window)s
                then now() else r.window_start end,
              expires_at = now() + interval '1 hour'
            returning count
        """
        with self._connection(None) as connection:
            row = connection.execute(query, {"key": key, "window": window}).fetchone()
        return bool(row and row["count"] <= limit)

"""Временна база за `pytest --postgres`: празна база + обектите на Supabase + миграциите.

Ползва TEST_DATABASE_URL (сървър, в който може да се създаде база), иначе пуска локален
Postgres чрез pgserver. Базата се трие в края.
"""

import logging
import os
import secrets
import tempfile
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import Any

import psycopg
from psycopg import sql
from psycopg.conninfo import make_conninfo
from psycopg.rows import tuple_row

ROOT = Path(__file__).resolve().parents[2]
MIGRATIONS = ROOT / "supabase" / "migrations"
STUBS = Path(__file__).with_name("supabase_stubs.sql")


def _server_url() -> tuple[str, Any]:
    url = os.getenv("TEST_DATABASE_URL")
    if url:
        return url, None
    import pgserver

    logging.getLogger("pgserver").setLevel(logging.WARNING)

    server = pgserver.get_server(  # type: ignore[attr-defined]
        tempfile.mkdtemp(prefix="petuvai-pg-"), cleanup_mode="stop"
    )
    return str(server.get_uri()), server


@contextmanager
def temporary_database() -> Iterator[str]:
    server_url, server = _server_url()
    name = f"petuvai_test_{secrets.token_hex(4)}"
    with psycopg.connect(server_url, autocommit=True) as admin:
        admin.execute(sql.SQL("create database {}").format(sql.Identifier(name)))
    url = make_conninfo(server_url, dbname=name)
    try:
        with psycopg.connect(url, autocommit=True) as connection:
            # Ролите са общи за целия сървър; при повторно пускане вече съществуват.
            stubs = STUBS.read_text(encoding="utf-8")
            for role in ("anon", "authenticated"):
                exists = connection.execute(
                    "select 1 from pg_roles where rolname = %s", (role,)
                ).fetchone()
                if exists:
                    stubs = stubs.replace(f"create role {role} nologin;", "")
            connection.execute(stubs.encode())
            for migration in sorted(MIGRATIONS.glob("*.sql")):
                connection.execute(migration.read_text(encoding="utf-8").encode())
        yield url
    finally:
        with psycopg.connect(server_url, autocommit=True) as admin:
            admin.execute(
                sql.SQL("drop database if exists {} with (force)").format(sql.Identifier(name))
            )
        if server is not None:
            # Спираме сега, докато изходът на pytest още е отворен.
            server.cleanup()


def truncate_all(connection: psycopg.Connection[Any]) -> None:
    with connection.cursor(row_factory=tuple_row) as cursor:
        tables = [
            row[0]
            for row in cursor.execute(
                "select tablename from pg_tables where schemaname = 'public'"
            ).fetchall()
        ]
    connection.execute(
        sql.SQL("truncate {}").format(
            sql.SQL(", ").join(sql.Identifier("public", table) for table in tables)
        )
    )

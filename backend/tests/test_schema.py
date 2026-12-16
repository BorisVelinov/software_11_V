"""SQL миграцията и Python моделите трябва да описват едни и същи колони."""

import re
from pathlib import Path

import pytest
from psycopg import sql

from app.repositories import collections
from app.repositories.base import Json, Repository, json_columns
from app.repositories.postgres import _where
from app.schemas.admin import AppConfig
from app.schemas.common import Document

MIGRATIONS = Path(__file__).parents[2] / "supabase" / "migrations"
TABLE_RE = re.compile(r"create table public\.(\w+) \((.*?)\n\);", re.S)


def sql_tables() -> dict[str, dict[str, str]]:
    tables = {}
    text = "\n".join(path.read_text(encoding="utf-8") for path in sorted(MIGRATIONS.glob("*.sql")))
    for name, body in TABLE_RE.findall(text):
        columns = {}
        for line in body.strip().splitlines():
            column, kind, *_ = line.strip().rstrip(",").split()
            columns[column] = kind
        tables[name] = columns
    return tables


REPOSITORIES: list[tuple[type[Repository[Document]], str | None]] = [
    (collections.UserRepository, None),  # type: ignore[list-item]
    (collections.VehicleRepository, "user_id"),  # type: ignore[list-item]
    (collections.TripRepository, None),  # type: ignore[list-item]
    (collections.BookingRepository, None),  # type: ignore[list-item]
    (collections.ConversationRepository, None),  # type: ignore[list-item]
    (collections.MessageRepository, "conversation_id"),  # type: ignore[list-item]
    (collections.FriendshipRepository, None),  # type: ignore[list-item]
    (collections.ReviewRepository, None),  # type: ignore[list-item]
    (collections.NotificationRepository, None),  # type: ignore[list-item]
    (collections.SavedSearchRepository, None),  # type: ignore[list-item]
    (collections.ReportRepository, None),  # type: ignore[list-item]
]


@pytest.mark.parametrize(("repository", "scope"), REPOSITORIES)
def test_columns_match_models(repository: type[Repository[Document]], scope: str | None) -> None:
    table = sql_tables()[repository.table]
    expected = set(repository.model.model_fields) | ({scope} if scope else set())
    assert set(table) == expected
    for column in json_columns(repository.model):
        assert table[column] == "jsonb", column
    for column, kind in table.items():
        if kind == "jsonb":
            assert column in json_columns(repository.model), column


def test_config_table_matches_model() -> None:
    assert set(sql_tables()["app_config"]) == {"id", *AppConfig.model_fields}


def render(filters: list[tuple[str, str, object]]) -> tuple[str, list[object]]:
    where, params = _where(filters)
    return sql.Composed([where]).as_string(None), params


def test_where_clauses() -> None:
    text, params = render(
        [
            ("status", "==", "active"),
            ("expires_at", "==", None),
            ("route_geohashes", "array_contains_any", ["sx8"]),
            ("participant_ids", "array_contains", "ana"),
            ("id", "in", ["a", "b"]),
            ("departure_at", ">=", 1),
        ]
    )
    assert text == (
        ' where "status" = %s and "expires_at" is null and "route_geohashes" && %s'
        ' and %s = any("participant_ids") and "id" = any(%s) and "departure_at" >= %s'
    )
    assert params == ["active", ["sx8"], "ana", ["a", "b"], 1]


def test_json_values_are_wrapped() -> None:
    from tests.factories import make_trip

    repo = collections.TripRepository(None)  # type: ignore[arg-type]
    row = repo._row(make_trip())
    assert isinstance(row["stops"], Json) and isinstance(row["segment_seats"], Json)
    assert row["stops"].value[0]["etaOffsetMin"] == 0
    assert row["route_geohashes"] and isinstance(row["route_geohashes"], list)
    assert row["status"] == "active"

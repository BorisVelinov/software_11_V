"""Слой за данни: модели ↔ редове в Postgres.

Услугите работят с `Repository` и имената на полетата от API-то (camelCase).
`Database` е единственото място, което знае как се пазят редовете:
`app.repositories.postgres.PostgresDatabase` в Supabase, `tests.fake_db.FakeDatabase` в тестовете.
"""

import secrets
from abc import ABC, abstractmethod
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from datetime import timedelta
from enum import Enum
from functools import cache
from types import NoneType, UnionType
from typing import Any, TypeVar, Union, get_args, get_origin

from pydantic import BaseModel
from pydantic_core import to_jsonable_python

from app.schemas.common import Document

R = TypeVar("R")

Filter = tuple[str, str, Any]
Row = dict[str, Any]
OPERATORS = (
    "==",
    "!=",
    "<",
    "<=",
    ">",
    ">=",
    "in",
    "array_contains",
    "array_contains_any",
    "icontains",
)


@dataclass(frozen=True)
class Json:
    """Стойност за колона от тип jsonb."""

    value: Any


@dataclass(frozen=True)
class Order:
    column: str
    descending: bool = False


class Database(ABC):
    """Операции върху таблица; колоните във филтрите са в snake_case."""

    @abstractmethod
    def run_transaction(self, operation: Callable[[Any], R]) -> R:
        """Изпълнява operation атомарно. Прочетените с tx редове са заключени до края."""

    @abstractmethod
    def select(
        self,
        table: str,
        filters: Sequence[Filter] = (),
        order: Order | None = None,
        limit: int | None = None,
        tx: Any = None,
    ) -> list[Row]: ...

    @abstractmethod
    def count(self, table: str, filters: Sequence[Filter] = ()) -> int: ...

    @abstractmethod
    def upsert(self, table: str, rows: Sequence[Row], tx: Any = None) -> None: ...

    @abstractmethod
    def update(
        self, table: str, filters: Sequence[Filter], fields: Row, tx: Any = None
    ) -> None: ...

    @abstractmethod
    def delete(self, table: str, filters: Sequence[Filter], tx: Any = None) -> None: ...

    @abstractmethod
    def rate_hit(self, key: str, limit: int, window: timedelta) -> bool:
        """Атомарно брои действие; False, ако лимитът в прозореца е изчерпан."""


def _is_json(annotation: Any) -> bool:
    """Вложените обекти отиват в jsonb, списъците от низове в text[]."""
    origin = get_origin(annotation)
    if origin in (Union, UnionType):
        return any(_is_json(arg) for arg in get_args(annotation) if arg is not NoneType)
    if origin is list:
        (item,) = get_args(annotation)
        return item is not str
    if origin is dict or annotation is dict:
        return True
    return isinstance(annotation, type) and issubclass(annotation, BaseModel)


@cache
def json_columns(model: type[BaseModel]) -> frozenset[str]:
    return frozenset(
        name for name, field in model.model_fields.items() if _is_json(field.annotation)
    )


def _camel(name: str) -> str:
    head, *rest = name.split("_")
    return head + "".join(part.title() for part in rest)


@cache
def column_names(model: type[BaseModel]) -> dict[str, str]:
    """Име от API-то (alias или camelCase) или от Python → колона."""
    names: dict[str, str] = {}
    for name, field in model.model_fields.items():
        names[name] = name
        names[_camel(name)] = name
        if field.alias:
            names[field.alias] = name
    return names


def to_column_value(model: type[BaseModel], column: str, value: Any) -> Any:
    if value is None:
        return None
    if column in json_columns(model):
        return Json(to_jsonable_python(value, by_alias=True))
    if isinstance(value, Enum):
        return value.value
    if isinstance(value, list):
        return [item.value if isinstance(item, Enum) else item for item in value]
    return value


class Repository[T: Document]:
    model: type[T]
    table: str
    # Колона, която ограничава хранилището до един собственик (напр. колите на потребител).
    scope: tuple[str, str] | None = None

    def __init__(self, db: Database) -> None:
        self.db = db

    def new_id(self) -> str:
        return secrets.token_urlsafe(15)

    def _column(self, name: str) -> str:
        try:
            return column_names(self.model)[name]
        except KeyError:
            raise ValueError(f"{self.table}: непознато поле {name}") from None

    def _filters(self, filters: Sequence[Filter]) -> list[Filter]:
        result: list[Filter] = []
        for name, op, value in filters:
            if op not in OPERATORS:
                raise ValueError(f"непознат оператор {op}")
            column = self._column(name)
            converted: Any
            if op in ("in", "array_contains_any"):
                converted = [to_column_value(self.model, column, item) for item in value]
                if column in json_columns(self.model):
                    raise ValueError(f"{op} не се поддържа за {column}")
            else:
                converted = to_column_value(self.model, column, value)
            result.append((column, op, converted))
        if self.scope:
            result.append((self.scope[0], "==", self.scope[1]))
        return result

    def _row(self, document: T) -> Row:
        row = {
            name: to_column_value(self.model, name, getattr(document, name))
            for name in self.model.model_fields
        }
        if self.scope:
            row[self.scope[0]] = self.scope[1]
        return row

    def _parse(self, row: Row) -> T:
        scope_column = self.scope[0] if self.scope else None
        return self.model.model_validate(
            {key: value for key, value in row.items() if key != scope_column}
        )

    def get(self, doc_id: str, tx: Any = None) -> T | None:
        if not doc_id:
            return None
        rows = self.db.select(self.table, self._filters([("id", "==", doc_id)]), limit=1, tx=tx)
        return self._parse(rows[0]) if rows else None

    def save(self, document: T, tx: Any = None) -> T:
        if not document.id:
            document.id = self.new_id()
        self.db.upsert(self.table, [self._row(document)], tx)
        return document

    def save_many(self, documents: Sequence[T]) -> None:
        for document in documents:
            if not document.id:
                document.id = self.new_id()
        self.db.upsert(self.table, [self._row(document) for document in documents])

    def update(self, doc_id: str, fields: dict[str, Any], tx: Any = None) -> None:
        """fields използва имената от API-то (camelCase)."""
        columns = {}
        for name, value in fields.items():
            column = self._column(name)
            columns[column] = to_column_value(self.model, column, value)
        self.db.update(self.table, self._filters([("id", "==", doc_id)]), columns, tx)

    def delete(self, doc_id: str, tx: Any = None) -> None:
        self.db.delete(self.table, self._filters([("id", "==", doc_id)]), tx)

    def find(
        self,
        filters: Sequence[Filter] = (),
        order_by: str | None = None,
        descending: bool = False,
        limit: int | None = None,
        tx: Any = None,
    ) -> list[T]:
        order = Order(self._column(order_by), descending) if order_by else None
        rows = self.db.select(self.table, self._filters(filters), order, limit, tx)
        return [self._parse(row) for row in rows]

    def count(self, filters: Sequence[Filter] = ()) -> int:
        return self.db.count(self.table, self._filters(filters))

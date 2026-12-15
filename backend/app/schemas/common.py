from datetime import UTC, datetime
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel

BG_LAT = (41.2, 44.25)
BG_LNG = (22.3, 28.7)


class CamelModel(BaseModel):
    """API-то използва camelCase; в базата колоните са в snake_case."""

    model_config = ConfigDict(
        alias_generator=to_camel,
        populate_by_name=True,
        serialize_by_alias=True,
        str_strip_whitespace=True,
        # В отговорите полетата със стойност по подразбиране винаги присъстват.
        json_schema_serialization_defaults_required=True,
    )


class Document(CamelModel):
    id: str = ""


def utcnow() -> datetime:
    return datetime.now(UTC)


Lat = Annotated[float, Field(ge=BG_LAT[0], le=BG_LAT[1])]
Lng = Annotated[float, Field(ge=BG_LNG[0], le=BG_LNG[1])]
ShortText = Annotated[str, Field(min_length=1, max_length=120)]
LongText = Annotated[str, Field(max_length=1000)]
Cents = Annotated[int, Field(ge=0, le=100_000)]


class Ok(CamelModel):
    ok: bool = True


class ErrorBody(CamelModel):
    code: str
    message: str


class ErrorResponse(CamelModel):
    error: ErrorBody

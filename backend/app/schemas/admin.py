from typing import Annotated

from pydantic import Field

from app.schemas.common import CamelModel
from app.schemas.social import Report, ReportStatus
from app.schemas.trip import PopularRoute


class AppConfig(CamelModel):
    fuel_price_per_liter: Annotated[float, Field(gt=0, le=10)] = 1.40
    default_consumption: Annotated[float, Field(ge=2, le=30)] = 7.0
    price_cap_multiplier: Annotated[float, Field(ge=1, le=5)] = 2.0
    default_radius_km: Annotated[int, Field(ge=1, le=30)] = 10


class AdminStats(CamelModel):
    users: int
    trips: int
    bookings: int
    open_reports: int
    top_routes: list[PopularRoute]


class ReportList(CamelModel):
    items: list[Report]


class ReportUpdate(CamelModel):
    status: ReportStatus


class Visibility(CamelModel):
    hidden: bool


class Disabled(CamelModel):
    disabled: bool

"""Ценообразуване. Всички цени са в евроцентове на човек."""

import math
from collections.abc import Mapping, Sequence

from app.core.errors import AppError

PRICE_STEP = 50  # 0,50 €


def round_price(cents: float) -> int:
    return math.floor(cents / PRICE_STEP + 0.5) * PRICE_STEP


def suggested_price_cents(
    distance_km: float, consumption: float, fuel_price_per_liter: float, seats: int
) -> int:
    """Горивото за маршрута, разделено между пътниците и шофьора."""
    fuel_cost_eur = distance_km * consumption / 100 * fuel_price_per_liter
    return max(PRICE_STEP, round_price(fuel_cost_eur / (seats + 1) * 100))


def price_cap_cents(suggested_cents: int, multiplier: float) -> int:
    return max(PRICE_STEP, math.ceil(suggested_cents * multiplier / PRICE_STEP) * PRICE_STEP)


def segment_key(start: int, end: int) -> str:
    return f"{start}-{end}"


def segment_price_table(stop_distances: Sequence[float], full_price_cents: int) -> dict[str, int]:
    """Пропорционална на разстоянието цена за всяка двойка спирки."""
    total = stop_distances[-1] - stop_distances[0]
    last = len(stop_distances) - 1
    table: dict[str, int] = {}
    for start in range(last):
        for end in range(start + 1, last + 1):
            if start == 0 and end == last:
                price = full_price_cents
            else:
                share = (stop_distances[end] - stop_distances[start]) / total if total else 0
                price = max(
                    min(PRICE_STEP, full_price_cents), round_price(full_price_cents * share)
                )
            table[segment_key(start, end)] = price
    return table


def segment_cap_table(
    stop_distances: Sequence[float], suggested_cents: int, multiplier: float
) -> dict[str, int]:
    return {
        key: price_cap_cents(value, multiplier)
        for key, value in segment_price_table(stop_distances, suggested_cents).items()
    }


def build_segment_prices(
    stop_distances: Sequence[float],
    full_price_cents: int,
    overrides: Mapping[str, int],
    suggested_cents: int,
    multiplier: float,
) -> dict[str, int]:
    """Цени по сегменти с редакциите на шофьора, проверени спрямо тавана."""
    prices = segment_price_table(stop_distances, full_price_cents)
    caps = segment_cap_table(stop_distances, suggested_cents, multiplier)
    full_key = segment_key(0, len(stop_distances) - 1)
    for key, value in overrides.items():
        if key not in prices:
            raise AppError("invalid_segment", "Непознат сегмент от маршрута.")
        if key != full_key:
            prices[key] = value
    for key, value in prices.items():
        if value > caps[key]:
            raise AppError(
                "price_above_cap",
                f"Цената не може да надвишава {caps[key] / 100:.2f} € за този участък. "
                "Таванът пази пътуването като споделяне на разходи, а не търговски превоз.",
            )
    return prices

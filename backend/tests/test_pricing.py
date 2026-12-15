import pytest

from app.core.errors import AppError
from app.services import pricing


def test_suggested_price_splits_fuel_between_occupants() -> None:
    # 400 км * 7 л/100 км * 1,40 € = 39,20 €; / (3 + 1) = 9,80 € -> 10,00 €
    assert pricing.suggested_price_cents(400, 7.0, 1.40, 3) == 1000


def test_rounding_to_half_euro_and_minimum() -> None:
    assert pricing.round_price(1224) == 1200
    assert pricing.round_price(1225) == 1250
    assert pricing.suggested_price_cents(2, 7.0, 1.4, 4) == 50


def test_price_cap() -> None:
    assert pricing.price_cap_cents(1000, 2.0) == 2000
    assert pricing.price_cap_cents(1050, 1.5) == 1600


def test_segment_prices_are_proportional() -> None:
    table = pricing.segment_price_table([0, 150, 400], 1600)
    assert table == {"0-1": 600, "0-2": 1600, "1-2": 1000}


def test_free_ride_stays_free() -> None:
    assert set(pricing.segment_price_table([0, 10, 20], 0).values()) == {0}


def test_driver_overrides_and_cap() -> None:
    prices = pricing.build_segment_prices([0, 150, 400], 1600, {"0-1": 800}, 1000, 2.0)
    assert prices["0-1"] == 800
    with pytest.raises(AppError) as error:
        pricing.build_segment_prices([0, 150, 400], 2050, {}, 1000, 2.0)
    assert error.value.code == "price_above_cap"
    with pytest.raises(AppError):
        pricing.build_segment_prices([0, 150, 400], 1000, {"0-1": 900}, 1000, 2.0)
    with pytest.raises(AppError):
        pricing.build_segment_prices([0, 150, 400], 1000, {"5-9": 100}, 1000, 2.0)

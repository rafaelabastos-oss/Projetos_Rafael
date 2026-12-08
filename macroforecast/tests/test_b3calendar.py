from datetime import date

from macroforecast_core.b3calendar import (
    b3_holidays,
    easter,
    is_trading_day,
    next_trading_days,
    trading_days_between,
)


def test_easter_known_dates() -> None:
    assert easter(2024) == date(2024, 3, 31)
    assert easter(2025) == date(2025, 4, 20)
    assert easter(2026) == date(2026, 4, 5)
    assert easter(2027) == date(2027, 3, 28)


def test_holidays_2026() -> None:
    h = b3_holidays(2026)
    for d in [
        date(2026, 2, 16),
        date(2026, 2, 17),
        date(2026, 4, 3),
        date(2026, 6, 4),
        date(2026, 11, 20),
        date(2026, 12, 24),
        date(2026, 12, 25),
        date(2026, 12, 31),
        date(2026, 1, 1),
        date(2026, 4, 21),
        date(2026, 5, 1),
        date(2026, 9, 7),
    ]:
        assert d in h, d
    # 15/11/2026 cai num domingo: não entra (só dias úteis)
    assert date(2026, 11, 15) not in h
    assert all(d.weekday() < 5 for d in h)


def test_is_trading_day() -> None:
    assert is_trading_day(date(2026, 12, 4))  # sexta comum
    assert not is_trading_day(date(2026, 12, 5))  # sábado
    assert not is_trading_day(date(2026, 12, 25))
    assert not is_trading_day(date(2026, 2, 17))  # Carnaval


def test_next_trading_days_skips_year_end() -> None:
    assert next_trading_days(date(2026, 12, 23), 3) == [
        date(2026, 12, 28),
        date(2026, 12, 29),
        date(2026, 12, 30),
    ]
    assert next_trading_days(date(2026, 12, 30), 1) == [date(2027, 1, 4)]


def test_trading_days_between() -> None:
    assert trading_days_between(date(2026, 12, 23), date(2026, 12, 31)) == 3
    assert trading_days_between(date(2026, 12, 4), date(2026, 12, 4)) == 0
    assert trading_days_between(date(2026, 12, 7), date(2026, 12, 4)) == 0
    assert trading_days_between(date(2026, 11, 30), date(2026, 12, 7)) == 5

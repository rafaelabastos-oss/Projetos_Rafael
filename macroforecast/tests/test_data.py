from datetime import date

import numpy as np
import pandas as pd
import pytest

from macroforecast_core.data import CsvProvider, PriceHistory, clean_series, validate_history
from macroforecast_core.errors import DataSourceError, InsufficientDataError, StaleDataError
from tests.conftest import END, history_from_returns, simulate_garch_returns


def test_clean_series_removes_bad_values() -> None:
    idx = pd.to_datetime(
        ["2026-01-05", "2026-01-02", "2026-01-06", "2026-01-06", "2026-01-07", "2026-01-08"]
    ).tz_localize("America/Sao_Paulo")
    s = pd.Series([10.0, 9.0, np.nan, 11.0, 0.0, -1.0], index=idx)
    out = clean_series(s)
    assert list(out.to_numpy()) == [9.0, 10.0, 11.0]
    assert out.index.tz is None
    assert out.index.is_monotonic_increasing


def test_clean_series_single_column_frame() -> None:
    df = pd.DataFrame({"x": [1.0, 2.0]}, index=pd.to_datetime(["2026-01-02", "2026-01-05"]))
    assert len(clean_series(df)) == 2  # type: ignore[arg-type]
    with pytest.raises(DataSourceError):
        clean_series(pd.concat([df, df.rename(columns={"x": "y"})], axis=1))  # type: ignore[arg-type]


def test_adj_missing_days_filled_with_close() -> None:
    idx = pd.to_datetime(["2026-01-02", "2026-01-05", "2026-01-06"])
    h = PriceHistory(
        "X.SA",
        pd.Series([10.0, 11.0, 12.0], index=idx),
        pd.Series([9.0, np.nan], index=idx[:2]),
        source="t",
    )
    assert list(h.adj_close.to_numpy()) == [9.0, 11.0, 12.0]


def test_dividend_yield_recovered() -> None:
    r = simulate_garch_returns(1000, seed=3)
    h = history_from_returns(r, dividend_daily=0.0003)
    assert h.dividend_yield_daily() == pytest.approx(0.0003, rel=1e-9)
    assert history_from_returns(r).dividend_yield_daily() == pytest.approx(0.0, abs=1e-12)


def test_log_returns_and_slices(garch_history: PriceHistory) -> None:
    r = garch_history.log_returns()
    assert len(r) == garch_history.n_obs - 1
    assert garch_history.last_date == END
    t = garch_history.tail(100)
    assert t.n_obs == 100 and t.last_date == END
    u = garch_history.until(99)
    assert u.n_obs == 100 and u.close.index[-1] == garch_history.close.index[99]


def test_validate_history(garch_history: PriceHistory) -> None:
    validate_history(garch_history, today=date(2026, 12, 8))
    with pytest.raises(InsufficientDataError):
        validate_history(garch_history.tail(300), today=END)
    with pytest.raises(StaleDataError):
        validate_history(garch_history, today=date(2027, 2, 1))


def test_csv_provider(tmp_path, garch_history: PriceHistory) -> None:  # type: ignore[no-untyped-def]
    df = pd.DataFrame(
        {
            "date": garch_history.close.index,
            "close": garch_history.close.to_numpy(),
            "adj_close": garch_history.adj_close.to_numpy(),
        }
    )
    df.to_csv(tmp_path / "TEST3.SA.csv", index=False)
    h = CsvProvider(tmp_path).history("TEST3.SA", date(2000, 1, 1), END)
    assert h.n_obs == garch_history.n_obs
    np.testing.assert_allclose(h.close.to_numpy(), garch_history.close.to_numpy())
    with pytest.raises(DataSourceError):
        CsvProvider(tmp_path).history("NADA3.SA", date(2000, 1, 1), END)

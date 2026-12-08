"""Dados sintéticos com parâmetros conhecidos. Nenhum teste acessa a rede."""

from __future__ import annotations

import math
from datetime import date

import numpy as np
import pandas as pd
import pytest

from macroforecast_core.b3calendar import next_trading_days
from macroforecast_core.data import PriceHistory

END = date(2026, 12, 4)  # sexta-feira, pregão


def trading_index(n: int, end: date = END) -> pd.DatetimeIndex:
    start_guess = date(end.year - math.ceil(n / 240) - 1, 1, 2)
    days = next_trading_days(start_guess, n * 2)
    days = [d for d in days if d <= end][-n:]
    assert len(days) == n
    return pd.DatetimeIndex(days)


def simulate_garch_returns(
    n: int,
    omega: float = 0.05,
    alpha: float = 0.08,
    beta: float = 0.90,
    mu: float = 0.03,
    nu: float = 6.0,
    seed: int = 7,
) -> np.ndarray:
    """Log-retornos em DECIMAL de um GARCH(1,1) t (parâmetros em escala de %)."""
    rng = np.random.default_rng(seed)
    scale = math.sqrt((nu - 2) / nu)
    s2 = omega / (1 - alpha - beta)
    out = np.empty(n)
    for t in range(n):
        eps = math.sqrt(s2) * rng.standard_t(nu) * scale
        out[t] = (mu + eps) / 100.0
        s2 = omega + alpha * eps * eps + beta * s2
    return out


def history_from_returns(
    r: np.ndarray, ticker: str = "TEST3.SA", s0: float = 20.0, dividend_daily: float = 0.0
) -> PriceHistory:
    idx = trading_index(len(r) + 1)
    adj = s0 * np.exp(np.concatenate([[0.0], np.cumsum(r)]))
    close = adj * np.exp(-dividend_daily * np.arange(len(adj)))
    return PriceHistory(
        ticker, pd.Series(close, index=idx), pd.Series(adj, index=idx), source="sintético"
    )


@pytest.fixture(scope="session")
def garch_returns() -> np.ndarray:
    return simulate_garch_returns(3000)


@pytest.fixture(scope="session")
def garch_history(garch_returns: np.ndarray) -> PriceHistory:
    return history_from_returns(garch_returns)


@pytest.fixture(scope="session")
def fitted_model(garch_history: PriceHistory):  # type: ignore[no-untyped-def]
    from macroforecast_core.volatility import fit_volatility

    return fit_volatility(garch_history.log_returns().to_numpy(), kinds=("garch",))

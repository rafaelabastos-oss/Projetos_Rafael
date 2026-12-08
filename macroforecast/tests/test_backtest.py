import numpy as np
import pytest
from scipy import stats

from macroforecast_core.backtest import (
    BacktestConfig,
    christoffersen_independence,
    crps_sample,
    kupiec_pof,
    pinball_loss,
    run_backtest,
    wilson_interval,
)
from macroforecast_core.data import PriceHistory
from macroforecast_core.errors import InsufficientDataError
from macroforecast_core.volatility import constant_volatility


def test_crps_matches_brute_force() -> None:
    rng = np.random.default_rng(0)
    x = rng.standard_t(5, 300)
    for y in (-2.0, 0.1, 3.0):
        brute = np.mean(np.abs(x - y)) - 0.5 * np.mean(np.abs(x[:, None] - x[None, :]))
        assert crps_sample(x, y) == pytest.approx(brute, rel=1e-10)


def test_crps_normal_closed_form() -> None:
    x = stats.norm.ppf((np.arange(20_000) + 0.5) / 20_000)
    y = 0.7
    exact = y * (2 * stats.norm.cdf(y) - 1) + 2 * stats.norm.pdf(y) - 1 / np.sqrt(np.pi)
    assert crps_sample(x, y) == pytest.approx(exact, abs=1e-3)


def test_pinball() -> None:
    assert pinball_loss(np.array([0.0]), (0.9,), 1.0) == pytest.approx(0.9)
    assert pinball_loss(np.array([0.0]), (0.9,), -1.0) == pytest.approx(0.1)


def test_kupiec_against_binomial_likelihood() -> None:
    n, x, p = 250, 20, 0.05
    lr, pv = kupiec_pof(x, n, p)
    ref = 2 * (stats.binom.logpmf(x, n, x / n) - stats.binom.logpmf(x, n, p))
    assert lr == pytest.approx(ref, rel=1e-9)
    assert pv == pytest.approx(stats.chi2.sf(ref, 1), rel=1e-9)
    assert kupiec_pof(0, 100, 0.05)[1] < 0.05
    assert kupiec_pof(5, 100, 0.05)[1] == pytest.approx(1.0)
    assert np.isnan(kupiec_pof(0, 0, 0.05)[0])


def test_christoffersen() -> None:
    rng = np.random.default_rng(1)
    independent = (rng.random(1000) < 0.05).astype(int)
    assert christoffersen_independence(independent)[1] > 0.01
    clustered = np.array([0] * 200 + [1] * 15 + [0] * 200)
    assert christoffersen_independence(clustered)[1] < 0.001


def test_wilson() -> None:
    lo, hi = wilson_interval(50, 100)
    assert lo == pytest.approx(0.4038, abs=1e-3) and hi == pytest.approx(0.5962, abs=1e-3)
    assert all(np.isnan(v) for v in wilson_interval(0, 0))


def test_backtest_well_specified_model_is_calibrated(garch_history: PriceHistory) -> None:
    cfg = BacktestConfig(
        horizon=21, n_paths=2000, kinds=("garch",), max_origins=100, drift_mode="zero"
    )
    r = run_backtest(garch_history, cfg)
    assert r.n_origens == 100 and not r.sobreposicao
    assert 0.80 <= r.cobertura_90 <= 0.98
    assert r.excecoes_var95 <= 0.12
    assert sum(r.pit_histograma) == 100
    assert r.modelo_escolhido == "garch"
    d = r.to_dict(include_origins=True)
    assert len(d["origens"]) == 100 and isinstance(d["origens"][0]["data"], str)


def test_backtest_constant_vol_and_errors(garch_history: PriceHistory) -> None:
    cfg = BacktestConfig(horizon=21, n_paths=1000, max_origins=20, innovations="normal")
    r = run_backtest(
        garch_history,
        cfg,
        metodo="gbm",
        model_fn=lambda x: constant_volatility(x),
        risk_free_fn=lambda d: 0.10,
        extra_drift_fn=lambda d, h: 0.0,
    )
    assert r.n_origens == 20 and r.crps_medio > 0
    with pytest.raises(InsufficientDataError):
        run_backtest(garch_history.tail(400), cfg)

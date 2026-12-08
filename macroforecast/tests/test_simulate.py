import math
import tracemalloc
from dataclasses import replace

import numpy as np
import pytest
from arch.univariate.distribution import SkewStudent

from macroforecast_core.data import PriceHistory
from macroforecast_core.errors import InvalidParameterError
from macroforecast_core.simulate import (
    DriftInfo,
    PathAccumulator,
    SimulationConfig,
    estimate_drift,
    make_sampler,
    record_days_for,
    simulate,
    simulate_log_paths,
    skewt_draws,
    variance_cap,
)
from macroforecast_core.volatility import VolatilityModel, constant_volatility


def test_skewt_matches_arch_quantiles() -> None:
    rng = np.random.default_rng(5)
    eta, lam = 5.0, -0.25
    z = skewt_draws(rng, 400_000, eta, lam)
    qs = np.array([0.01, 0.05, 0.25, 0.5, 0.75, 0.95, 0.99])
    expected = SkewStudent().ppf(qs, np.array([eta, lam]))
    np.testing.assert_allclose(np.quantile(z, qs), expected, atol=0.02)
    assert z.mean() == pytest.approx(0.0, abs=0.01)
    assert z.var() == pytest.approx(1.0, abs=0.03)


@pytest.mark.parametrize("innov", ["t", "skewt", "fhs", "normal"])
def test_innovations_have_unit_variance(innov: str, fitted_model: VolatilityModel) -> None:
    sampler, info = make_sampler(fitted_model, innov, np.random.default_rng(2))  # type: ignore[arg-type]
    z = sampler(300_000)
    assert z.mean() == pytest.approx(0.0, abs=0.01)
    assert z.var() == pytest.approx(1.0, abs=0.04)
    assert "inovacoes" in info


def _flat(model: VolatilityModel, var: float) -> VolatilityModel:
    return replace(
        model,
        kind="garch",
        omega=var,
        alpha=0.0,
        gamma=0.0,
        beta=0.0,
        last_variance=var,
        max_variance=var,
    )


def test_historical_drift_is_unbiased(
    garch_history: PriceHistory, fitted_model: VolatilityModel
) -> None:
    """E[ln S_H/S_0] = H·drift: o modelo novo não subtrai 0,5σ² de novo (erro do original)."""
    m = _flat(fitted_model, 4.0)
    d = estimate_drift(garch_history, m, "historico", None)
    sampler, _ = make_sampler(m, "normal", np.random.default_rng(3))
    logs = simulate_log_paths(m, d, 63, 40_000, sampler)
    se = 0.02 * math.sqrt(63) / math.sqrt(40_000)
    assert logs.mean() == pytest.approx(63 * d.base_daily, abs=4 * se)


def test_risk_neutral_mean_price(
    garch_history: PriceHistory, fitted_model: VolatilityModel
) -> None:
    """No modo neutro a risco, E[S_H/S_0] = exp(H·(r − q)), por trajetória e por variância."""
    m = fitted_model
    d = estimate_drift(garch_history, m, "neutro_a_risco", 0.10)
    sampler, _ = make_sampler(m, "t", np.random.default_rng(4))
    logs = simulate_log_paths(m, d, 63, 60_000, sampler)
    target = math.exp(63 * d.base_daily)
    f = np.exp(logs)
    assert f.mean() == pytest.approx(target, abs=4 * f.std() / math.sqrt(len(f)))
    with pytest.raises(InvalidParameterError):
        estimate_drift(garch_history, m, "neutro_a_risco", None)


def test_drift_modes_and_shrinkage(
    garch_history: PriceHistory, fitted_model: VolatilityModel
) -> None:
    z = estimate_drift(garch_history, fitted_model, "zero", 0.1)
    assert z.base_daily == 0.0 and z.variance_correction == 0.0
    h = estimate_drift(garch_history, fitted_model, "historico", 0.1, scenario_z=2.0)
    assert 0 < h.shrink_weight < 1
    assert h.scenario_delta_daily == pytest.approx(2 * h.posterior_sd_daily)
    ann = h.annualized()
    assert ann["modo"] == "historico" and ann["taxa_livre_risco_anual"] == pytest.approx(0.1)
    with pytest.raises(InvalidParameterError):
        estimate_drift(garch_history, fitted_model, "foo", None)  # type: ignore[arg-type]


def test_garch_terminal_variance_matches_theory(fitted_model: VolatilityModel) -> None:
    """Var(ln S_H) = Σ E[σ²ₜ]: confirma a recursão por trajetória (o original usava uma só)."""
    m = replace(fitted_model, max_variance=1e6)
    zero = DriftInfo("zero", 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, None, 0.0)
    sampler, _ = make_sampler(m, "normal", np.random.default_rng(6))
    h = 21
    logs = simulate_log_paths(m, zero, h, 80_000, sampler)
    vbar, p, v1 = m.unconditional_variance, m.persistence, m.next_variance()
    expected = sum(vbar + p ** (k - 1) * (v1 - vbar) for k in range(1, h + 1)) * 1e-4
    assert logs.var() == pytest.approx(expected, rel=0.05)


def test_reproducible_and_seeded(
    garch_history: PriceHistory, fitted_model: VolatilityModel
) -> None:
    cfg = SimulationConfig(horizon=21, n_paths=2000, seed=42)
    a = simulate(garch_history, fitted_model, cfg)
    b = simulate(garch_history, fitted_model, cfg)
    np.testing.assert_array_equal(a.final_prices, b.final_prices)
    c = simulate(garch_history, fitted_model, replace(cfg, seed=43))
    assert not np.array_equal(a.final_prices, c.final_prices)
    auto = simulate(garch_history, fitted_model, replace(cfg, seed=None))
    assert isinstance(auto.seed, int)


def test_scenarios_ordered_and_common_numbers(
    garch_history: PriceHistory, fitted_model: VolatilityModel
) -> None:
    r = simulate(garch_history, fitted_model, SimulationConfig(horizon=63, n_paths=2000, seed=1))
    base, oti, pes = (r.scenario_median[k] for k in ("base", "otimista", "pessimista"))
    assert np.all(oti > base) and np.all(base > pes)
    shift = r.drift.scenario_delta_daily * r.days
    np.testing.assert_allclose(oti, base * np.exp(shift))
    np.testing.assert_allclose(pes, base * np.exp(-shift))
    np.testing.assert_allclose(r.band(0.5), base)
    assert np.all(np.diff(r.bands, axis=0) >= 0)  # quantis em ordem
    assert r.sample_paths.shape == (50, 63)
    assert r.dates[0] > r.start_date and len(r.dates) == 63


def test_memory_is_bounded(garch_history: PriceHistory, fitted_model: VolatilityModel) -> None:
    """20 mil trajetórias × 252 dias: a matriz completa teria 40 MB; aqui fica bem abaixo."""
    tracemalloc.start()
    simulate(garch_history, fitted_model, SimulationConfig(horizon=252, n_paths=20_000, seed=1))
    _, peak = tracemalloc.get_traced_memory()
    tracemalloc.stop()
    assert peak < 15 * 1024 * 1024


def test_variance_cap(fitted_model: VolatilityModel) -> None:
    assert variance_cap(fitted_model) == pytest.approx(
        max(min(2500.0, 2 * fitted_model.max_variance), fitted_model.next_variance())
    )
    no_max = replace(fitted_model, max_variance=0.0)
    assert variance_cap(no_max) == 2500.0


def test_egarch_and_ewma_paths(fitted_model: VolatilityModel, garch_history: PriceHistory) -> None:
    from macroforecast_core.volatility import fit_ewma

    for m in (
        fit_ewma(garch_history.log_returns().to_numpy()),
        replace(
            fitted_model,
            kind="egarch",
            omega=0.02,
            alpha=0.15,
            gamma=-0.05,
            beta=0.97,
            last_resid=-1.0,
        ),
    ):
        d = estimate_drift(garch_history, m, "zero", None)
        sampler, _ = make_sampler(m, "t", np.random.default_rng(1))
        acc = PathAccumulator(np.array([1, 5, 10]), (0.05, 0.5, 0.95), 3)
        logs = simulate_log_paths(m, d, 10, 3000, sampler, acc)
        assert np.all(np.isfinite(logs))
        assert acc.bands.shape == (3, 3) and np.all(acc.bands[0] < acc.bands[2])


def test_record_days_and_validation() -> None:
    d = record_days_for(504, 260)
    assert d[0] == 1 and d[-1] == 504 and len(d) <= 260
    assert list(record_days_for(5, 260)) == [1, 2, 3, 4, 5]
    for bad in (
        SimulationConfig(horizon=0),
        SimulationConfig(horizon=600),
        SimulationConfig(horizon=10, n_paths=10),
        SimulationConfig(horizon=10, n_paths=1000, n_sample_paths=500),
    ):
        with pytest.raises(InvalidParameterError):
            bad.validate()


def test_constant_vol_simulation(garch_history: PriceHistory) -> None:
    m = constant_volatility(garch_history.log_returns().to_numpy())
    r = simulate(
        garch_history, m, SimulationConfig(horizon=21, n_paths=1000, seed=1, innovations="normal")
    )
    assert r.final_prices.shape == (1000,)

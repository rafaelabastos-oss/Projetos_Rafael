import math

import numpy as np
import pytest
from arch import arch_model

from macroforecast_core import volatility as vol
from macroforecast_core.errors import InsufficientDataError
from macroforecast_core.volatility import (
    VolatilityModel,
    constant_volatility,
    filter_variance,
    fit_ewma,
    fit_volatility,
    standardized_t_nu_mle,
)
from tests.conftest import simulate_garch_returns


def test_garch_parameter_recovery(fitted_model: VolatilityModel) -> None:
    m = fitted_model
    assert m.kind == "garch" and m.dist == "t"
    assert m.alpha == pytest.approx(0.08, abs=0.035)
    assert m.beta == pytest.approx(0.90, abs=0.045)
    assert m.persistence == pytest.approx(0.98, abs=0.02)
    assert m.nu is not None and 4.0 < m.nu < 10.0
    assert m.mu == pytest.approx(0.03, abs=0.04)


@pytest.mark.parametrize("kind", ["garch", "gjr", "egarch"])
def test_recursion_matches_arch(kind: str, garch_returns: np.ndarray) -> None:
    """A recursão usada na simulação reproduz a variância condicional do `arch`."""
    y = garch_returns * 100
    spec = vol._ARCH_SPEC[kind]
    res = arch_model(
        y, mean="constant", vol=spec["vol"], p=1, o=spec["o"], q=1, dist="t", rescale=False
    ).fit(disp="off", options={"maxiter": 1000})
    model = vol._fit_arch(y, kind, "t")
    assert model is not None
    cv2 = np.asarray(res.conditional_volatility) ** 2
    s2 = filter_variance(model, garch_returns, initial_variance=float(cv2[0]))
    np.testing.assert_allclose(s2, cv2, rtol=1e-6)
    f = float(res.forecast(horizon=1, reindex=False).variance.iloc[-1, 0])
    assert model.next_variance() == pytest.approx(f, rel=1e-6)


def test_ewma_recursion_and_next_variance(garch_returns: np.ndarray) -> None:
    m = fit_ewma(garch_returns)
    assert m.kind == "ewma" and m.ewma_lambda == pytest.approx(0.94)
    y = garch_returns * 100
    eps = y - y.mean()
    s2 = filter_variance(m, garch_returns, initial_variance=float(np.var(eps[:30])))
    assert m.last_variance == pytest.approx(s2[-1], rel=1e-9)
    assert m.next_variance() == pytest.approx(0.94 * s2[-1] + 0.06 * eps[-1] ** 2, rel=1e-9)
    assert m.max_variance >= m.last_variance


def test_nu_mle_recovers_t() -> None:
    rng = np.random.default_rng(1)
    z = rng.standard_t(6.0, 40_000) * math.sqrt(4 / 6)
    assert standardized_t_nu_mle(z) == pytest.approx(6.0, abs=0.8)


def test_fit_selects_by_bic_and_reports(garch_returns: np.ndarray) -> None:
    m = fit_volatility(garch_returns)
    assert set(m.candidates) <= {"garch", "gjr", "egarch"}
    assert m.bic == pytest.approx(min(m.candidates.values()))
    s = m.summary()
    for key in (
        "modelo",
        "distribuicao",
        "parametros",
        "persistencia",
        "vol_atual_anual",
        "diagnosticos",
        "avisos",
    ):
        assert key in s
    assert 0 < s["vol_atual_anual"] < 1.5
    assert {"ljung_box_p_z", "ljung_box_p_z2", "arch_lm_p"} <= set(m.diagnostics)


def test_fallback_to_ewma(monkeypatch: pytest.MonkeyPatch, garch_returns: np.ndarray) -> None:
    monkeypatch.setattr(vol, "_fit_arch", lambda *a, **k: None)
    m = fit_volatility(garch_returns)
    assert m.kind == "ewma" and m.warnings


def test_fit_errors_are_caught(monkeypatch: pytest.MonkeyPatch, garch_returns: np.ndarray) -> None:
    def boom(*a: object, **k: object) -> None:
        raise np.linalg.LinAlgError("singular")

    monkeypatch.setattr(vol, "_fit_arch", boom)
    assert fit_volatility(garch_returns).kind == "ewma"


def test_insufficient_data() -> None:
    with pytest.raises(InsufficientDataError):
        fit_volatility(simulate_garch_returns(100))


def test_constant_volatility(garch_returns: np.ndarray) -> None:
    m = constant_volatility(garch_returns)
    assert m.persistence == 0.0
    assert m.next_variance() == pytest.approx(np.var(garch_returns * 100))
    assert m.unconditional_variance == pytest.approx(m.next_variance())


def test_rejects_nonstationary(monkeypatch: pytest.MonkeyPatch) -> None:
    """Persistência ≥ 0,999 é descartada (vira EWMA)."""
    y = simulate_garch_returns(1500, omega=0.001, alpha=0.05, beta=0.9495, seed=11)
    m = fit_volatility(y, kinds=("garch",))
    assert m.kind == "ewma" or m.persistence < 0.999

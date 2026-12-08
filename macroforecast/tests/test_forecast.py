import json
from dataclasses import replace
from datetime import date

import pytest

from macroforecast_core.data import PriceHistory
from macroforecast_core.errors import InvalidParameterError, StaleDataError
from macroforecast_core.forecast import (
    HORIZON_PRESETS,
    ForecastRequest,
    horizon_label,
    run_forecast,
)
from macroforecast_core.volatility import VolatilityModel
from tests.test_macro import FakeBCB

TODAY = date(2026, 12, 7)


@pytest.fixture(scope="module")
def macro():  # type: ignore[no-untyped-def]
    from macroforecast_core.macro import load_macro

    return load_macro(date(2025, 1, 1), date(2026, 12, 4), session=FakeBCB())  # type: ignore[arg-type]


def _petr(h: PriceHistory) -> PriceHistory:
    return replace(h, ticker="PETR4.SA")


def test_forecast_contract(
    garch_history: PriceHistory, fitted_model: VolatilityModel, macro
) -> None:  # type: ignore[no-untyped-def]
    req = ForecastRequest("PETR4.SA", horizon=63, n_paths=2000, seed=9, n_sample_paths=10)
    out = run_forecast(_petr(garch_history), req, macro=macro, model=fitted_model, today=TODAY)
    json.dumps(out)  # tudo serializável
    assert out["ativo"]["codigo"] == "PETR4" and out["ativo"]["categoria"] == "acao"
    assert out["parametros"]["semente"] == 9 and out["parametros"]["horizonte_pregoes"] == 63
    proj = out["projecao"]
    assert len(proj["datas"]) == 63 == len(proj["bandas"]["p50"]) == len(proj["media"])
    assert set(proj["bandas"]) == {"p05", "p10", "p25", "p50", "p75", "p90", "p95"}
    assert all(a <= b for a, b in zip(proj["bandas"]["p05"], proj["bandas"]["p95"], strict=True))
    assert set(out["cenarios"]) == {"base", "otimista", "pessimista"}
    assert (
        out["cenarios"]["pessimista"]["preco_final"]
        < out["cenarios"]["base"]["preco_final"]
        < out["cenarios"]["otimista"]["preco_final"]
    )
    assert len(out["trajetorias_amostra"]) == 10
    assert len(out["historico"]["precos"]) == 260
    assert out["macro"]["selic_meta_pct"] == 15.0
    assert out["drift"]["taxa_livre_risco_anual"] == pytest.approx(0.15)
    assert "recomendação" in out["aviso_legal"]
    assert out["risco"]["nivel"]
    assert out["leitura"]


def test_forecast_reproducible(garch_history: PriceHistory, fitted_model: VolatilityModel) -> None:
    req = ForecastRequest("PETR4.SA", horizon=21, n_paths=1000, seed=3)
    a = run_forecast(_petr(garch_history), req, model=fitted_model, today=TODAY)
    b = run_forecast(_petr(garch_history), req, model=fitted_model, today=TODAY)
    assert a["projecao"] == b["projecao"] and a["metricas"] == b["metricas"]


def test_forecast_fits_model_and_warns(garch_history: PriceHistory, macro) -> None:  # type: ignore[no-untyped-def]
    req = ForecastRequest(
        "TEST3.SA", horizon=300, n_paths=1000, seed=1, innovations="skewt", macro_experimental=True
    )
    out = run_forecast(garch_history, req, macro=macro, today=TODAY)
    assert out["ativo"]["nome"] is None
    assert out["modelo"]["distribuicao"] == "t assimétrica (Hansen)"
    assert any("12 meses" in a for a in out["avisos"])
    assert any("experimental" in a for a in out["avisos"])
    assert out["parametros"]["ajuste_macro_experimental"] is True


def test_forecast_without_macro(garch_history: PriceHistory, fitted_model: VolatilityModel) -> None:
    req = ForecastRequest("TEST3.SA", horizon=21, n_paths=1000, seed=1, macro_experimental=True)
    out = run_forecast(garch_history, req, model=fitted_model, today=TODAY)
    assert out["macro"] is None and any(
        "indisponív" in a or "não estão" in a for a in out["avisos"]
    )
    with pytest.raises(InvalidParameterError):
        run_forecast(
            garch_history,
            replace(req, drift_mode="neutro_a_risco"),
            model=fitted_model,
            today=TODAY,
        )


def test_forecast_validation(garch_history: PriceHistory, fitted_model: VolatilityModel) -> None:
    for bad in (
        ForecastRequest("X", horizon=0),
        ForecastRequest("X", n_paths=5),
        ForecastRequest("X", innovations="cauchy"),  # type: ignore[arg-type]
        ForecastRequest("X", drift_mode="otimista"),
    ):  # type: ignore[arg-type]
        with pytest.raises(InvalidParameterError):
            bad.validate()
    with pytest.raises(StaleDataError):
        run_forecast(
            garch_history,
            ForecastRequest("TEST3.SA", n_paths=1000),
            model=fitted_model,
            today=date(2027, 3, 1),
        )


def test_horizon_labels() -> None:
    assert horizon_label(5) == "5 pregões"
    assert horizon_label(21) == "21 pregões (cerca de 1 mês)"
    assert horizon_label(252) == "252 pregões (cerca de 12 meses)"
    assert HORIZON_PRESETS["6m"] == 126

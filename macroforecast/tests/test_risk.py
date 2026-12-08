import math
import re

import numpy as np
import pytest
from scipy import stats

from macroforecast_core.risk import (
    histogram,
    horizon_metrics,
    model_reading,
    to_jsonable,
    volatility_level,
)


def test_metrics_match_lognormal() -> None:
    rng = np.random.default_rng(0)
    mu, sd = 0.01, 0.10
    final = 50.0 * np.exp(rng.normal(mu, sd, 400_000))
    m = horizon_metrics(final, 50.0)
    var95 = -(math.exp(mu + sd * stats.norm.ppf(0.05)) - 1) * 100
    assert m["var_95_pct"] == pytest.approx(var95, abs=0.15)
    assert m["retorno_mediano_pct"] == pytest.approx((math.exp(mu) - 1) * 100, abs=0.1)
    assert m["retorno_medio_pct"] == pytest.approx((math.exp(mu + sd**2 / 2) - 1) * 100, abs=0.1)
    assert m["es_95_pct"] > m["var_95_pct"] and m["es_99_pct"] > m["var_99_pct"]
    assert m["prob_alta_pct"] == pytest.approx(stats.norm.sf(-mu / sd) * 100, abs=0.3)
    # log-normal: cauda de alta mais longa → assimetria de Bowley positiva e pequena
    assert 0 < m["assimetria"] < 0.2


def test_bowley_symmetric_and_degenerate() -> None:
    final = 10 * (1 + np.linspace(-0.2, 0.2, 10_001))
    assert horizon_metrics(final, 10.0)["assimetria"] == pytest.approx(0.0, abs=1e-9)
    assert horizon_metrics(np.full(100, 10.0), 10.0)["assimetria"] == 0.0


@pytest.mark.parametrize(
    ("v", "label"),
    [
        (0.10, "Muito baixa"),
        (0.20, "Baixa"),
        (0.30, "Moderada"),
        (0.50, "Alta"),
        (0.90, "Muito alta"),
    ],
)
def test_volatility_level(v: float, label: str) -> None:
    assert volatility_level(v)["nivel"] == label


def test_histogram() -> None:
    rng = np.random.default_rng(1)
    h = histogram(30 * np.exp(rng.normal(0, 0.1, 10_000)), 30.0, bins=40)
    assert len(h["limites"]) == 41 and len(h["frequencia"]) == 40
    assert sum(h["frequencia"]) == pytest.approx(1.0, abs=1e-3)


def test_reading_has_no_recommendation() -> None:
    m = horizon_metrics(20 * np.exp(np.random.default_rng(2).normal(0.02, 0.3, 5000)), 20.0)
    text = " ".join(model_reading(m, "63 pregões")).lower()
    for word in ("compr", "vend", "recomend", "oportunidade", "invista"):
        assert word not in text
    assert "mediana" in text
    assert not re.search(r"\d\.\d", text)  # vírgula decimal (pt-BR)


def test_to_jsonable() -> None:
    out = to_jsonable(
        {"a": np.array([1.0, np.nan]), "b": (np.int64(3), float("inf")), 1: np.float32(2.5)}
    )
    assert out == {"a": [1.0, None], "b": [3, None], "1": 2.5}

"""Métricas de risco no horizonte e textos descritivos ("Leitura do modelo").

Convenção: VaR e ES são PERDAS, em porcentagem positiva. "VaR 95% = 18%" quer dizer que em
5% das simulações a perda no horizonte passou de 18%.

Não há recomendação de compra ou venda: os textos só descrevem a distribuição simulada.
"""

from __future__ import annotations

import math
from typing import Any

import numpy as np
from numpy.typing import NDArray

RISK_BANDS: tuple[tuple[float, str, str], ...] = (
    (0.15, "Muito baixa", "Oscilação anual estimada abaixo de 15%."),
    (0.25, "Baixa", "Oscilação anual estimada entre 15% e 25%."),
    (0.40, "Moderada", "Oscilação anual estimada entre 25% e 40%."),
    (0.60, "Alta", "Oscilação anual estimada entre 40% e 60%."),
    (math.inf, "Muito alta", "Oscilação anual estimada acima de 60%."),
)


def horizon_metrics(final_prices: NDArray[np.float64], start_price: float) -> dict[str, float]:
    """Métricas da distribuição do retorno simples no horizonte (em %)."""
    ret = np.asarray(final_prices, dtype=float) / start_price - 1.0
    q01, q05, q50, q95 = np.quantile(ret, [0.01, 0.05, 0.50, 0.95])
    return {
        "retorno_mediano_pct": float(np.median(ret) * 100),
        "retorno_medio_pct": float(ret.mean() * 100),
        "var_95_pct": float(-q05 * 100),
        "es_95_pct": float(-ret[ret <= q05].mean() * 100),
        "var_99_pct": float(-q01 * 100),
        "es_99_pct": float(-ret[ret <= q01].mean() * 100),
        "prob_alta_pct": float((ret > 0).mean() * 100),
        "prob_alta_10_pct": float((ret > 0.10).mean() * 100),
        "prob_queda_10_pct": float((ret < -0.10).mean() * 100),
        "assimetria": _bowley(q05, q50, q95),
    }


def _bowley(q05: float, q50: float, q95: float) -> float:
    """Assimetria por quantis (Bowley, 5%-95%), entre −1 e 1. Robusta a trajetórias extremas.

    Positiva quando a cauda de alta é mais longa que a de queda.
    """
    width = q95 - q05
    return 0.0 if width <= 0 else float((q95 + q05 - 2 * q50) / width)


def volatility_level(vol_annual: float) -> dict[str, str | float]:
    """Faixa descritiva da volatilidade anual (decimal)."""
    for limit, label, text in RISK_BANDS:
        if vol_annual < limit:
            return {"nivel": label, "descricao": text, "vol_anual": round(vol_annual, 4)}
    raise AssertionError("inalcançável")


def histogram(
    final_prices: NDArray[np.float64], start_price: float, bins: int = 50
) -> dict[str, list[float]]:
    """Histograma do retorno no horizonte (em %), cortando 0,5% de cada cauda para leitura."""
    ret = (np.asarray(final_prices) / start_price - 1.0) * 100
    lo, hi = np.quantile(ret, [0.005, 0.995])
    counts, edges = np.histogram(np.clip(ret, lo, hi), bins=bins, range=(lo, hi))
    dens = counts / counts.sum()
    return {
        "limites": [round(float(e), 3) for e in edges],
        "frequencia": [round(float(d), 5) for d in dens],
    }


def br(x: float, fmt: str = ".1f") -> str:
    """Número no formato brasileiro (vírgula decimal)."""
    return format(x, fmt).replace(".", ",")


def model_reading(metrics: dict[str, float], horizon_label: str) -> list[str]:
    """Frases descritivas sobre a distribuição simulada. Sem verbos de compra ou venda."""
    m = metrics
    out = [
        f"Em {horizon_label}, metade das simulações termina com variação acima de "
        f"{br(m['retorno_mediano_pct'], '+.1f')}% e metade abaixo.",
        f"Probabilidade simulada de alta acima de 10%: {br(m['prob_alta_10_pct'], '.0f')}%. "
        f"De queda acima de 10%: {br(m['prob_queda_10_pct'], '.0f')}%.",
        f"Em 5% das simulações a perda passou de {br(m['var_95_pct'])}% "
        f"(média dessas piores: {br(m['es_95_pct'])}%).",
    ]
    if m["retorno_medio_pct"] > m["retorno_mediano_pct"] + 1:
        out.append(
            "A média fica acima da mediana: poucas trajetórias de alta forte puxam a "
            "média para cima. A mediana representa melhor o caso típico."
        )
    out.append(
        "Isto é uma simulação estatística: não indica se o preço vai subir ou cair. Em "
        "backtest, o modelo não acerta a direção do preço melhor que o acaso."
    )
    return out


def to_jsonable(x: Any) -> Any:
    """Converte arrays e escalares numpy em tipos nativos (para JSON)."""
    if isinstance(x, dict):
        return {str(k): to_jsonable(v) for k, v in x.items()}
    if isinstance(x, list | tuple):
        return [to_jsonable(v) for v in x]
    if isinstance(x, np.ndarray):
        return [to_jsonable(v) for v in x.tolist()]
    if isinstance(x, np.generic):
        return x.item()
    if isinstance(x, float) and not math.isfinite(x):
        return None
    return x

"""Orquestração: histórico → modelo de volatilidade → simulação → métricas → resposta JSON.

`run_forecast` não acessa a rede: recebe o histórico (e, opcionalmente, os dados macro) já
carregados. Quem busca os dados é a API (ou o script de validação), com cache.
"""

from __future__ import annotations

import time
from dataclasses import dataclass
from datetime import UTC, date, datetime
from typing import Any

import numpy as np

from .catalog import find
from .config import (
    DISCLAIMER,
    LONG_HORIZON_WARNING,
    MAX_HORIZON,
    MAX_PATHS,
    MIN_PATHS,
    TRADING_DAYS_PER_MONTH,
)
from .data import PriceHistory, validate_history
from .errors import InvalidParameterError
from .macro import MacroData
from .risk import histogram, horizon_metrics, model_reading, to_jsonable, volatility_level
from .simulate import DriftMode, Innovations, SimulationConfig, simulate
from .volatility import DistKind, VolatilityModel, fit_volatility

#: Inovação padrão. Escolhida pela validação com dados reais (docs/validacao_modelo.md).
DEFAULT_INNOVATIONS: Innovations = "t"

#: Atalhos de horizonte usados no app (em pregões).
HORIZON_PRESETS: dict[str, int] = {"1m": 21, "3m": 63, "6m": 126, "12m": 252, "24m": 504}

#: Anos de histórico pedidos ao provedor de preços.
HISTORY_YEARS = 10

_PCT_KEYS = {
    0.05: "p05",
    0.10: "p10",
    0.25: "p25",
    0.50: "p50",
    0.75: "p75",
    0.90: "p90",
    0.95: "p95",
}


def horizon_label(days: int) -> str:
    months = days / TRADING_DAYS_PER_MONTH
    if days < TRADING_DAYS_PER_MONTH:
        return f"{days} pregões"
    m = round(months)
    return f"{days} pregões (cerca de {m} {'mês' if m == 1 else 'meses'})"


@dataclass(frozen=True)
class ForecastRequest:
    ticker: str
    horizon: int = 21
    n_paths: int = 20_000
    innovations: Innovations = DEFAULT_INNOVATIONS
    drift_mode: DriftMode = "historico"
    seed: int | None = None
    macro_experimental: bool = False
    n_sample_paths: int = 30
    history_points: int = 260

    def validate(self) -> None:
        if not 1 <= self.horizon <= MAX_HORIZON:
            raise InvalidParameterError(f"Horizonte deve ficar entre 1 e {MAX_HORIZON} pregões.")
        if not MIN_PATHS <= self.n_paths <= MAX_PATHS:
            raise InvalidParameterError(
                f"Número de simulações deve ficar entre {MIN_PATHS} e {MAX_PATHS}."
            )
        if self.innovations not in ("t", "skewt", "fhs", "normal"):
            raise InvalidParameterError(f"Inovação desconhecida: {self.innovations}")
        if self.drift_mode not in ("historico", "neutro_a_risco", "zero"):
            raise InvalidParameterError(f"Modo de drift desconhecido: {self.drift_mode}")


def fit_for(history: PriceHistory, innovations: Innovations) -> VolatilityModel:
    """Ajusta o modelo com a distribuição coerente com a inovação pedida."""
    dist: DistKind = (
        "skewt" if innovations == "skewt" else ("normal" if innovations == "normal" else "t")
    )
    return fit_volatility(history.log_returns(adjusted=True).to_numpy(), dist=dist)


def _round_list(a: np.ndarray, nd: int = 2) -> list[float]:
    return [round(float(v), nd) for v in a]


def run_forecast(
    history: PriceHistory,
    req: ForecastRequest,
    *,
    macro: MacroData | None = None,
    model: VolatilityModel | None = None,
    today: date | None = None,
) -> dict[str, Any]:
    """Executa a previsão completa e devolve um dicionário pronto para JSON."""
    t0 = time.perf_counter()
    req.validate()
    validate_history(history, today=today)
    avisos: list[str] = []

    if model is None:
        model = fit_for(history, req.innovations)
    avisos.extend(model.warnings)

    rf = None if macro is None else macro.selic_at(history.last_date)
    if req.drift_mode == "neutro_a_risco" and rf is None:
        raise InvalidParameterError(
            "O modo neutro a risco precisa da Selic, que não está disponível agora."
        )
    experimental = 0.0
    if req.macro_experimental:
        if macro is None:
            avisos.append(
                "Ajuste macro experimental pedido, mas os dados do Banco Central não "
                "estão disponíveis; simulação feita sem ele."
            )
        else:
            experimental = macro.experimental_shift(history.last_date)
            avisos.append(
                "Ajuste macro experimental ativo: é uma regra heurística sem ganho "
                "comprovado no backtest. Use só para comparação."
            )

    cfg = SimulationConfig(
        horizon=req.horizon,
        n_paths=req.n_paths,
        innovations=req.innovations,
        drift_mode=req.drift_mode,
        seed=req.seed,
        n_sample_paths=req.n_sample_paths,
        risk_free_annual=rf,
        experimental_drift_daily=experimental,
    )
    sim = simulate(history, model, cfg)
    if req.horizon > LONG_HORIZON_WARNING:
        avisos.append(
            "Horizonte acima de 12 meses: a incerteza sobre a tendência domina o "
            "resultado e as faixas ficam muito largas."
        )
    if model.n_obs < 750:
        avisos.append("Histórico curto (menos de 3 anos): os parâmetros são menos precisos.")

    metrics = horizon_metrics(sim.final_prices, sim.start_price)
    label = horizon_label(req.horizon)
    summary = model.summary()
    ativo = find(history.ticker)

    hist_close = history.close.iloc[-req.history_points :]
    bands = {
        _PCT_KEYS.get(q, f"q{q:.2f}"): _round_list(sim.bands[i])
        for i, q in enumerate(sim.quantiles)
    }
    cenarios = {}
    for nome, serie in sim.scenario_median.items():
        final = float(serie[-1])
        cenarios[nome] = {
            "preco_final": round(final, 2),
            "retorno_pct": round((final / sim.start_price - 1) * 100, 2),
            "serie": _round_list(serie),
        }

    out = {
        "ativo": {
            "ticker": history.ticker,
            "codigo": history.ticker.removesuffix(".SA"),
            "nome": None if ativo is None else ativo.nome,
            "categoria": None if ativo is None else ativo.categoria,
        },
        "gerado_em": datetime.now(UTC).isoformat(timespec="seconds"),
        "dados": {
            "fonte": history.source,
            "obtido_em": history.retrieved_at.isoformat(timespec="seconds"),
            "inicio": history.close.index[0].date().isoformat(),
            "ultimo_pregao": history.last_date.isoformat(),
            "preco_atual": round(sim.start_price, 2),
            "n_pregoes": history.n_obs,
        },
        "parametros": {
            "horizonte_pregoes": req.horizon,
            "horizonte_rotulo": label,
            "simulacoes": req.n_paths,
            "inovacoes": req.innovations,
            "modo_drift": req.drift_mode,
            "semente": sim.seed,
            "ajuste_macro_experimental": req.macro_experimental and macro is not None,
        },
        "modelo": summary,
        "inovacoes": sim.innovations,
        "drift": sim.drift.annualized(),
        "historico": {
            "datas": [d.date().isoformat() for d in hist_close.index],
            "precos": _round_list(hist_close.to_numpy()),
        },
        "projecao": {
            "datas": [d.isoformat() for d in sim.dates],
            "dias": [int(d) for d in sim.days],
            "bandas": bands,
            "media": _round_list(sim.mean),
        },
        "cenarios": cenarios,
        "trajetorias_amostra": [_round_list(p) for p in sim.sample_paths],
        "metricas": {k: round(v, 2) for k, v in metrics.items()},
        "histograma": histogram(sim.final_prices, sim.start_price),
        "risco": volatility_level(summary["vol_atual_anual"]),
        "leitura": model_reading(metrics, label),
        "macro": None if macro is None else macro.snapshot(history.last_date),
        "avisos": avisos,
        "aviso_legal": DISCLAIMER,
        "tempo_s": round(time.perf_counter() - t0, 3),
    }
    return dict(to_jsonable(out))

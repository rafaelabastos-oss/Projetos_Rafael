"""Backtest de previsões PROBABILÍSTICAS com origem móvel.

Substitui o backtest original (MAPE da média em 6 janelas sobrepostas). Em cada origem t:
ajusta o modelo só com dados até t, simula a distribuição do log-retorno de preço em h pregões
e compara com o realizado y = ln(P_{t+h}/P_t).

Métricas:
- cobertura do intervalo de 90% e teste de Kupiec (POF): se o intervalo de 90% contém o valor
  realizado ~90% das vezes;
- exceções do VaR 95% (y < quantil 5%) com testes de Kupiec e de Christoffersen
  (independência das exceções);
- CRPS e perda pinball (quanto menor, melhor; comparam modelos);
- histograma do PIT (uniforme se a distribuição estiver bem calibrada);
- acerto de direção do sinal da mediana, com intervalo de Wilson.
"""

from __future__ import annotations

import math
import time
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import date
from typing import Any

import numpy as np
from numpy.typing import NDArray
from scipy import stats

from .data import PriceHistory
from .errors import InsufficientDataError
from .simulate import DriftMode, Innovations, estimate_drift, make_sampler, simulate_log_paths
from .volatility import DistKind, VolatilityModel, VolKind, fit_volatility

ModelFn = Callable[[NDArray[np.float64]], VolatilityModel]
RateFn = Callable[[date], float | None]
ExtraDriftFn = Callable[[date, PriceHistory], float]

PINBALL_QUANTILES = (0.05, 0.25, 0.5, 0.75, 0.95)


# --------------------------------------------------------------------------- métricas
def crps_sample(samples: NDArray[np.float64], y: float) -> float:
    """CRPS pela amostra: E|X − y| − ½E|X − X'| (fórmula com a amostra ordenada, O(n log n))."""
    x = np.sort(np.asarray(samples, dtype=float))
    n = len(x)
    i = np.arange(1, n + 1)
    term1 = np.mean(np.abs(x - y))
    term2 = np.sum((2 * i - n - 1) * x) / (n * n)
    return float(term1 - term2)


def pinball_loss(qvals: NDArray[np.float64], qs: tuple[float, ...], y: float) -> float:
    """Perda pinball média nos quantis `qs`."""
    losses = [(q - (y < v)) * (y - v) for v, q in zip(qvals, qs, strict=True)]
    return float(np.mean(losses))


def kupiec_pof(violations: int, n: int, p: float) -> tuple[float, float]:
    """Teste de proporção de falhas de Kupiec. Devolve (estatística LR, p-valor)."""
    if n == 0:
        return float("nan"), float("nan")
    x = violations
    phat = x / n

    def ll(prob: float) -> float:
        a = (n - x) * math.log(1 - prob) if x < n else 0.0
        b = x * math.log(prob) if x > 0 else 0.0
        return a + b

    lr = -2.0 * (ll(p) - (ll(phat) if 0 < phat < 1 else 0.0))
    lr = max(lr, 0.0)
    return lr, float(stats.chi2.sf(lr, 1))


def christoffersen_independence(hits: NDArray[np.int_]) -> tuple[float, float]:
    """Teste de independência de Christoffersen (cadeia de Markov de 1ª ordem)."""
    h = np.asarray(hits, dtype=int)
    if len(h) < 2:
        return float("nan"), float("nan")
    prev, curr = h[:-1], h[1:]
    n00 = int(np.sum((prev == 0) & (curr == 0)))
    n01 = int(np.sum((prev == 0) & (curr == 1)))
    n10 = int(np.sum((prev == 1) & (curr == 0)))
    n11 = int(np.sum((prev == 1) & (curr == 1)))

    def xlogy(x: int, y: float) -> float:
        return 0.0 if x == 0 else x * math.log(y)

    pi = (n01 + n11) / max(n00 + n01 + n10 + n11, 1)
    pi01 = n01 / max(n00 + n01, 1)
    pi11 = n11 / max(n10 + n11, 1)
    l0 = xlogy(n00 + n10, 1 - pi) + xlogy(n01 + n11, pi)
    l1 = xlogy(n00, 1 - pi01) + xlogy(n01, pi01) + xlogy(n10, 1 - pi11) + xlogy(n11, pi11)
    lr = max(-2.0 * (l0 - l1), 0.0)
    return lr, float(stats.chi2.sf(lr, 1))


def wilson_interval(k: int, n: int, z: float = 1.96) -> tuple[float, float]:
    if n == 0:
        return float("nan"), float("nan")
    p = k / n
    den = 1 + z**2 / n
    center = (p + z**2 / (2 * n)) / den
    half = z * math.sqrt(p * (1 - p) / n + z**2 / (4 * n * n)) / den
    return center - half, center + half


# --------------------------------------------------------------------------- execução
@dataclass(frozen=True)
class BacktestConfig:
    horizon: int = 21
    min_train: int = 500
    step: int | None = None  # padrão: = horizon (alvos sem sobreposição)
    n_paths: int = 2000
    innovations: Innovations = "t"
    drift_mode: DriftMode = "historico"
    kinds: tuple[VolKind, ...] = ("garch", "gjr", "egarch")
    max_origins: int | None = None
    seed: int = 20251208
    risk_free_annual: float | None = None


@dataclass
class OriginRecord:
    data: date
    realizado: float
    pit: float
    q05: float
    q50: float
    q95: float
    crps: float
    pinball: float


@dataclass
class BacktestResult:
    metodo: str
    horizonte: int
    n_origens: int
    sobreposicao: bool
    cobertura_90: float
    kupiec_p_90: float
    excecoes_var95: float
    kupiec_p_var95: float
    christoffersen_p_var95: float
    crps_medio: float
    pinball_medio: float
    acerto_direcao: float
    acerto_direcao_ic95: tuple[float, float]
    pit_histograma: list[int]
    calibrado: bool
    tempo_s: float
    modelo_escolhido: str
    origens: list[OriginRecord] = field(default_factory=list, repr=False)

    def to_dict(self, include_origins: bool = False) -> dict[str, Any]:
        d = {k: v for k, v in self.__dict__.items() if k != "origens"}
        d["acerto_direcao_ic95"] = list(self.acerto_direcao_ic95)
        if include_origins:
            d["origens"] = [o.__dict__ | {"data": o.data.isoformat()} for o in self.origens]
        return d


def _origin_positions(n_prices: int, cfg: BacktestConfig) -> list[int]:
    step = cfg.step or cfg.horizon
    last = n_prices - 1 - cfg.horizon
    if last < cfg.min_train:
        raise InsufficientDataError(
            f"Backtest precisa de pelo menos {cfg.min_train + cfg.horizon + 1} pregões."
        )
    pos = list(range(cfg.min_train, last + 1, step))
    if cfg.max_origins is not None and len(pos) > cfg.max_origins:
        pos = pos[-cfg.max_origins :]
    return pos


def run_backtest(
    history: PriceHistory,
    cfg: BacktestConfig,
    metodo: str = "modelo",
    model_fn: ModelFn | None = None,
    risk_free_fn: RateFn | None = None,
    extra_drift_fn: ExtraDriftFn | None = None,
) -> BacktestResult:
    """Executa o backtest. `model_fn` recebe log-retornos (decimal) e devolve o modelo.

    Sem `model_fn`, escolhe o tipo de GARCH pelo BIC na PRIMEIRA janela (sem olhar o futuro) e
    reestima só os parâmetros nas origens seguintes.
    """
    t0 = time.perf_counter()
    close = history.close.to_numpy()
    dates = [d.date() for d in history.close.index]
    positions = _origin_positions(len(close), cfg)
    rng = np.random.default_rng(cfg.seed)
    chosen: list[VolKind] = []

    def default_model(r: NDArray[np.float64]) -> VolatilityModel:
        kinds = cfg.kinds if not chosen else (chosen[0],)
        dist: DistKind = "skewt" if cfg.innovations == "skewt" else "t"
        m = fit_volatility(r, kinds=kinds, dist=dist)
        if not chosen:
            chosen.append(m.kind)
        return m

    fit = model_fn or default_model
    records: list[OriginRecord] = []
    for t in positions:
        train = history.until(t)
        model = fit(train.log_returns(adjusted=True).to_numpy())
        rf = risk_free_fn(dates[t]) if risk_free_fn else cfg.risk_free_annual
        if rf is None and cfg.drift_mode == "neutro_a_risco":
            rf = 0.0
        extra = extra_drift_fn(dates[t], train) if extra_drift_fn else 0.0
        drift = estimate_drift(train, model, cfg.drift_mode, rf, experimental_daily=extra)
        sampler, _ = make_sampler(model, cfg.innovations, rng)
        sims = simulate_log_paths(model, drift, cfg.horizon, cfg.n_paths, sampler)
        y = float(math.log(close[t + cfg.horizon] / close[t]))
        qv = np.quantile(sims, PINBALL_QUANTILES)
        records.append(
            OriginRecord(
                data=dates[t],
                realizado=y,
                pit=float(np.mean(sims <= y)),
                q05=float(qv[0]),
                q50=float(qv[2]),
                q95=float(qv[4]),
                crps=crps_sample(sims, y),
                pinball=pinball_loss(qv, PINBALL_QUANTILES, y),
            )
        )
    return summarize(
        records, cfg, metodo, time.perf_counter() - t0, chosen[0] if chosen else metodo
    )


def summarize(
    records: list[OriginRecord], cfg: BacktestConfig, metodo: str, elapsed: float, modelo: str
) -> BacktestResult:
    n = len(records)
    y = np.array([r.realizado for r in records])
    q05 = np.array([r.q05 for r in records])
    q50 = np.array([r.q50 for r in records])
    q95 = np.array([r.q95 for r in records])
    inside = (y >= q05) & (y <= q95)
    var_hits = (y < q05).astype(int)
    dir_hits = int(np.sum(np.sign(q50) == np.sign(y)))
    _, kp90 = kupiec_pof(int(n - inside.sum()), n, 0.10)
    _, kpv = kupiec_pof(int(var_hits.sum()), n, 0.05)
    _, chp = christoffersen_independence(var_hits)
    pit_hist, _ = np.histogram([r.pit for r in records], bins=10, range=(0.0, 1.0))
    step = cfg.step or cfg.horizon
    return BacktestResult(
        metodo=metodo,
        horizonte=cfg.horizon,
        n_origens=n,
        sobreposicao=step < cfg.horizon,
        cobertura_90=float(inside.mean()),
        kupiec_p_90=kp90,
        excecoes_var95=float(var_hits.mean()),
        kupiec_p_var95=kpv,
        christoffersen_p_var95=chp,
        crps_medio=float(np.mean([r.crps for r in records])),
        pinball_medio=float(np.mean([r.pinball for r in records])),
        acerto_direcao=dir_hits / n,
        acerto_direcao_ic95=wilson_interval(dir_hits, n),
        pit_histograma=[int(c) for c in pit_hist],
        calibrado=bool(kp90 > 0.05),
        tempo_s=elapsed,
        modelo_escolhido=modelo,
        origens=records,
    )

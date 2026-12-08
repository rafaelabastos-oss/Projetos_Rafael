"""Simulação Monte Carlo de preços com volatilidade condicional simulada por trajetória.

Correções em relação ao código original (`legacy/monte_carlo_garch_original.py`):

1. Sem viés de drift: o log-retorno é simulado como rₜ = μ + σₜ·zₜ, com μ já em log.
   O original subtraía 0,5σ² de uma média que já era de log-retornos (correção dupla).
2. A volatilidade segue a recursão do modelo em CADA trajetória (o original usava a mesma
   sequência de variâncias esperadas para todas, o que subestima as caudas).
3. Inovações da mesma família estimada pelo modelo (t, t assimétrica) ou bootstrap dos
   resíduos padronizados (FHS).
4. Números aleatórios comuns: os cenários Otimista e Pessimista são o cenário Base deslocado
   por um drift constante, então usam exatamente os mesmos choques.
5. Memória constante: guarda só o vetor do dia corrente, quantis por dia, a média, algumas
   trajetórias de amostra e a distribuição final. Nunca monta a matriz dias × trajetórias.
6. Reprodutível: `numpy.random.default_rng(seed)`; a seed usada volta no resultado.
"""

from __future__ import annotations

import math
import time
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import date
from typing import Literal

import numpy as np
from numpy.typing import NDArray

from .b3calendar import next_trading_days
from .config import (
    DEFAULT_QUANTILES,
    DRIFT_PRIOR_SD_ANNUAL,
    EWMA_LAMBDA,
    MAX_HORIZON,
    MAX_PATHS,
    MIN_PATHS,
    TRADING_DAYS_PER_YEAR,
)
from .data import PriceHistory
from .errors import InvalidParameterError
from .volatility import SQRT_2_OVER_PI, VolatilityModel, standardized_t_nu_mle

Innovations = Literal["t", "skewt", "fhs", "normal"]
DriftMode = Literal["historico", "neutro_a_risco", "zero"]
Sampler = Callable[[int], NDArray[np.float64]]

#: Teto absoluto para a variância diária simulada (50% ao dia, em %²).
_MAX_DAILY_VARIANCE = 2500.0

#: A variância simulada não passa deste múltiplo da maior variância que o próprio modelo
#: estimou no histórico. Sem o teto, um EGARCH com t de poucos graus de liberdade gera
#: algumas trajetórias explosivas (+1.000% em 3 meses) que só distorcem a média.
VARIANCE_CAP_MULTIPLE = 2.0


def variance_cap(model: VolatilityModel) -> float:
    cap = _MAX_DAILY_VARIANCE
    if model.max_variance > 0:
        cap = min(cap, VARIANCE_CAP_MULTIPLE * model.max_variance)
    return max(cap, model.next_variance())


# --------------------------------------------------------------------------- inovações
def skewt_draws(rng: np.random.Generator, n: int, eta: float, lam: float) -> NDArray[np.float64]:
    """Amostra da t assimétrica de Hansen (1994), padronizada (média 0, variância 1).

    Mesma parametrização do `arch` (eta = graus de liberdade, lambda = assimetria).
    Com x = |tη|·√((η−2)/η), faz y = −(1−λ)·x com probabilidade (1−λ)/2 e y = (1+λ)·x caso
    contrário; então z = (y − a)/b tem exatamente a densidade de Hansen.
    """
    c = math.exp(math.lgamma((eta + 1) / 2) - math.lgamma(eta / 2)) / math.sqrt(math.pi * (eta - 2))
    a = 4 * lam * c * (eta - 2) / (eta - 1)
    b = math.sqrt(1 + 3 * lam**2 - a**2)
    x = np.abs(rng.standard_t(eta, n)) * math.sqrt((eta - 2) / eta)
    left = rng.random(n) < (1 - lam) / 2
    y = np.where(left, -(1 - lam) * x, (1 + lam) * x)
    return (y - a) / b


def make_sampler(
    model: VolatilityModel, innovations: Innovations, rng: np.random.Generator
) -> tuple[Sampler, dict[str, float | str]]:
    """Devolve a função de amostragem z ~ (0, 1) e uma descrição para o resultado."""
    if innovations == "normal":
        return (lambda n: rng.standard_normal(n)), {"inovacoes": "normal"}
    if innovations == "fhs":
        pool = np.asarray(model.std_resid, dtype=float)
        pool = (pool - pool.mean()) / pool.std()
        return (lambda n: pool[rng.integers(0, len(pool), n)]), {
            "inovacoes": "bootstrap dos resíduos padronizados (FHS)",
            "n_residuos": len(pool),
        }
    if innovations == "skewt":
        if model.dist == "skewt" and model.nu is not None and model.lam is not None:
            eta, lam = model.nu, model.lam
        else:
            eta, lam = (model.nu or standardized_t_nu_mle(model.std_resid)), 0.0
        return (lambda n: skewt_draws(rng, n, eta, lam)), {
            "inovacoes": "t assimétrica",
            "nu": round(eta, 2),
            "lambda": round(lam, 3),
        }
    nu = (
        model.nu
        if (model.dist == "t" and model.nu is not None)
        else standardized_t_nu_mle(model.std_resid)
    )
    scale = math.sqrt((nu - 2) / nu)
    return (lambda n: rng.standard_t(nu, n) * scale), {
        "inovacoes": "t de Student",
        "nu": round(nu, 2),
    }


# --------------------------------------------------------------------------- drift
@dataclass(frozen=True)
class DriftInfo:
    """Drift diário do LOG-preço e de onde ele veio (tudo em decimal, por pregão)."""

    mode: DriftMode
    base_daily: float
    variance_correction: float  # multiplica σ²ₜ (decimal) a cada passo: −0,5 no neutro a risco
    scenario_delta_daily: float
    historical_total_return_daily: float
    standard_error_daily: float
    shrink_weight: float
    posterior_sd_daily: float
    dividend_yield_daily: float
    risk_free_daily: float | None
    experimental_daily: float

    def annualized(self) -> dict[str, float | str | None]:
        n = TRADING_DAYS_PER_YEAR
        return {
            "modo": self.mode,
            "drift_log_anual": round(self.base_daily * n, 4),
            "retorno_total_historico_anual": round(self.historical_total_return_daily * n, 4),
            "erro_padrao_anual": round(self.standard_error_daily * n, 4),
            "peso_historico": round(self.shrink_weight, 3),
            "proventos_anual": round(self.dividend_yield_daily * n, 4),
            "taxa_livre_risco_anual": None
            if self.risk_free_daily is None
            else round(math.expm1(self.risk_free_daily * n), 4),
            "ajuste_experimental_anual": round(self.experimental_daily * n, 4),
            "delta_cenarios_anual": round(self.scenario_delta_daily * n, 4),
        }


def estimate_drift(
    history: PriceHistory,
    model: VolatilityModel,
    mode: DriftMode,
    risk_free_annual: float | None,
    scenario_z: float = 1.0,
    prior_sd_annual: float = DRIFT_PRIOR_SD_ANNUAL,
    experimental_daily: float = 0.0,
) -> DriftInfo:
    """Calcula o drift do log-preço.

    - historico: média condicional do modelo (retorno total, em log), encolhida em direção ao
      drift neutro a risco (ou a zero sem Selic) por um prior N(alvo, τ²), τ = 10% a.a.;
      depois desconta os proventos médios, porque o preço cai na data ex.
    - neutro_a_risco: ln(1+Selic)/252 − proventos − 0,5σ²ₜ (o termo de variância é aplicado
      passo a passo, por trajetória).
    - zero: mediana do preço constante.
    Os cenários usam ± z × desvio-padrão a posteriori do drift (incerteza do estimador).
    """
    r_tr = history.log_returns(adjusted=True).to_numpy()
    n = len(r_tr)
    s2 = float(np.var(r_tr))
    se = math.sqrt(s2 / n)
    q = history.dividend_yield_daily()
    rf_daily = None if risk_free_annual is None else math.log1p(risk_free_annual) / 252
    mu_hat = model.mu / 100.0
    tau = prior_sd_annual / TRADING_DAYS_PER_YEAR
    w = tau**2 / (tau**2 + se**2)
    post_sd = math.sqrt(tau**2 * se**2 / (tau**2 + se**2))
    correction = 0.0
    if mode == "historico":
        target = 0.0 if rf_daily is None else rf_daily - 0.5 * s2
        base = w * mu_hat + (1 - w) * target - q
    elif mode == "neutro_a_risco":
        if rf_daily is None:
            raise InvalidParameterError("O modo neutro a risco precisa da taxa Selic.")
        base, correction = rf_daily - q, -0.5
    elif mode == "zero":
        base = 0.0
    else:
        raise InvalidParameterError(f"Modo de drift desconhecido: {mode}")
    return DriftInfo(
        mode=mode,
        base_daily=base + experimental_daily,
        variance_correction=correction,
        scenario_delta_daily=scenario_z * post_sd,
        historical_total_return_daily=mu_hat,
        standard_error_daily=se,
        shrink_weight=w,
        posterior_sd_daily=post_sd,
        dividend_yield_daily=q,
        risk_free_daily=rf_daily,
        experimental_daily=experimental_daily,
    )


# --------------------------------------------------------------------------- núcleo
@dataclass
class PathAccumulator:
    """O que é guardado durante a simulação (memória O(trajetórias + dias))."""

    record_days: NDArray[np.int64]
    quantiles: tuple[float, ...]
    n_sample: int
    bands: NDArray[np.float64] = field(init=False)
    mean_factor: NDArray[np.float64] = field(init=False)
    samples: NDArray[np.float64] = field(init=False)

    def __post_init__(self) -> None:
        k = len(self.record_days)
        self.bands = np.empty((len(self.quantiles), k))
        self.mean_factor = np.empty(k)
        self.samples = np.empty((self.n_sample, k))


def simulate_log_paths(
    model: VolatilityModel,
    drift: DriftInfo,
    horizon: int,
    n_paths: int,
    sampler: Sampler,
    acc: PathAccumulator | None = None,
) -> NDArray[np.float64]:
    """Simula `n_paths` trajetórias e devolve ln(S_H/S_0) de cada uma.

    Se `acc` for dado, registra quantis do fator de preço, a média e as trajetórias de amostra
    nos dias `acc.record_days` (1 = primeiro pregão simulado).
    """
    sig2 = np.full(n_paths, model.next_variance())
    logs = np.zeros(n_paths)
    record_pos = {} if acc is None else {int(d): i for i, d in enumerate(acc.record_days)}
    lam = model.ewma_lambda or EWMA_LAMBDA
    cap = variance_cap(model)
    for t in range(1, horizon + 1):
        z = sampler(n_paths)
        sd = np.sqrt(sig2)
        eps = sd * z
        logs += drift.base_daily + drift.variance_correction * sig2 * 1e-4 + eps * 0.01
        i = record_pos.get(t)
        if acc is not None and i is not None:
            factor = np.exp(logs)
            acc.bands[:, i] = np.quantile(factor, acc.quantiles)
            acc.mean_factor[i] = factor.mean()
            acc.samples[:, i] = factor[: acc.n_sample]
        if t == horizon:
            break
        if model.kind in ("garch", "gjr"):
            coef = model.alpha + (model.gamma * (eps < 0) if model.gamma else 0.0)
            sig2 = model.omega + coef * eps * eps + model.beta * sig2
        elif model.kind == "egarch":
            ln_s2 = (
                model.omega
                + model.alpha * (np.abs(z) - SQRT_2_OVER_PI)
                + model.gamma * z
                + model.beta * np.log(sig2)
            )
            sig2 = np.exp(ln_s2)
        else:
            sig2 = lam * sig2 + (1.0 - lam) * eps * eps
        np.minimum(sig2, cap, out=sig2)
    return logs


@dataclass(frozen=True)
class SimulationConfig:
    horizon: int
    n_paths: int = 20_000
    innovations: Innovations = "t"
    drift_mode: DriftMode = "historico"
    seed: int | None = None
    n_sample_paths: int = 50
    quantiles: tuple[float, ...] = DEFAULT_QUANTILES
    scenario_z: float = 1.0
    risk_free_annual: float | None = None
    experimental_drift_daily: float = 0.0
    max_band_points: int = 260

    def validate(self) -> None:
        if not 1 <= self.horizon <= MAX_HORIZON:
            raise InvalidParameterError(f"Horizonte deve ficar entre 1 e {MAX_HORIZON} pregões.")
        if not MIN_PATHS <= self.n_paths <= MAX_PATHS:
            raise InvalidParameterError(
                f"Número de simulações deve ficar entre {MIN_PATHS} e {MAX_PATHS}."
            )
        if not 0 <= self.n_sample_paths <= min(200, self.n_paths):
            raise InvalidParameterError("Trajetórias de amostra devem ficar entre 0 e 200.")


@dataclass(frozen=True)
class SimulationResult:
    start_price: float
    start_date: date
    days: NDArray[np.int64]
    dates: list[date]
    quantiles: tuple[float, ...]
    bands: NDArray[np.float64]  # (n_quantis, n_dias) em R$
    mean: NDArray[np.float64]
    scenario_mean: dict[str, NDArray[np.float64]]
    scenario_median: dict[str, NDArray[np.float64]]
    sample_paths: NDArray[np.float64]
    final_prices: NDArray[np.float64]
    drift: DriftInfo
    innovations: dict[str, float | str]
    seed: int
    elapsed_s: float

    def band(self, q: float) -> NDArray[np.float64]:
        row: NDArray[np.float64] = self.bands[self.quantiles.index(q)]
        return row


def record_days_for(horizon: int, max_points: int) -> NDArray[np.int64]:
    """Dias em que as bandas são calculadas: todos, ou espaçados se o horizonte for longo."""
    if horizon <= max_points:
        return np.arange(1, horizon + 1)
    days = np.unique(np.linspace(1, horizon, max_points).round().astype(np.int64))
    return days


def simulate(
    history: PriceHistory, model: VolatilityModel, cfg: SimulationConfig
) -> SimulationResult:
    """Simula preços futuros e monta as bandas do cenário Base e os cenários de drift."""
    cfg.validate()
    t0 = time.perf_counter()
    seed = cfg.seed if cfg.seed is not None else int(np.random.default_rng().integers(2**31))
    rng = np.random.default_rng(seed)
    sampler, info = make_sampler(model, cfg.innovations, rng)
    drift = estimate_drift(
        history,
        model,
        cfg.drift_mode,
        cfg.risk_free_annual,
        cfg.scenario_z,
        experimental_daily=cfg.experimental_drift_daily,
    )
    days = record_days_for(cfg.horizon, cfg.max_band_points)
    acc = PathAccumulator(days, cfg.quantiles, cfg.n_sample_paths)
    logs = simulate_log_paths(model, drift, cfg.horizon, cfg.n_paths, sampler, acc)
    s0 = history.last_price
    all_dates = next_trading_days(history.last_date, cfg.horizon)
    dates = [all_dates[d - 1] for d in days]
    shift = drift.scenario_delta_daily * days
    median = acc.bands[cfg.quantiles.index(0.5)] * s0 if 0.5 in cfg.quantiles else None
    mean = acc.mean_factor * s0
    scen_mean = {
        "base": mean,
        "otimista": mean * np.exp(shift),
        "pessimista": mean * np.exp(-shift),
    }
    scen_median: dict[str, NDArray[np.float64]] = {}
    if median is not None:
        scen_median = {
            "base": median,
            "otimista": median * np.exp(shift),
            "pessimista": median * np.exp(-shift),
        }
    return SimulationResult(
        start_price=s0,
        start_date=history.last_date,
        days=days,
        dates=dates,
        quantiles=cfg.quantiles,
        bands=acc.bands * s0,
        mean=mean,
        scenario_mean=scen_mean,
        scenario_median=scen_median,
        sample_paths=acc.samples * s0,
        final_prices=s0 * np.exp(logs),
        drift=drift,
        innovations=info,
        seed=seed,
        elapsed_s=time.perf_counter() - t0,
    )

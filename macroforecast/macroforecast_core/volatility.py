"""Modelos de volatilidade condicional: GARCH(1,1), GJR-GARCH(1,1,1), EGARCH(1,1) e EWMA.

Os retornos entram em DECIMAL (log-retorno diário) e são ajustados em PORCENTAGEM (×100),
a escala recomendada pelo pacote `arch`. Todos os parâmetros guardados (mu, omega, variâncias,
resíduos) ficam na escala de porcentagem; a simulação converte no fim.

Fórmulas (z = ε/σ):
- garch/gjr: σ²ₜ₊₁ = ω + (α + γ·1[εₜ<0])·εₜ² + β·σ²ₜ        (γ = 0 no GARCH simples)
- egarch:    ln σ²ₜ₊₁ = ω + α(|zₜ| − √(2/π)) + γ·zₜ + β·ln σ²ₜ  (mesma forma do `arch`)
- ewma:      σ²ₜ₊₁ = λ·σ²ₜ + (1 − λ)·εₜ²
"""

from __future__ import annotations

import logging
import math
import warnings
from collections.abc import Sequence
from dataclasses import dataclass, field, replace
from typing import Any, Literal

import numpy as np
from numpy.typing import NDArray
from scipy import optimize, stats

from .config import EWMA_LAMBDA, MAX_PERSISTENCE
from .errors import InsufficientDataError

log = logging.getLogger(__name__)

VolKind = Literal["garch", "gjr", "egarch", "ewma"]
DistKind = Literal["normal", "t", "skewt"]

SQRT_2_OVER_PI = math.sqrt(2.0 / math.pi)

_ARCH_SPEC: dict[str, dict[str, Any]] = {
    "garch": {"vol": "garch", "o": 0},
    "gjr": {"vol": "garch", "o": 1},
    "egarch": {"vol": "egarch", "o": 1},
}


@dataclass(frozen=True)
class VolatilityModel:
    """Modelo ajustado, pronto para simular. Escala: porcentagem."""

    kind: VolKind
    dist: DistKind
    mu: float
    omega: float
    alpha: float
    gamma: float
    beta: float
    nu: float | None
    lam: float | None
    last_variance: float
    last_resid: float
    std_resid: NDArray[np.float64] = field(repr=False)
    n_obs: int
    bic: float | None = None
    converged: bool = True
    diagnostics: dict[str, float] = field(default_factory=dict)
    ewma_lambda: float | None = None
    sample_variance: float = 0.0
    #: Maior variância condicional estimada no histórico (limita a simulação).
    max_variance: float = 0.0
    candidates: dict[str, float] = field(default_factory=dict)
    warnings: tuple[str, ...] = ()

    @property
    def persistence(self) -> float:
        if self.kind in ("garch", "gjr"):
            return self.alpha + self.beta + 0.5 * self.gamma
        if self.kind == "egarch":
            return abs(self.beta)
        return 1.0  # EWMA: sem reversão à média

    @property
    def unconditional_variance(self) -> float:
        """Variância de longo prazo (%²). No EWMA usa a variância amostral."""
        if self.kind in ("garch", "gjr") and self.persistence < 1:
            return self.omega / (1.0 - self.persistence)
        if self.kind == "egarch" and abs(self.beta) < 1:
            return math.exp(self.omega / (1.0 - self.beta))
        return self.sample_variance

    def next_variance(self) -> float:
        """σ²ₜ₊₁ condicionado ao último dado observado (%²)."""
        eps, s2 = self.last_resid, self.last_variance
        if self.kind in ("garch", "gjr"):
            lev = self.gamma if eps < 0 else 0.0
            return self.omega + (self.alpha + lev) * eps**2 + self.beta * s2
        if self.kind == "egarch":
            z = eps / math.sqrt(s2)
            ln_s2 = (
                self.omega
                + self.alpha * (abs(z) - SQRT_2_OVER_PI)
                + self.gamma * z
                + self.beta * math.log(s2)
            )
            return math.exp(ln_s2)
        lam = self.ewma_lambda or EWMA_LAMBDA
        return lam * s2 + (1.0 - lam) * eps**2

    def summary(self) -> dict[str, Any]:
        """Resumo legível para a API e a interface (escala decimal/anual onde faz sentido)."""
        nomes = {
            "garch": "GARCH(1,1)",
            "gjr": "GJR-GARCH(1,1,1)",
            "egarch": "EGARCH(1,1)",
            "ewma": f"EWMA (λ={self.ewma_lambda or EWMA_LAMBDA:.2f})",
        }
        dists = {"normal": "Normal", "t": "t de Student", "skewt": "t assimétrica (Hansen)"}
        return {
            "modelo": nomes[self.kind],
            "distribuicao": dists[self.dist],
            "parametros": {
                "mu_diario_pct": round(self.mu, 5),
                "omega": round(self.omega, 6),
                "alpha": round(self.alpha, 4),
                "gamma": round(self.gamma, 4),
                "beta": round(self.beta, 4),
                "nu": None if self.nu is None else round(self.nu, 2),
                "lambda_assimetria": None if self.lam is None else round(self.lam, 3),
            },
            "persistencia": round(self.persistence, 4),
            "vol_longo_prazo_anual": round(math.sqrt(self.unconditional_variance * 252) / 100, 4),
            "vol_atual_anual": round(math.sqrt(self.next_variance() * 252) / 100, 4),
            "n_observacoes": self.n_obs,
            "bic": None if self.bic is None else round(self.bic, 1),
            "bic_candidatos": {k: round(v, 1) for k, v in self.candidates.items()},
            "diagnosticos": {k: round(v, 4) for k, v in self.diagnostics.items()},
            "avisos": list(self.warnings),
        }


def standardized_t_nu_mle(z: NDArray[np.float64]) -> float:
    """ν da t de Student padronizada (variância 1) por máxima verossimilhança."""
    z = np.asarray(z, dtype=float)
    z = (z - z.mean()) / z.std()

    def nll(nu: float) -> float:
        scale = math.sqrt((nu - 2.0) / nu)
        return float(-np.sum(stats.t.logpdf(z / scale, nu) - math.log(scale)))

    res = optimize.minimize_scalar(nll, bounds=(2.1, 200.0), method="bounded")
    return float(res.x)


def _diagnostics(std_resid: NDArray[np.float64]) -> dict[str, float]:
    """p-valores de Ljung-Box (z e z², 10 defasagens) e ARCH-LM (5) nos resíduos padronizados."""
    from statsmodels.stats.diagnostic import acorr_ljungbox, het_arch

    z = std_resid[np.isfinite(std_resid)]
    out: dict[str, float] = {}
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("ignore", FutureWarning)
            lb = acorr_ljungbox(z, lags=[10], return_df=True)
            lb2 = acorr_ljungbox(z**2, lags=[10], return_df=True)
            out["ljung_box_p_z"] = float(lb["lb_pvalue"].iloc[0])
            out["ljung_box_p_z2"] = float(lb2["lb_pvalue"].iloc[0])
            out["arch_lm_p"] = float(het_arch(z, nlags=5)[1])
    except (ValueError, np.linalg.LinAlgError) as exc:  # séries degeneradas
        log.warning("Diagnóstico de resíduos falhou: %s", exc)
    return out


def _fit_arch(y: NDArray[np.float64], kind: str, dist: DistKind) -> VolatilityModel | None:
    from arch import arch_model

    spec = _ARCH_SPEC[kind]
    am = arch_model(
        y, mean="constant", vol=spec["vol"], p=1, o=spec["o"], q=1, dist=dist, rescale=False
    )
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        res = am.fit(disp="off", options={"maxiter": 1000})
    p = res.params
    if res.convergence_flag != 0 or not np.all(np.isfinite(p.to_numpy())):
        return None
    cond_vol = np.asarray(res.conditional_volatility, dtype=float)
    resid = np.asarray(res.resid, dtype=float)
    std_resid = np.asarray(res.std_resid, dtype=float)
    model = VolatilityModel(
        kind=kind,  # type: ignore[arg-type]
        dist=dist,
        mu=float(p["mu"]),
        omega=float(p["omega"]),
        alpha=float(p.get("alpha[1]", 0.0)),
        gamma=float(p.get("gamma[1]", 0.0)),
        beta=float(p.get("beta[1]", 0.0)),
        nu=float(p["nu"]) if "nu" in p else (float(p["eta"]) if "eta" in p else None),
        lam=float(p["lambda"]) if "lambda" in p else None,
        last_variance=float(cond_vol[-1] ** 2),
        last_resid=float(resid[-1]),
        std_resid=std_resid[np.isfinite(std_resid)],
        n_obs=len(y),
        bic=float(res.bic),
        converged=True,
        sample_variance=float(np.var(y)),
        max_variance=float(np.max(cond_vol**2)),
    )
    if model.persistence >= MAX_PERSISTENCE:
        return None
    if model.nu is not None and model.nu <= 2.05:
        return None
    return model


def fit_ewma(
    returns: NDArray[np.float64] | Sequence[float],
    lam: float = EWMA_LAMBDA,
    reason: str | None = None,
) -> VolatilityModel:
    """EWMA (RiskMetrics) com inovações t de ν estimado nos resíduos padronizados."""
    y = np.asarray(returns, dtype=float) * 100.0
    mu = float(y.mean())
    eps = y - mu
    s2 = np.empty_like(eps)
    s2[0] = float(np.var(eps[: min(30, len(eps))]))
    for t in range(1, len(eps)):
        s2[t] = lam * s2[t - 1] + (1.0 - lam) * eps[t - 1] ** 2
    z = eps / np.sqrt(s2)
    nu = standardized_t_nu_mle(z)
    msgs = (reason,) if reason else ()
    return VolatilityModel(
        kind="ewma",
        dist="t",
        mu=mu,
        omega=0.0,
        alpha=1.0 - lam,
        gamma=0.0,
        beta=lam,
        nu=nu,
        lam=None,
        last_variance=float(s2[-1]),
        last_resid=float(eps[-1]),
        std_resid=z,
        n_obs=len(y),
        bic=None,
        converged=True,
        diagnostics=_diagnostics(z),
        ewma_lambda=lam,
        sample_variance=float(np.var(y)),
        max_variance=float(np.max(s2)),
        warnings=msgs,
    )


def constant_volatility(returns: NDArray[np.float64] | Sequence[float]) -> VolatilityModel:
    """Volatilidade constante e inovações normais (referência "GBM" do backtest)."""
    y = np.asarray(returns, dtype=float) * 100.0
    var = float(np.var(y))
    eps = y - y.mean()
    return VolatilityModel(
        kind="garch",
        dist="normal",
        mu=float(y.mean()),
        omega=var,
        alpha=0.0,
        gamma=0.0,
        beta=0.0,
        nu=None,
        lam=None,
        last_variance=var,
        last_resid=float(eps[-1]),
        std_resid=eps / math.sqrt(var),
        n_obs=len(y),
        sample_variance=var,
        max_variance=var,
    )


def fit_volatility(
    returns: NDArray[np.float64] | Sequence[float],
    kinds: Sequence[VolKind] = ("garch", "gjr", "egarch"),
    dist: DistKind = "t",
    min_obs: int = 250,
) -> VolatilityModel:
    """Ajusta os modelos candidatos e escolhe o de menor BIC.

    Descarta candidatos que não convergem, com parâmetros não finitos, com persistência
    ≥ 0,999 ou com ν ≤ 2,05. Sem candidato válido, usa EWMA (λ = 0,94) e avisa.
    """
    r = np.asarray(returns, dtype=float)
    r = r[np.isfinite(r)]
    if len(r) < min_obs:
        raise InsufficientDataError(f"São necessários pelo menos {min_obs} retornos.")
    y = r * 100.0
    fitted: dict[str, VolatilityModel] = {}
    for kind in kinds:
        if kind == "ewma":
            continue
        try:
            m = _fit_arch(y, kind, dist)
        except (ValueError, np.linalg.LinAlgError, RuntimeError) as exc:
            log.warning("Ajuste %s falhou: %s", kind, exc)
            m = None
        if m is not None:
            fitted[kind] = m
    if not fitted:
        return fit_ewma(r, reason="Nenhum GARCH convergiu de forma estável; usado EWMA (λ=0,94).")
    bics = {k: float(m.bic) for k, m in fitted.items() if m.bic is not None}
    best_kind = min(bics, key=lambda k: bics[k])
    best = fitted[best_kind]
    msgs: list[str] = []
    diag = _diagnostics(best.std_resid)
    if diag.get("ljung_box_p_z2", 1.0) < 0.01:
        msgs.append(
            "Resta autocorrelação nos resíduos ao quadrado (Ljung-Box p < 0,01): "
            "a volatilidade pode não estar totalmente capturada."
        )
    return replace(best, diagnostics=diag, candidates=bics, warnings=tuple(msgs))


def filter_variance(
    model: VolatilityModel, returns: NDArray[np.float64], initial_variance: float
) -> NDArray[np.float64]:
    """Aplica a recursão do modelo a uma série (em decimal). Usado para validar as fórmulas."""
    y = np.asarray(returns, dtype=float) * 100.0
    eps = y - model.mu
    s2 = np.empty_like(eps)
    s2[0] = initial_variance
    for t in range(1, len(eps)):
        e, v = eps[t - 1], s2[t - 1]
        if model.kind in ("garch", "gjr"):
            s2[t] = (
                model.omega
                + (model.alpha + (model.gamma if e < 0 else 0.0)) * e * e
                + model.beta * v
            )
        elif model.kind == "egarch":
            z = e / math.sqrt(v)
            s2[t] = math.exp(
                model.omega
                + model.alpha * (abs(z) - SQRT_2_OVER_PI)
                + model.gamma * z
                + model.beta * math.log(v)
            )
        else:
            lam = model.ewma_lambda or EWMA_LAMBDA
            s2[t] = lam * v + (1.0 - lam) * e * e
    return s2

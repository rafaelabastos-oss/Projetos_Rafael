"""Constantes e limites do modelo, num lugar só."""

from __future__ import annotations

TRADING_DAYS_PER_YEAR = 252
TRADING_DAYS_PER_MONTH = 21

#: Mínimo de pregões para estimar o GARCH (≈ 2 anos). O código original aceitava 100.
MIN_OBSERVATIONS = 500

#: Limites de uso (API e app).
MAX_PATHS = 50_000
MIN_PATHS = 1_000
MAX_HORIZON = 504  # 24 meses de pregão
LONG_HORIZON_WARNING = 252  # acima de 12 meses a incerteza do drift domina

DEFAULT_QUANTILES: tuple[float, ...] = (0.05, 0.10, 0.25, 0.50, 0.75, 0.90, 0.95)

#: Ativo sem pregão há mais que isso é tratado como fora de negociação.
STALE_AFTER_TRADING_DAYS = 10

#: Desvio-padrão a priori do drift anual (encolhimento do drift histórico).
DRIFT_PRIOR_SD_ANNUAL = 0.10

#: Persistência acima disso é tratada como não estacionária (troca por EWMA).
MAX_PERSISTENCE = 0.999

EWMA_LAMBDA = 0.94

DISCLAIMER = (
    "Ferramenta educacional de simulação estatística. Não constitui recomendação de "
    "investimento. Simulações e resultados passados não garantem resultados futuros."
)

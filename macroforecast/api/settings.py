"""Configuração da API por variáveis de ambiente (nenhum segredo fica no código)."""

from __future__ import annotations

import os
from dataclasses import dataclass, field


def _int(name: str, default: int) -> int:
    raw = os.environ.get(name)
    return default if raw is None or raw == "" else int(raw)


@dataclass(frozen=True)
class Settings:
    #: yfinance (só desenvolvimento) ou brapi (produção, exige BRAPI_TOKEN).
    price_provider: str = "yfinance"
    #: off (desenvolvimento) ou play (exige token do Play Integrity em cada pedido).
    integrity_mode: str = "off"
    play_package: str = "br.com.macroforecast.app"
    #: Caminho do JSON da conta de serviço do Google Cloud (montado como segredo).
    google_credentials_file: str | None = None
    #: Pedidos por minuto por instalação (previsão e backtest; demais rotas têm 4x).
    rate_limit_per_min: int = 20
    #: Previsões simultâneas (CPU); acima disso o pedido espera.
    max_concurrent: int = 2
    history_ttl_s: int = 1800
    macro_ttl_s: int = 6 * 3600
    forecast_ttl_s: int = 3600
    backtest_ttl_s: int = 24 * 3600
    cors_origins: tuple[str, ...] = field(default_factory=tuple)
    #: /docs e /openapi.json. Desligue em produção (MF_DOCS=0).
    docs_enabled: bool = True

    @classmethod
    def from_env(cls) -> Settings:
        cors = os.environ.get("MF_CORS_ORIGINS", "")
        return cls(
            price_provider=os.environ.get("MF_PRICE_PROVIDER", "yfinance").lower(),
            integrity_mode=os.environ.get("MF_INTEGRITY_MODE", "off").lower(),
            play_package=os.environ.get("MF_PLAY_PACKAGE", "br.com.macroforecast.app"),
            google_credentials_file=os.environ.get("GOOGLE_APPLICATION_CREDENTIALS") or None,
            rate_limit_per_min=_int("MF_RATE_LIMIT_PER_MIN", 20),
            max_concurrent=_int("MF_MAX_CONCURRENT", 2),
            history_ttl_s=_int("MF_HISTORY_TTL_S", 1800),
            macro_ttl_s=_int("MF_MACRO_TTL_S", 6 * 3600),
            forecast_ttl_s=_int("MF_FORECAST_TTL_S", 3600),
            backtest_ttl_s=_int("MF_BACKTEST_TTL_S", 24 * 3600),
            cors_origins=tuple(o.strip() for o in cors.split(",") if o.strip()),
            docs_enabled=os.environ.get("MF_DOCS", "1") != "0",
        )

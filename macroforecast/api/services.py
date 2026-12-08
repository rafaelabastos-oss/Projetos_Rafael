"""Camada de serviço: busca dados com cache e chama o núcleo. Sem detalhes de HTTP aqui."""

from __future__ import annotations

import logging
import threading
from collections.abc import Callable
from datetime import date, timedelta
from typing import Any, Protocol

from cachetools import TTLCache

from macroforecast_core.backtest import BacktestConfig, run_backtest
from macroforecast_core.catalog import Ativo, find
from macroforecast_core.data import PriceHistory, PriceProvider
from macroforecast_core.errors import DataSourceError, InvalidParameterError
from macroforecast_core.forecast import HISTORY_YEARS, ForecastRequest, run_forecast
from macroforecast_core.macro import MacroData, load_macro

from .settings import Settings

log = logging.getLogger(__name__)


class MacroLoader(Protocol):
    def __call__(self, start: date, end: date | None = None) -> MacroData: ...


def make_provider(settings: Settings) -> PriceProvider:
    from macroforecast_core.providers_live import BrapiProvider, YFinanceProvider

    if settings.price_provider == "brapi":
        return BrapiProvider()
    return YFinanceProvider()


class ForecastService:
    def __init__(
        self,
        settings: Settings,
        provider: PriceProvider,
        macro_loader: MacroLoader | None = None,
        today: Callable[[], date] = date.today,
    ) -> None:
        self.settings = settings
        self.provider = provider
        self.macro_loader: MacroLoader = macro_loader or (
            lambda start, end=None: load_macro(start, end)
        )
        self.today = today
        self._hist: TTLCache[str, PriceHistory] = TTLCache(512, settings.history_ttl_s)
        self._macro: TTLCache[str, MacroData | None] = TTLCache(1, settings.macro_ttl_s)
        self._fc: TTLCache[tuple[Any, ...], dict[str, Any]] = TTLCache(
            2048, settings.forecast_ttl_s
        )
        self._bt: TTLCache[tuple[Any, ...], dict[str, Any]] = TTLCache(512, settings.backtest_ttl_s)
        self._lock = threading.Lock()
        self._cpu = threading.BoundedSemaphore(settings.max_concurrent)

    # ------------------------------------------------------------------ dados
    @staticmethod
    def asset(codigo: str) -> Ativo:
        a = find(codigo)
        if a is None:
            raise InvalidParameterError(
                f"Ativo {codigo.upper()} não está no catálogo. Use a busca para ver os disponíveis."
            )
        return a

    def history(self, codigo: str) -> PriceHistory:
        a = self.asset(codigo)
        with self._lock:
            cached = self._hist.get(a.ticker)
        if cached is not None:
            return cached
        end = self.today()
        h = self.provider.history(a.ticker, end - timedelta(days=365 * HISTORY_YEARS + 3), end)
        with self._lock:
            self._hist[a.ticker] = h
        return h

    def macro(self) -> MacroData | None:
        """Dados do BCB; se o BCB estiver fora, devolve None (a previsão segue sem Selic)."""
        with self._lock:
            if "m" in self._macro:
                return self._macro["m"]
        try:
            m: MacroData | None = self.macro_loader(self.today() - timedelta(days=400))
        except DataSourceError as exc:
            log.warning("Macro indisponível: %s", exc)
            m = None
        with self._lock:
            self._macro["m"] = m
        return m

    # ------------------------------------------------------------------ cálculos
    def forecast(self, req: ForecastRequest) -> dict[str, Any]:
        req.validate()
        h = self.history(req.ticker)
        key = (
            h.ticker,
            h.last_date,
            req.horizon,
            req.n_paths,
            req.innovations,
            req.drift_mode,
            req.seed,
            req.macro_experimental,
        )
        with self._lock:
            cached = self._fc.get(key) if req.seed is not None else None
        if cached is not None:
            return cached
        macro = self.macro()
        with self._cpu:
            out = run_forecast(h, req, macro=macro, today=self.today())
        if req.seed is not None:
            with self._lock:
                self._fc[key] = out
        return out

    def backtest(self, codigo: str, horizon: int) -> dict[str, Any]:
        if horizon not in (21, 63):
            raise InvalidParameterError("Backtest disponível para 21 ou 63 pregões.")
        h = self.history(codigo)
        key = (h.ticker, h.last_date, horizon)
        with self._lock:
            cached = self._bt.get(key)
        if cached is not None:
            return cached
        macro = self.macro()
        cfg = BacktestConfig(horizon=horizon, n_paths=2000, max_origins=60)
        with self._cpu:
            r = run_backtest(
                h,
                cfg,
                metodo="GARCH com inovações t",
                risk_free_fn=None if macro is None else macro.selic_at,
            )
        out = r.to_dict(include_origins=False)
        out["ticker"] = h.ticker
        out["aviso"] = (
            "Desempenho passado do modelo não garante desempenho futuro. Cada origem usa só "
            "dados anteriores a ela."
        )
        with self._lock:
            self._bt[key] = out
        return out

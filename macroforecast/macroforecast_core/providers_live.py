"""Provedores de preço que acessam a rede.

- YFinanceProvider: só para DESENVOLVIMENTO. O yfinance usa uma API não oficial do Yahoo
  Finance, sem licença para uso comercial ou redistribuição.
- BrapiProvider: exemplo de provedor licenciado para produção (brapi.dev, exige token).
  O formato segue a documentação pública da brapi; confirme no seu plano antes de publicar.
"""

from __future__ import annotations

import os
from datetime import UTC, date, datetime, timedelta
from typing import Any

import pandas as pd
import requests

from .data import PriceHistory
from .errors import DataSourceError


def _pick_column(df: pd.DataFrame, name: str, ticker: str) -> pd.Series | None:
    """Extrai uma coluna de preço do DataFrame do yfinance, com ou sem MultiIndex."""
    if isinstance(df.columns, pd.MultiIndex):
        if name not in df.columns.get_level_values(0):
            return None
        sub = df[name]
        if isinstance(sub, pd.DataFrame):
            if ticker in sub.columns:
                return sub[ticker]
            if sub.shape[1] == 1:
                return sub.iloc[:, 0]
            return None
        return sub
    return df[name] if name in df.columns else None


def normalize_yfinance_frame(df: pd.DataFrame, ticker: str) -> tuple[pd.Series, pd.Series]:
    """Devolve (close, adj_close) como Series simples, qualquer que seja o formato do yfinance."""
    if df is None or df.empty:
        raise DataSourceError(f"{ticker}: a fonte não retornou dados.")
    close = _pick_column(df, "Close", ticker)
    if close is None:
        raise DataSourceError(f"{ticker}: coluna de fechamento ausente.")
    adj = _pick_column(df, "Adj Close", ticker)
    return close, (adj if adj is not None else close)


class YFinanceProvider:
    """Yahoo Finance via yfinance. Somente desenvolvimento (sem licença comercial)."""

    name = "yfinance"

    def history(self, ticker: str, start: date, end: date) -> PriceHistory:
        import yfinance as yf

        try:
            df = yf.download(
                ticker,
                start=start.isoformat(),
                end=(end + timedelta(days=1)).isoformat(),
                auto_adjust=False,
                actions=False,
                progress=False,
                threads=False,
            )
        except Exception as exc:  # o yfinance lança vários tipos de erro de rede
            raise DataSourceError(f"{ticker}: falha ao consultar o Yahoo Finance ({exc}).") from exc
        close, adj = normalize_yfinance_frame(df, ticker)
        return PriceHistory(ticker, close, adj, source="Yahoo Finance (yfinance)")


class BrapiProvider:
    """brapi.dev: cotações da B3 com token (defina BRAPI_TOKEN no servidor, nunca no app)."""

    name = "brapi"
    BASE_URL = "https://brapi.dev/api/quote/{symbol}"

    def __init__(
        self,
        token: str | None = None,
        session: requests.Session | None = None,
        timeout: float = 15.0,
    ) -> None:
        self.token = token or os.environ.get("BRAPI_TOKEN", "")
        self.session = session or requests.Session()
        self.timeout = timeout

    @staticmethod
    def _range_for(start: date, end: date) -> str:
        years = (end - start).days / 365.25
        for label, limit in (("1y", 1), ("2y", 2), ("5y", 5), ("10y", 10)):
            if years <= limit:
                return label
        return "max"

    @staticmethod
    def parse(payload: dict[str, Any], ticker: str) -> PriceHistory:
        results = payload.get("results") or []
        if not results:
            raise DataSourceError(f"{ticker}: brapi não retornou resultados.")
        rows = results[0].get("historicalDataPrice") or []
        if not rows:
            raise DataSourceError(f"{ticker}: brapi não retornou histórico.")
        df = pd.DataFrame(rows)
        idx = pd.to_datetime(df["date"], unit="s", utc=True).dt.tz_convert("America/Sao_Paulo")
        df.index = idx.dt.tz_localize(None).dt.normalize()
        close = df["close"]
        adj = df["adjustedClose"] if "adjustedClose" in df.columns else close
        return PriceHistory(ticker, close, adj, source="brapi.dev", retrieved_at=datetime.now(UTC))

    def history(self, ticker: str, start: date, end: date) -> PriceHistory:
        if not self.token:
            raise DataSourceError("BRAPI_TOKEN não configurado no servidor.")
        symbol = ticker.removesuffix(".SA")
        url = self.BASE_URL.format(symbol=symbol)
        params = {"range": self._range_for(start, end), "interval": "1d"}
        headers = {"Authorization": f"Bearer {self.token}"}
        try:
            resp = self.session.get(url, params=params, headers=headers, timeout=self.timeout)
            resp.raise_for_status()
            payload = resp.json()
        except (requests.RequestException, ValueError) as exc:
            raise DataSourceError(f"{ticker}: falha ao consultar a brapi ({exc}).") from exc
        hist = self.parse(payload, ticker)
        mask = (hist.close.index >= pd.Timestamp(start)) & (hist.close.index <= pd.Timestamp(end))
        return PriceHistory(
            ticker, hist.close[mask], hist.adj_close[mask], hist.source, hist.retrieved_at
        )


def provider_from_env() -> YFinanceProvider | BrapiProvider:
    """Escolhe o provedor pela variável MF_PRICE_PROVIDER (yfinance | brapi)."""
    choice = os.environ.get("MF_PRICE_PROVIDER", "yfinance").lower()
    if choice == "brapi":
        return BrapiProvider()
    return YFinanceProvider()

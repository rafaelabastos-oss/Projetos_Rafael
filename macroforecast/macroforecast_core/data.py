"""Séries de preço: estrutura comum, limpeza, validação e provedor de arquivos CSV.

Os provedores que usam a rede (yfinance, brapi) ficam em `providers_live.py`.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import UTC, date, datetime
from pathlib import Path
from typing import Protocol

import numpy as np
import pandas as pd

from .b3calendar import trading_days_between
from .config import MIN_OBSERVATIONS, STALE_AFTER_TRADING_DAYS
from .errors import DataSourceError, InsufficientDataError, StaleDataError


@dataclass(frozen=True)
class PriceHistory:
    """Histórico diário de um ativo.

    `close` é a cotação de fechamento (ajustada por desdobramentos, sem proventos): é o preço
    que o usuário vê. `adj_close` também desconta proventos (retorno total) e é a série usada
    para estimar a volatilidade, porque não tem os saltos artificiais das datas ex-proventos.
    """

    ticker: str
    close: pd.Series
    adj_close: pd.Series
    source: str
    retrieved_at: datetime = field(default_factory=lambda: datetime.now(UTC))

    def __post_init__(self) -> None:
        close = clean_series(self.close)
        adj = clean_series(self.adj_close).reindex(close.index)
        # Sem ajuste disponível num dia: usa a cotação (proventos ficam fora daquele dia).
        adj = adj.fillna(close)
        object.__setattr__(self, "close", close)
        object.__setattr__(self, "adj_close", adj)

    @property
    def n_obs(self) -> int:
        return len(self.close)

    @property
    def last_date(self) -> date:
        d: date = pd.Timestamp(self.close.index[-1]).date()
        return d

    @property
    def last_price(self) -> float:
        return float(self.close.iloc[-1])

    def log_returns(self, adjusted: bool = True) -> pd.Series:
        s = self.adj_close if adjusted else self.close
        out: pd.Series = np.log(s / s.shift(1)).dropna()  # type: ignore[attr-defined]
        return out

    def dividend_yield_daily(self) -> float:
        """Rendimento diário médio de proventos (em log), pela diferença entre as séries.

        q = [ln(Adj_T/Adj_0) − ln(P_T/P_0)] / n. Fica em zero se a fonte não ajusta proventos.
        """
        n = self.n_obs - 1
        if n <= 0:
            return 0.0
        growth_adj = np.log(self.adj_close.iloc[-1] / self.adj_close.iloc[0])
        growth_px = np.log(self.close.iloc[-1] / self.close.iloc[0])
        return max(0.0, float((growth_adj - growth_px) / n))

    def tail(self, n: int) -> PriceHistory:
        return PriceHistory(
            self.ticker,
            self.close.iloc[-n:],
            self.adj_close.iloc[-n:],
            self.source,
            self.retrieved_at,
        )

    def until(self, position: int) -> PriceHistory:
        """Histórico até a posição `position` (inclusive), para backtest sem olhar o futuro."""
        return PriceHistory(
            self.ticker,
            self.close.iloc[: position + 1],
            self.adj_close.iloc[: position + 1],
            self.source,
            self.retrieved_at,
        )


class PriceProvider(Protocol):
    name: str

    def history(self, ticker: str, start: date, end: date) -> PriceHistory: ...


def clean_series(s: pd.Series) -> pd.Series:
    """Remove NaN, zeros, negativos e datas duplicadas; índice diário, sem fuso, ordenado."""
    if isinstance(s, pd.DataFrame):
        if s.shape[1] != 1:
            raise DataSourceError("Esperava uma única coluna de preços.")
        s = s.iloc[:, 0]
    values = pd.to_numeric(s, errors="coerce")
    idx = pd.DatetimeIndex(pd.to_datetime(values.index))
    if idx.tz is not None:
        idx = idx.tz_localize(None)
    out = pd.Series(values.to_numpy(dtype=float), index=idx.normalize(), name="price")
    out = out[np.isfinite(out.to_numpy()) & (out.to_numpy() > 0)]
    out = out[~out.index.duplicated(keep="last")].sort_index()
    return out


def validate_history(
    history: PriceHistory, min_obs: int = MIN_OBSERVATIONS, today: date | None = None
) -> None:
    """Garante histórico longo o bastante e negociação recente."""
    if history.n_obs < min_obs:
        raise InsufficientDataError(
            f"{history.ticker}: {history.n_obs} pregões disponíveis; o modelo precisa de pelo "
            f"menos {min_obs} (cerca de 2 anos)."
        )
    ref = today or date.today()
    gap = trading_days_between(history.last_date, ref)
    if gap > STALE_AFTER_TRADING_DAYS:
        raise StaleDataError(
            f"{history.ticker}: último pregão em {history.last_date:%d/%m/%Y} "
            f"({gap} pregões atrás). O ativo pode ter deixado de ser negociado."
        )


class CsvProvider:
    """Lê `<pasta>/<TICKER>.csv` com colunas date, close e (opcional) adj_close.

    Usado nos testes e em demonstrações offline.
    """

    name = "csv"

    def __init__(self, folder: str | Path) -> None:
        self.folder = Path(folder)

    def history(self, ticker: str, start: date, end: date) -> PriceHistory:
        path = self.folder / f"{ticker}.csv"
        if not path.exists():
            raise DataSourceError(f"Arquivo {path.name} não encontrado.")
        df = pd.read_csv(path, parse_dates=["date"]).set_index("date")
        df = df.loc[(df.index >= pd.Timestamp(start)) & (df.index <= pd.Timestamp(end))]
        adj = df["adj_close"] if "adj_close" in df.columns else df["close"]
        return PriceHistory(ticker, df["close"], adj, source=f"csv:{path.name}")

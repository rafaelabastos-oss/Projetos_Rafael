import json
from datetime import date
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
import pytest
import requests

from macroforecast_core.errors import DataSourceError
from macroforecast_core.providers_live import (
    BrapiProvider,
    YFinanceProvider,
    normalize_yfinance_frame,
    provider_from_env,
)

FIX = Path(__file__).parent / "fixtures"


def _yf_frame(tickers: list[str], multi: bool) -> pd.DataFrame:
    idx = pd.to_datetime(["2026-12-01", "2026-12-02", "2026-12-03"])
    data = {}
    for k, t in enumerate(tickers):
        base = 10.0 * (k + 1)
        data[("Close", t)] = [base, base + 1, base + 2]
        data[("Adj Close", t)] = [base - 1, base, base + 1]
    df = pd.DataFrame(data, index=idx)
    df.columns = pd.MultiIndex.from_tuples(df.columns, names=["Price", "Ticker"])
    if not multi:
        df.columns = df.columns.get_level_values(0)
    return df


def test_normalize_multiindex_single_ticker() -> None:
    close, adj = normalize_yfinance_frame(_yf_frame(["PETR4.SA"], True), "PETR4.SA")
    assert isinstance(close, pd.Series) and list(close) == [10.0, 11.0, 12.0]
    assert list(adj) == [9.0, 10.0, 11.0]


def test_normalize_multiindex_picks_right_ticker() -> None:
    df = _yf_frame(["PETR4.SA", "VALE3.SA"], True)
    close, adj = normalize_yfinance_frame(df, "VALE3.SA")
    assert list(close) == [20.0, 21.0, 22.0] and list(adj) == [19.0, 20.0, 21.0]


def test_normalize_flat_and_missing_adj() -> None:
    df = _yf_frame(["PETR4.SA"], False).drop(columns=["Adj Close"])
    close, adj = normalize_yfinance_frame(df, "PETR4.SA")
    assert list(close) == list(adj)


def test_normalize_errors() -> None:
    with pytest.raises(DataSourceError):
        normalize_yfinance_frame(pd.DataFrame(), "X.SA")
    with pytest.raises(DataSourceError):
        normalize_yfinance_frame(pd.DataFrame({"Open": [1.0]}), "X.SA")


def test_yfinance_provider_uses_download(monkeypatch: pytest.MonkeyPatch) -> None:
    import yfinance as yf

    calls: dict[str, Any] = {}

    def fake_download(ticker: str, **kw: Any) -> pd.DataFrame:
        calls.update(kw, ticker=ticker)
        return _yf_frame([ticker], True)

    monkeypatch.setattr(yf, "download", fake_download)
    h = YFinanceProvider().history("PETR4.SA", date(2026, 1, 1), date(2026, 12, 3))
    assert h.n_obs == 3 and calls["auto_adjust"] is False and calls["end"] == "2026-12-04"

    def boom(*a: Any, **k: Any) -> pd.DataFrame:
        raise RuntimeError("rede")

    monkeypatch.setattr(yf, "download", boom)
    with pytest.raises(DataSourceError):
        YFinanceProvider().history("PETR4.SA", date(2026, 1, 1), date(2026, 12, 3))


class _Resp:
    def __init__(self, payload: Any, status: int = 200) -> None:
        self.payload, self.status_code = payload, status

    def raise_for_status(self) -> None:
        if self.status_code >= 400:
            raise requests.HTTPError(f"{self.status_code}")

    def json(self) -> Any:
        return self.payload


class _Session:
    def __init__(self, resp: _Resp) -> None:
        self.resp, self.calls = resp, []  # type: list[dict[str, Any]]

    def get(self, url: str, **kw: Any) -> _Resp:
        self.calls.append({"url": url, **kw})
        return self.resp


def test_brapi_parse_fixture() -> None:
    payload = json.loads((FIX / "brapi_payload.json").read_text())
    h = BrapiProvider.parse(payload, "PETR4.SA")
    assert h.n_obs == 4
    assert h.close.index[0] == pd.Timestamp("2026-12-01")
    np.testing.assert_allclose(h.adj_close.to_numpy(), [37.20, 37.64, 37.12, 38.08])
    with pytest.raises(DataSourceError):
        BrapiProvider.parse({"results": []}, "PETR4.SA")
    with pytest.raises(DataSourceError):
        BrapiProvider.parse({"results": [{"historicalDataPrice": []}]}, "PETR4.SA")


def test_brapi_history_sends_token_and_filters() -> None:
    payload = json.loads((FIX / "brapi_payload.json").read_text())
    sess = _Session(_Resp(payload))
    p = BrapiProvider(token="tk", session=sess)  # type: ignore[arg-type]
    h = p.history("PETR4.SA", date(2026, 12, 2), date(2026, 12, 3))
    assert h.n_obs == 2
    call = sess.calls[0]
    assert call["url"].endswith("/quote/PETR4")
    assert call["headers"]["Authorization"] == "Bearer tk"
    assert call["params"]["range"] == "1y"


def test_brapi_errors(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("BRAPI_TOKEN", raising=False)
    with pytest.raises(DataSourceError, match="BRAPI_TOKEN"):
        BrapiProvider().history("PETR4.SA", date(2026, 1, 1), date(2026, 12, 3))
    bad = BrapiProvider(token="x", session=_Session(_Resp({}, 500)))  # type: ignore[arg-type]
    with pytest.raises(DataSourceError):
        bad.history("PETR4.SA", date(2026, 1, 1), date(2026, 12, 3))
    assert BrapiProvider._range_for(date(2016, 1, 1), date(2026, 1, 1)) == "max"
    assert BrapiProvider._range_for(date(2023, 1, 1), date(2026, 1, 1)) == "5y"


def test_provider_from_env(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("MF_PRICE_PROVIDER", "brapi")
    assert isinstance(provider_from_env(), BrapiProvider)
    monkeypatch.setenv("MF_PRICE_PROVIDER", "yfinance")
    assert isinstance(provider_from_env(), YFinanceProvider)

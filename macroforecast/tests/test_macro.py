from datetime import date
from typing import Any
from urllib.parse import unquote

import numpy as np
import pandas as pd
import pytest
import requests

from macroforecast_core.errors import DataSourceError
from macroforecast_core.macro import (
    MACRO_DRIFT_SHIFT,
    MacroData,
    annual_to_daily_log,
    fetch_focus_annual,
    fetch_sgs,
    focus_query_url,
    load_macro,
    macro_context,
)


class _Resp:
    def __init__(self, payload: Any, status: int = 200) -> None:
        self.payload, self.status_code = payload, status

    def raise_for_status(self) -> None:
        if self.status_code >= 400:
            raise requests.HTTPError(str(self.status_code))

    def json(self) -> Any:
        return self.payload


class FakeBCB:
    """Responde como o SGS e o Focus, sem rede."""

    def __init__(self, fail_focus: bool = False) -> None:
        self.calls: list[tuple[str, dict[str, Any] | None]] = []
        self.fail_focus = fail_focus

    def get(self, url: str, params: dict[str, Any] | None = None, **kw: Any) -> _Resp:
        self.calls.append((url, params))
        if "olinda" in url:
            if self.fail_focus:
                return _Resp({}, 400)
            ind = unquote(url).split("Indicador eq '")[1].split("'")[0]
            return _Resp(
                {
                    "value": [
                        {
                            "Indicador": ind,
                            "Data": "2026-12-04",
                            "DataReferencia": "2027",
                            "Mediana": 5.0,
                        }
                    ]
                }
            )
        code = int(url.split("bcdata.sgs.")[1].split("/")[0])
        assert params is not None
        start = pd.to_datetime(params["dataInicial"], format="%d/%m/%Y")
        end = pd.to_datetime(params["dataFinal"], format="%d/%m/%Y")
        freq = "MS" if code == 433 else "B"
        idx = pd.date_range(start, end, freq=freq)
        val = {432: 15.0, 433: 0.4, 1: 5.5}[code]
        return _Resp([{"data": d.strftime("%d/%m/%Y"), "valor": str(val)} for d in idx])


def test_sgs_splits_in_blocks_of_ten_years() -> None:
    s = FakeBCB()
    out = fetch_sgs(1, date(2000, 1, 1), date(2026, 12, 4), session=s)  # type: ignore[arg-type]
    assert len(s.calls) == 6  # blocos de 5 anos
    assert out.index.is_monotonic_increasing and not out.index.duplicated().any()
    assert out.index[0] == pd.Timestamp("2000-01-03")


def test_sgs_errors() -> None:
    class Empty:
        def get(self, *a: Any, **k: Any) -> _Resp:
            return _Resp([])

    class Down:
        def get(self, *a: Any, **k: Any) -> _Resp:
            return _Resp([], 503)

    with pytest.raises(DataSourceError):
        fetch_sgs(1, date(2026, 1, 1), date(2026, 2, 1), session=Empty())  # type: ignore[arg-type]
    with pytest.raises(DataSourceError):
        fetch_sgs(1, date(2026, 1, 1), date(2026, 2, 1), session=Down(), backoff=0)  # type: ignore[arg-type]


def test_sgs_retries_transient_errors() -> None:
    class Flaky(FakeBCB):
        def __init__(self) -> None:
            super().__init__()
            self.n = 0

        def get(self, url: str, params: dict[str, Any] | None = None, **kw: Any) -> _Resp:
            self.n += 1
            return _Resp([], 502) if self.n == 1 else super().get(url, params, **kw)

    out = fetch_sgs(432, date(2026, 1, 1), date(2026, 2, 1), session=Flaky(), backoff=0)  # type: ignore[arg-type]
    assert len(out) > 10


def test_focus_url_uses_percent20() -> None:
    url = focus_query_url("Câmbio", 2027)
    assert "+" not in url and "%20eq%20" in url and "DataReferencia%20eq%20'2027'" in url


def test_focus_fetch_and_failure() -> None:
    out = fetch_focus_annual(2027, session=FakeBCB())  # type: ignore[arg-type]
    assert set(out) == {"IPCA", "PIB Total", "Selic", "Câmbio"} and out["IPCA"]["mediana"] == 5.0
    failing = FakeBCB(fail_focus=True)
    assert fetch_focus_annual(2027, session=failing, backoff=0) == {}  # type: ignore[arg-type]


def _series(values: list[float], start: str, freq: str) -> pd.Series:
    return pd.Series(values, index=pd.date_range(start, periods=len(values), freq=freq))


def test_macro_context_rules() -> None:
    selic_falling = _series([14.0] * 60 + [13.0] * 3, "2026-06-01", "B")
    ipca_low = _series([0.3] * 6, "2026-06-01", "MS")
    cambio_calm = _series(list(5.5 + np.zeros(40)), "2026-10-01", "B")
    pts, label = macro_context(selic_falling, ipca_low, cambio_calm, date(2026, 12, 1))
    assert pts == 2 and label == "Muito favorável"
    selic_rising = _series([10.0] * 60 + [11.0] * 3, "2026-06-01", "B")
    ipca_high = _series([0.9] * 6, "2026-06-01", "MS")
    cambio_wild = _series(list(5.5 + np.linspace(-1, 1, 40)), "2026-10-01", "B")
    pts, _ = macro_context(selic_rising, ipca_high, cambio_wild, date(2026, 12, 1))
    assert pts == -2


def test_load_macro_and_snapshot() -> None:
    m = load_macro(date(2025, 1, 1), date(2026, 12, 4), session=FakeBCB())  # type: ignore[arg-type]
    assert isinstance(m, MacroData)
    assert m.selic_at(date(2026, 12, 4)) == pytest.approx(0.15)
    assert m.selic_at(date(1990, 1, 1)) is None
    assert set(m.focus) == {"2026", "2027"}
    snap = m.snapshot(date(2026, 12, 4))
    assert snap["selic_meta_pct"] == 15.0
    assert snap["ipca_12m_pct"] == pytest.approx((1.004**12 - 1) * 100, abs=0.01)
    assert snap["contexto_pontos"] in MACRO_DRIFT_SHIFT
    assert m.experimental_shift(date(2026, 12, 4)) == MACRO_DRIFT_SHIFT[snap["contexto_pontos"]]
    m2 = load_macro(date(2026, 1, 1), date(2026, 12, 4), with_focus=False, session=FakeBCB())  # type: ignore[arg-type]
    assert m2.focus == {}


def test_annual_to_daily() -> None:
    assert annual_to_daily_log(0.10) * 252 == pytest.approx(np.log(1.1))

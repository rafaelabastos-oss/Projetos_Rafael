"""Dados do Banco Central (SGS e Focus) e o ajuste macro EXPERIMENTAL.

Séries SGS: 432 = meta Selic (% a.a.); 433 = IPCA (% ao mês); 1 = dólar comercial (venda).
A API do SGS limita consultas de séries diárias a janelas de até 10 anos; as consultas aqui
são feitas em blocos de no máximo 10 anos, sempre com dataInicial e dataFinal.

O ajuste macro reproduz as regras do código original (pontuação por tendência da Selic,
IPCA médio e estabilidade do câmbio) e as converte num deslocamento do drift igual ao centro
dos ajustes Otimista/Pessimista originais. Fica DESLIGADO por padrão; ver docs/validacao_modelo.md.
"""

from __future__ import annotations

import logging
import math
import time
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, timedelta
from typing import Any
from urllib.parse import quote, urlencode

import numpy as np
import pandas as pd
import requests

from .errors import DataSourceError

log = logging.getLogger(__name__)

SGS_URL = "https://api.bcb.gov.br/dados/serie/bcdata.sgs.{code}/dados"
FOCUS_URL = (
    "https://olinda.bcb.gov.br/olinda/servico/Expectativas/versao/v1/odata/"
    "ExpectativasMercadoAnuais"
)
SERIES = {"selic_meta": 432, "ipca_mensal": 433, "cambio_usd": 1}

#: Pontos de contexto → deslocamento diário do drift (centro dos ajustes originais).
MACRO_DRIFT_SHIFT = {2: 0.0001, 1: 0.00005, 0: 0.0, -1: -0.00005, -2: -0.0001}
MACRO_LABELS = {
    2: "Muito favorável",
    1: "Favorável",
    0: "Neutro",
    -1: "Desfavorável",
    -2: "Muito desfavorável",
}


#: Tamanho do bloco de datas por consulta ao SGS (o limite do BCB é 10 anos; blocos menores
#: respondem mais rápido e falham menos).
SGS_BLOCK_DAYS = 1826


def _get_json(
    sess: requests.Session,
    url: str,
    params: dict[str, str] | None,
    timeout: float,
    retries: int,
    backoff: float,
) -> Any:
    """GET com novas tentativas para erros transitórios (o SGS às vezes devolve 502)."""
    last: Exception | None = None
    for attempt in range(retries):
        try:
            resp = sess.get(url, params=params, timeout=timeout)
            resp.raise_for_status()
            return resp.json()
        except (requests.RequestException, ValueError) as exc:
            last = exc
            if attempt + 1 < retries:
                time.sleep(backoff * 2**attempt)
    assert last is not None
    raise last


def fetch_sgs(
    code: int,
    start: date,
    end: date,
    session: requests.Session | None = None,
    timeout: float = 30.0,
    retries: int = 3,
    backoff: float = 1.0,
) -> pd.Series:
    """Série do SGS entre `start` e `end`, em blocos de até 5 anos, com novas tentativas."""
    sess = session or requests.Session()
    parts: list[pd.Series] = []
    block_start = start
    while block_start <= end:
        block_end = min(end, block_start + timedelta(days=SGS_BLOCK_DAYS))
        params = {
            "formato": "json",
            "dataInicial": f"{block_start:%d/%m/%Y}",
            "dataFinal": f"{block_end:%d/%m/%Y}",
        }
        try:
            rows = _get_json(sess, SGS_URL.format(code=code), params, timeout, retries, backoff)
        except (requests.RequestException, ValueError) as exc:
            raise DataSourceError(
                f"SGS {code}: falha ao consultar o Banco Central ({exc})."
            ) from exc
        if rows:
            df = pd.DataFrame(rows)
            idx = pd.to_datetime(df["data"], format="%d/%m/%Y")
            parts.append(
                pd.Series(pd.to_numeric(df["valor"], errors="coerce").to_numpy(), index=idx)
            )
        block_start = block_end + timedelta(days=1)
    if not parts:
        raise DataSourceError(f"SGS {code}: sem dados no período.")
    s = pd.concat(parts).dropna()
    out: pd.Series = s[~s.index.duplicated(keep="last")].sort_index()
    return out


def focus_query_url(indicator: str, year: int) -> str:
    """URL OData do Focus. O Olinda exige espaço como %20 (com '+' a consulta dá erro 400)."""
    params = {
        "$format": "json",
        "$top": "1",
        "$orderby": "Data desc",
        "$filter": f"Indicador eq '{indicator}' and DataReferencia eq '{year}'",
        "$select": "Data,Indicador,DataReferencia,Mediana",
    }
    return FOCUS_URL + "?" + urlencode(params, quote_via=quote, safe="$,'")


def fetch_focus_annual(
    year: int,
    indicators: tuple[str, ...] = ("IPCA", "PIB Total", "Selic", "Câmbio"),
    session: requests.Session | None = None,
    timeout: float = 15.0,
    retries: int = 2,
    backoff: float = 1.0,
) -> dict[str, dict[str, Any]]:
    """Mediana mais recente do Focus para cada indicador no ano de referência."""
    sess = session or requests.Session()
    out: dict[str, dict[str, Any]] = {}
    for ind in indicators:
        try:
            vals = _get_json(sess, focus_query_url(ind, year), None, timeout, retries, backoff)
            vals = vals.get("value") or []
        except (requests.RequestException, ValueError) as exc:
            log.warning("Focus %s: %s", ind, exc)
            continue
        if vals:
            out[ind] = {"mediana": float(vals[0]["Mediana"]), "data": vals[0]["Data"], "ano": year}
    return out


def macro_context(
    selic: pd.Series, ipca: pd.Series, cambio: pd.Series, as_of: date
) -> tuple[int, str]:
    """Pontuação de contexto (−3 a +3, limitada a ±2) com dados até `as_of`.

    Regras do código original: Selic recente (3 últimas obs.) abaixo da média dos 6 meses
    anteriores soma 1 (acima, subtrai 1); IPCA mensal médio em 6 meses < 0,5% soma 1
    (> 0,7% subtrai 1); desvio-padrão do câmbio nas últimas 30 obs. < 0,10 soma 1 (> 0,20
    subtrai 1).
    """
    ts = pd.Timestamp(as_of)
    win = ts - pd.Timedelta(days=180)
    s = selic[(selic.index > win) & (selic.index <= ts)]
    i = ipca[(ipca.index > win) & (ipca.index <= ts)]
    c = cambio[cambio.index <= ts].tail(30)
    pts = 0
    if len(s) > 3:
        recent, before = s.tail(3).mean(), s.iloc[:-3].mean()
        pts += 1 if recent < before else (-1 if recent > before else 0)
    if len(i) > 0:
        m = float(i.mean())
        pts += 1 if m < 0.5 else (-1 if m > 0.7 else 0)
    if len(c) >= 30:
        sd = float(c.std())
        pts += 1 if sd < 0.10 else (-1 if sd > 0.20 else 0)
    pts = max(-2, min(2, pts))
    return pts, MACRO_LABELS[pts]


@dataclass(frozen=True)
class MacroData:
    """Séries macro baixadas uma vez; servem tanto ao painel quanto ao backtest."""

    selic: pd.Series
    ipca: pd.Series
    cambio: pd.Series
    focus: dict[str, dict[str, Any]] = field(default_factory=dict)
    retrieved_at: datetime = field(default_factory=lambda: datetime.now(UTC))

    def selic_at(self, d: date) -> float | None:
        s = self.selic[self.selic.index <= pd.Timestamp(d)]
        return None if s.empty else float(s.iloc[-1]) / 100.0

    def experimental_shift(self, d: date) -> float:
        pts, _ = macro_context(self.selic, self.ipca, self.cambio, d)
        return MACRO_DRIFT_SHIFT[pts]

    def snapshot(self, as_of: date | None = None) -> dict[str, Any]:
        d = as_of or date.today()
        pts, label = macro_context(self.selic, self.ipca, self.cambio, d)
        ipca_12 = self.ipca[self.ipca.index <= pd.Timestamp(d)].tail(12)
        acum = (float(np.prod(1 + ipca_12.to_numpy() / 100)) - 1) * 100 if len(ipca_12) else None
        cambio = self.cambio[self.cambio.index <= pd.Timestamp(d)]
        selic = self.selic_at(d)
        return {
            "selic_meta_pct": None if selic is None else round(selic * 100, 2),
            "ipca_12m_pct": None if acum is None else round(acum, 2),
            "ipca_ultimo_mes_pct": None if ipca_12.empty else round(float(ipca_12.iloc[-1]), 2),
            "cambio_usd": None if cambio.empty else round(float(cambio.iloc[-1]), 4),
            "data_cambio": None if cambio.empty else cambio.index[-1].date().isoformat(),
            "focus": self.focus,
            "contexto": label,
            "contexto_pontos": pts,
            "ajuste_experimental_anual": round(MACRO_DRIFT_SHIFT[pts] * 252, 4),
            "fonte": "Banco Central do Brasil (SGS e Focus)",
            "obtido_em": self.retrieved_at.isoformat(timespec="seconds"),
        }


def load_macro(
    start: date,
    end: date | None = None,
    with_focus: bool = True,
    session: requests.Session | None = None,
) -> MacroData:
    end = end or date.today()
    sess = session or requests.Session()
    selic = fetch_sgs(SERIES["selic_meta"], start, end, sess)
    ipca = fetch_sgs(SERIES["ipca_mensal"], start, end, sess)
    cambio = fetch_sgs(SERIES["cambio_usd"], start, end, sess)
    focus: dict[str, dict[str, Any]] = {}
    if with_focus:
        for year in (end.year, end.year + 1):
            vals = fetch_focus_annual(year, session=sess)
            if vals:
                focus[str(year)] = vals
    return MacroData(selic, ipca, cambio, focus)


def annual_to_daily_log(rate_annual: float) -> float:
    return math.log1p(rate_annual) / 252

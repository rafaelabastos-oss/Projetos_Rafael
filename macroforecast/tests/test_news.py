from pathlib import Path
from typing import Any

import pytest
import requests

from macroforecast_core import news
from macroforecast_core.errors import DataSourceError
from macroforecast_core.news import (
    analisar,
    eventos,
    normalizar,
    parse_google_news_rss,
    score_sentimento,
)

FIX = Path(__file__).parent / "fixtures"


def test_normalizar() -> None:
    assert normalizar("  Ação, LUCRO-recorde! ") == "acao lucro recorde"


def test_whole_words_only() -> None:
    """O original casava "alta" em "altamente", "cut" em "executivo", "up" em "grupo"."""
    assert score_sentimento("Grupo anuncia novo executivo altamente experiente") == 0.0
    assert score_sentimento("Ação cai") < 0
    assert score_sentimento("Caiu muito") < 0
    assert score_sentimento("Lucro recorde") == 1.0
    assert score_sentimento("Recuperação judicial") < 0


def test_eventos() -> None:
    ev = eventos("Petroleira anuncia aquisição e sofre greve")
    assert ev == {"crescimento": ["aquisição"], "ruptura": ["greve"]}


def test_parse_and_analyze_fixture() -> None:
    items = parse_google_news_rss((FIX / "google_news.xml").read_bytes())
    assert len(items) == 3
    assert items[0].fonte == "Jornal A" and items[0].titulo.endswith("trimestre")
    assert items[0].data is not None and items[1].data is None
    assert items[1].fonte == "Jornal B" and items[2].fonte == "Google News"
    r = analisar(items)
    assert r["disponivel"] and r["total"] == 3
    assert abs(r["deslocamento_diario"]) <= news.LIMITE_DESLOCAMENTO
    assert "crise corporativa" in r["eventos_ruptura"]
    assert len(r["principais"]) == 3


def test_analyze_empty_and_clip() -> None:
    assert analisar([])["disponivel"] is False
    titulo = "Lucro recorde com expansão, aquisição, contrato, aprovação e descoberta"
    many = [news.Noticia(titulo, "u", "f", None)] * 10
    assert analisar(many)["deslocamento_diario"] == pytest.approx(news.LIMITE_DESLOCAMENTO)


class _Resp:
    def __init__(self, content: bytes, ok: bool = True) -> None:
        self.content, self.ok = content, ok

    def raise_for_status(self) -> None:
        if not self.ok:
            raise requests.HTTPError("503")


def test_buscar_google_news_single_request() -> None:
    calls: list[str] = []

    class S:
        def get(self, url: str, **kw: Any) -> _Resp:
            calls.append(url)
            return _Resp((FIX / "google_news.xml").read_bytes())

    out = news.buscar_google_news("Petrobras", session=S())  # type: ignore[arg-type]
    assert len(out) == 3 and len(calls) == 1 and "Petrobras" in calls[0]

    class Bad:
        def get(self, url: str, **kw: Any) -> _Resp:
            return _Resp(b"", ok=False)

    with pytest.raises(DataSourceError):
        news.buscar_google_news("X", session=Bad())  # type: ignore[arg-type]

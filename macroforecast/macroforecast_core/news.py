"""Sentimento de notícias (EXPERIMENTAL, desligado por padrão).

Não há arquivo histórico de notícias para validar esse ajuste por backtest; por isso ele fica
marcado como experimental na interface e nunca é ligado por padrão.

Mudanças em relação ao original:
- busca por PALAVRA INTEIRA (o original procurava trechos de texto: "up" casava com "grupo",
  "alta" com "altamente", "cut" com "executivo");
- uma única consulta por ativo, feita pelo backend uma vez por dia (o original disparava
  dezenas de consultas sequenciais ao Google News a cada análise);
- o ajuste vira um deslocamento do drift com o mesmo limite do original.
"""

from __future__ import annotations

import re
import unicodedata
import urllib.parse
import xml.etree.ElementTree as ET
from dataclasses import dataclass
from datetime import datetime
from email.utils import parsedate_to_datetime
from typing import Any

import requests

from .errors import DataSourceError

AJUSTE_MAXIMO = 0.0005
PESO_SENTIMENTO = 0.7
PESO_EVENTOS = 0.3
LIMITE_DESLOCAMENTO = 0.0004

POSITIVAS: dict[str, int] = {
    "recorde": 3,
    "disparada": 3,
    "salto": 3,
    "extraordinario": 3,
    "excepcional": 3,
    "lucro": 2,
    "lucros": 2,
    "ganho": 2,
    "ganhos": 2,
    "expansao": 2,
    "valorizacao": 2,
    "crescimento": 2,
    "aumento": 2,
    "aprovacao": 2,
    "descoberta": 2,
    "inovacao": 2,
    "dividendo": 2,
    "dividendos": 2,
    "cresce": 1,
    "cresceu": 1,
    "aumentou": 1,
    "expandiu": 1,
    "investiu": 1,
    "receita": 1,
    "receitas": 1,
    "valorizou": 1,
    "subiu": 1,
    "sobe": 1,
    "positivo": 1,
    "otimista": 1,
    "otimismo": 1,
    "confianca": 1,
    "recuperacao": 1,
    "melhora": 1,
    "melhorou": 1,
    "forte": 1,
    "robusto": 1,
    "solido": 1,
    "favoravel": 1,
    "sucesso": 1,
    "avanco": 1,
    "avancou": 1,
    "aprovado": 1,
    "autorizado": 1,
}
NEGATIVAS: dict[str, int] = {
    "falencia": 5,
    "recuperacao judicial": 5,
    "insolvencia": 5,
    "colapso": 5,
    "fraude": 4,
    "corrupcao": 4,
    "escandalo": 4,
    "calote": 4,
    "inadimplencia": 4,
    "suspensao": 4,
    "suspendeu": 4,
    "prejuizo": 3,
    "prejuizos": 3,
    "perda": 3,
    "perdas": 3,
    "perdeu": 3,
    "deficit": 3,
    "crise": 3,
    "endividamento": 3,
    "investigacao": 3,
    "investigado": 3,
    "investigada": 3,
    "multa": 3,
    "multas": 3,
    "demissoes": 3,
    "recessao": 3,
    "declinio": 3,
    "deterioracao": 3,
    "queda": 2,
    "caiu": 2,
    "cai": 2,
    "reducao": 2,
    "reduziu": 2,
    "risco": 2,
    "riscos": 2,
    "ameaca": 2,
    "desvalorizacao": 2,
    "pessimista": 2,
    "pessimismo": 2,
    "cancelamento": 2,
    "problema": 2,
    "problemas": 2,
    "dificuldade": 2,
    "dificuldades": 2,
    "corte": 2,
    "cortes": 2,
    "negativo": 1,
    "negativa": 1,
    "desfavoravel": 1,
    "fraco": 1,
    "fraca": 1,
    "vulneravel": 1,
}
EVENTOS_CRESCIMENTO: dict[str, tuple[str, ...]] = {
    "expansão": ("expansao", "expandir", "expande"),
    "aquisição": ("aquisicao", "adquire", "fusao"),
    "descoberta": ("descoberta", "nova reserva"),
    "contrato": ("contrato", "parceria", "acordo"),
    "aprovação": ("aprovacao", "licenca", "autorizacao"),
}
EVENTOS_RUPTURA: dict[str, tuple[str, ...]] = {
    "falência": ("falencia", "recuperacao judicial", "insolvencia"),
    "crise corporativa": ("fraude", "escandalo", "corrupcao", "calote"),
    "investigação": ("investigacao", "inquerito", "cpi"),
    "greve": ("greve", "paralisacao"),
    "intervenção em preços": ("politica de precos", "intervencao"),
}


def normalizar(texto: str) -> str:
    """Minúsculas, sem acentos e sem pontuação; espaços simples."""
    t = unicodedata.normalize("NFD", texto.lower())
    t = "".join(ch for ch in t if unicodedata.category(ch) != "Mn")
    t = re.sub(r"[^a-z0-9 ]+", " ", t)
    return " ".join(t.split())


def _conta(texto_norm: str, termos: dict[str, int]) -> int:
    padded = f" {texto_norm} "
    return sum(peso for termo, peso in termos.items() if f" {termo} " in padded)


def score_sentimento(texto: str) -> float:
    """Score de −1 a +1 pelo léxico, contando só palavras inteiras."""
    t = normalizar(texto)
    pos, neg = _conta(t, POSITIVAS), _conta(t, NEGATIVAS)
    return 0.0 if pos + neg == 0 else (pos - neg) / (pos + neg)


def eventos(texto: str) -> dict[str, list[str]]:
    padded = f" {normalizar(texto)} "
    return {
        "crescimento": [
            k for k, v in EVENTOS_CRESCIMENTO.items() if any(f" {w} " in padded for w in v)
        ],
        "ruptura": [k for k, v in EVENTOS_RUPTURA.items() if any(f" {w} " in padded for w in v)],
    }


@dataclass(frozen=True)
class Noticia:
    titulo: str
    url: str
    fonte: str
    data: datetime | None


def analisar(noticias: list[Noticia]) -> dict[str, Any]:
    """Agrega sentimento e eventos e calcula o deslocamento experimental do drift."""
    if not noticias:
        return {"disponivel": False, "total": 0, "deslocamento_diario": 0.0}
    scores = [score_sentimento(n.titulo) for n in noticias]
    cres: set[str] = set()
    rup: set[str] = set()
    for n in noticias:
        ev = eventos(n.titulo)
        cres.update(ev["crescimento"])
        rup.update(ev["ruptura"])
    media = sum(scores) / len(scores)
    balanco = (len(cres) - len(rup)) / max(10, len(noticias))
    desloc = media * AJUSTE_MAXIMO * PESO_SENTIMENTO + balanco * AJUSTE_MAXIMO * PESO_EVENTOS
    desloc = max(-LIMITE_DESLOCAMENTO, min(LIMITE_DESLOCAMENTO, desloc))
    datas = [None if n.data is None else n.data.isoformat() for n in noticias]
    ordem = sorted(range(len(noticias)), key=lambda i: abs(scores[i]), reverse=True)[:5]
    return {
        "disponivel": True,
        "total": len(noticias),
        "score_medio": round(media, 3),
        "positivas": sum(s > 0.3 for s in scores),
        "negativas": sum(s < -0.3 for s in scores),
        "eventos_crescimento": sorted(cres),
        "eventos_ruptura": sorted(rup),
        "deslocamento_diario": desloc,
        "principais": [
            {
                "titulo": noticias[i].titulo,
                "url": noticias[i].url,
                "fonte": noticias[i].fonte,
                "score": round(scores[i], 2),
                "data": datas[i],
            }
            for i in ordem
        ],
    }


def parse_google_news_rss(xml_bytes: bytes, max_items: int = 50) -> list[Noticia]:
    root = ET.fromstring(xml_bytes)
    out: list[Noticia] = []
    for item in root.findall(".//item")[:max_items]:
        titulo = (item.findtext("title") or "").strip()
        url = (item.findtext("link") or "").strip()
        if not titulo or not url:
            continue
        fonte = (item.findtext("source") or "").strip()
        if not fonte and " - " in titulo:
            titulo, fonte = titulo.rsplit(" - ", 1)
        pub = item.findtext("pubDate")
        try:
            data = parsedate_to_datetime(pub) if pub else None
        except (TypeError, ValueError):
            data = None
        out.append(Noticia(titulo, url, fonte or "Google News", data))
    return out


def buscar_google_news(
    consulta: str, max_items: int = 50, session: requests.Session | None = None
) -> list[Noticia]:
    """UMA consulta ao RSS do Google News. Uso em produção depende dos termos de uso."""
    q = urllib.parse.quote(f"{consulta} ações")
    url = f"https://news.google.com/rss/search?q={q}&hl=pt-BR&gl=BR&ceid=BR:pt-419"
    sess = session or requests.Session()
    try:
        resp = sess.get(url, timeout=15, headers={"User-Agent": "MacroForecast/1.0"})
        resp.raise_for_status()
    except requests.RequestException as exc:
        raise DataSourceError(f"Notícias indisponíveis ({exc}).") from exc
    return parse_google_news_rss(resp.content, max_items)

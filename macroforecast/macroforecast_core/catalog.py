"""Catálogo de ativos (gerado e validado por `scripts/build_catalog.py`)."""

from __future__ import annotations

import json
import unicodedata
from dataclasses import dataclass
from functools import lru_cache
from importlib import resources
from typing import Literal

Categoria = Literal["acao", "fii", "etf", "bdr"]
CATEGORIAS: dict[str, str] = {
    "acao": "Ações",
    "fii": "Fundos Imobiliários",
    "etf": "ETFs",
    "bdr": "BDRs",
}


@dataclass(frozen=True)
class Ativo:
    ticker: str
    nome: str
    categoria: Categoria
    ultimo_pregao: str | None = None

    @property
    def codigo(self) -> str:
        return self.ticker.removesuffix(".SA")


def _fold(s: str) -> str:
    s = unicodedata.normalize("NFD", s.lower())
    return "".join(ch for ch in s if unicodedata.category(ch) != "Mn")


@lru_cache(maxsize=1)
def load_catalog() -> tuple[Ativo, ...]:
    raw = resources.files("macroforecast_core").joinpath("data/catalog.json").read_text("utf-8")
    data = json.loads(raw)
    return tuple(
        Ativo(a["ticker"], a["nome"], a["categoria"], a.get("ultimo_pregao"))
        for a in data["ativos"]
    )


def catalog_metadata() -> dict[str, str | int]:
    raw = resources.files("macroforecast_core").joinpath("data/catalog.json").read_text("utf-8")
    data = json.loads(raw)
    return {"gerado_em": data["gerado_em"], "fonte": data["fonte"], "total": len(data["ativos"])}


def find(ticker: str) -> Ativo | None:
    t = ticker.upper()
    if not t.endswith(".SA"):
        t += ".SA"
    return next((a for a in load_catalog() if a.ticker == t), None)


def search(query: str = "", categoria: str | None = None, limit: int = 30) -> list[Ativo]:
    """Busca por código ou nome, sem diferenciar acentos e maiúsculas."""
    q = _fold(query.strip())
    items = [a for a in load_catalog() if categoria is None or a.categoria == categoria]
    if not q:
        return items[:limit]
    starts = [a for a in items if _fold(a.codigo).startswith(q)]
    contains = [
        a for a in items if a not in starts and (q in _fold(a.nome) or q in _fold(a.codigo))
    ]
    return (starts + contains)[:limit]

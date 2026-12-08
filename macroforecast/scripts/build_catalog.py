"""Valida a lista inicial de ativos e grava macroforecast_core/data/catalog.json.

Uso:  python scripts/build_catalog.py [--provider yfinance] [--max-age 10]

Um ativo entra no catálogo se teve pregão nos últimos `--max-age` pregões. O relatório lista
quem saiu, para conferência. Rode periodicamente (ex.: uma vez por mês).
"""

from __future__ import annotations

import argparse
import json
import sys
from datetime import UTC, date, datetime, timedelta
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from macroforecast_core.b3calendar import trading_days_between  # noqa: E402
from macroforecast_core.providers_live import _pick_column  # noqa: E402


def last_trade_dates_yfinance(tickers: list[str]) -> dict[str, date | None]:
    import yfinance as yf

    start = (date.today() - timedelta(days=40)).isoformat()
    out: dict[str, date | None] = {}
    for i in range(0, len(tickers), 50):
        chunk = tickers[i : i + 50]
        df = yf.download(
            chunk, start=start, auto_adjust=False, progress=False, threads=True, group_by="column"
        )
        for t in chunk:
            col = _pick_column(df, "Close", t) if not df.empty else None
            s = None if col is None else pd.to_numeric(col, errors="coerce").dropna()
            out[t] = None if s is None or s.empty else s.index[-1].date()
    return out


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--seed", default=str(ROOT / "scripts" / "catalog_seed.json"))
    ap.add_argument("--out", default=str(ROOT / "macroforecast_core" / "data" / "catalog.json"))
    ap.add_argument("--max-age", type=int, default=10)
    args = ap.parse_args()

    seed = json.loads(Path(args.seed).read_text("utf-8"))
    dates = last_trade_dates_yfinance([a["ticker"] for a in seed])
    today = date.today()
    keep, dropped = [], []
    for a in seed:
        d = dates.get(a["ticker"])
        if d is not None and trading_days_between(d, today) <= args.max_age:
            keep.append({**a, "ultimo_pregao": d.isoformat()})
        else:
            dropped.append((a["ticker"], a["nome"], None if d is None else d.isoformat()))
    order = {"acao": 0, "fii": 1, "etf": 2, "bdr": 3}
    keep.sort(key=lambda a: (order[a["categoria"]], a["ticker"]))
    payload = {
        "gerado_em": datetime.now(UTC).isoformat(timespec="seconds"),
        "fonte": "validação por cotação recente (Yahoo Finance)",
        "ativos": keep,
    }
    Path(args.out).write_text(json.dumps(payload, ensure_ascii=False, indent=1), "utf-8")
    print(f"Mantidos: {len(keep)}  Removidos: {len(dropped)}")
    for t, n, d in dropped:
        print(f"  REMOVIDO {t:12s} {n:35s} último pregão: {d or 'sem dados'}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

"""Validação com dados reais: modelo original x modelo novo x referências.

Uso:  python scripts/validar_modelo.py [--refresh] [--workers 4]

- Baixa 10 anos de preços (Yahoo Finance, só desenvolvimento) e guarda em out/dados/*.csv;
  rodadas seguintes usam o cache (--refresh baixa de novo).
- Backtest com origem móvel, alvos SEM sobreposição (passo = horizonte), modelo reestimado a
  cada origem só com dados anteriores.
- Gera docs/validacao_resultados.json e as tabelas de docs/validacao_modelo.md.

O "modelo original" é reproduzido aqui como estava em legacy/monte_carlo_garch_original.py:
GARCH(1,1) normal sobre o fechamento AJUSTADO, uma única sequência de variâncias esperadas
para todas as trajetórias, ν da t estimado pela curtose e o termo −0,5σ² aplicado sobre uma
média que já era de log-retornos.
"""

from __future__ import annotations

import argparse
import importlib.util
import json
import math
import os
import platform
import sys
import time
import tracemalloc
from concurrent.futures import ProcessPoolExecutor
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import Any

os.environ.setdefault("OMP_NUM_THREADS", "1")
os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")

import numpy as np
import pandas as pd
from scipy import stats

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from macroforecast_core.backtest import (  # noqa: E402
    PINBALL_QUANTILES,
    BacktestConfig,
    BacktestResult,
    OriginRecord,
    _origin_positions,
    crps_sample,
    kupiec_pof,
    pinball_loss,
    run_backtest,
    summarize,
    wilson_interval,
)
from macroforecast_core.data import CsvProvider, PriceHistory  # noqa: E402
from macroforecast_core.forecast import ForecastRequest, run_forecast  # noqa: E402
from macroforecast_core.macro import MacroData, load_macro  # noqa: E402
from macroforecast_core.volatility import constant_volatility, fit_ewma  # noqa: E402

ATIVOS = ["PETR4.SA", "VALE3.SA", "ITUB4.SA", "MXRF11.SA", "BOVA11.SA"]
DADOS = ROOT / "out" / "dados"
DOCS = ROOT / "docs"
SEED = 20251208


# --------------------------------------------------------------------------- dados
def carregar(ticker: str, refresh: bool) -> PriceHistory:
    path = DADOS / f"{ticker}.csv"
    if refresh or not path.exists():
        from macroforecast_core.providers_live import YFinanceProvider

        DADOS.mkdir(parents=True, exist_ok=True)
        h = YFinanceProvider().history(ticker, date.today() - timedelta(days=3653), date.today())
        frame = {
            "date": h.close.index,
            "close": h.close.to_numpy(),
            "adj_close": h.adj_close.to_numpy(),
        }
        pd.DataFrame(frame).to_csv(path, index=False)
    return CsvProvider(DADOS).history(ticker, date(1990, 1, 1), date.today())


# --------------------------------------------------------------------------- legado
def legacy_log_returns(
    train_adj: pd.Series, horizon: int, n_paths: int, rng: np.random.Generator
) -> np.ndarray:
    """ln(S_H/S_0) simulado exatamente como o código original (sem montar a matriz)."""
    from arch import arch_model

    lr = np.log(train_adj / train_adj.shift(1)).dropna() * 100
    mu = float(lr.mean() / 100)
    k = float(stats.kurtosis(lr.to_numpy()))
    nu = max(4.0, 6 / (k + 0.001) + 4) if k > 0.3 else 30.0
    res = arch_model(lr, vol="Garch", p=1, q=1).fit(disp="off")
    sig = np.sqrt(res.forecast(horizon=horizon, reindex=False).variance.to_numpy().ravel()) / 100
    logs = np.zeros(n_paths)
    scale = math.sqrt(nu / (nu - 2))
    for i in range(horizon):
        z = rng.standard_t(nu, n_paths) / scale
        logs += (mu - 0.5 * sig[i] ** 2) + sig[i] * z
    return logs


def legacy_backtest(
    history: PriceHistory, cfg: BacktestConfig, alvo_ajustado: bool, metodo: str
) -> BacktestResult:
    t0 = time.perf_counter()
    target = (history.adj_close if alvo_ajustado else history.close).to_numpy()
    adj = history.adj_close
    dates = [d.date() for d in history.close.index]
    rng = np.random.default_rng(cfg.seed)
    recs: list[OriginRecord] = []
    for t in _origin_positions(len(target), cfg):
        sims = legacy_log_returns(adj.iloc[: t + 1], cfg.horizon, cfg.n_paths, rng)
        y = float(math.log(target[t + cfg.horizon] / target[t]))
        qv = np.quantile(sims, PINBALL_QUANTILES)
        recs.append(
            OriginRecord(
                data=dates[t],
                realizado=y,
                pit=float(np.mean(sims <= y)),
                q05=float(qv[0]),
                q50=float(qv[2]),
                q95=float(qv[4]),
                crps=crps_sample(sims, y),
                pinball=pinball_loss(qv, PINBALL_QUANTILES, y),
            )
        )
    return summarize(recs, cfg, metodo, time.perf_counter() - t0, "garch-normal (original)")


# --------------------------------------------------------------------------- execução
@dataclass(frozen=True)
class Tarefa:
    ticker: str
    metodo: str
    horizon: int


METODOS_21 = [
    "original",
    "original (alvo ajustado)",
    "gbm",
    "ewma-t",
    "novo-t",
    "novo-skewt",
    "novo-fhs",
    "novo-t + macro experimental",
]
METODOS_63 = ["original", "gbm", "novo-t", "novo-skewt", "novo-fhs"]


def executar(tarefa: Tarefa, macro: MacroData) -> dict[str, Any]:
    h = carregar(tarefa.ticker, refresh=False)
    m = tarefa.metodo
    base = BacktestConfig(horizon=tarefa.horizon, n_paths=4000, seed=SEED)
    rf = macro.selic_at
    if m.startswith("original"):
        r = legacy_backtest(h, base, alvo_ajustado="ajustado" in m, metodo=m)
    elif m == "gbm":
        cfg = BacktestConfig(horizon=tarefa.horizon, n_paths=4000, seed=SEED, innovations="normal")
        r = run_backtest(h, cfg, m, model_fn=constant_volatility, risk_free_fn=rf)
    elif m == "ewma-t":
        r = run_backtest(h, base, m, model_fn=lambda x: fit_ewma(x), risk_free_fn=rf)
    else:
        innov = m.split()[0].removeprefix("novo-")
        cfg = BacktestConfig(horizon=tarefa.horizon, n_paths=4000, seed=SEED, innovations=innov)  # type: ignore[arg-type]
        extra = (lambda d, _h: macro.experimental_shift(d)) if "macro" in m else None
        r = run_backtest(h, cfg, m, risk_free_fn=rf, extra_drift_fn=extra)
    out = r.to_dict(include_origins=True)
    out["ticker"] = tarefa.ticker
    return out


def agregar(resultados: list[dict[str, Any]]) -> dict[str, Any]:
    """Junta as origens de todos os ativos (cobertura e testes no conjunto)."""
    origens = [o for r in resultados for o in r["origens"]]
    n = len(origens)
    y = np.array([o["realizado"] for o in origens])
    q05 = np.array([o["q05"] for o in origens])
    q50 = np.array([o["q50"] for o in origens])
    q95 = np.array([o["q95"] for o in origens])
    inside = (y >= q05) & (y <= q95)
    exc = int(np.sum(y < q05))
    dir_hits = int(np.sum(np.sign(q50) == np.sign(y)))
    pits = np.array([o["pit"] for o in origens])
    return {
        "n_origens": n,
        "cobertura_90": float(inside.mean()),
        "kupiec_p_90": kupiec_pof(int(n - inside.sum()), n, 0.10)[1],
        "excecoes_var95": exc / n,
        "kupiec_p_var95": kupiec_pof(exc, n, 0.05)[1],
        "crps_medio": float(np.mean([o["crps"] for o in origens])),
        "pinball_medio": float(np.mean([o["pinball"] for o in origens])),
        "acerto_direcao": dir_hits / n,
        "acerto_direcao_ic95": list(wilson_interval(dir_hits, n)),
        "pit_ks_p": float(stats.kstest(pits, "uniform").pvalue),
        "tempo_s": float(sum(r["tempo_s"] for r in resultados)),
    }


def comparacao_pareada(res: list[dict[str, Any]], a: str, b: str) -> dict[str, float]:
    """CRPS(a) − CRPS(b) por origem. Média por DATA entre os ativos (as origens da mesma data
    são correlacionadas) e teste t nas médias por data. Negativo = `a` melhor."""
    por_data: dict[str, list[float]] = {}
    for tk in ATIVOS:
        ra = next(r for r in res if r["ticker"] == tk and r["metodo"] == a)
        rb = next(r for r in res if r["ticker"] == tk and r["metodo"] == b)
        for oa, ob in zip(ra["origens"], rb["origens"], strict=True):
            assert oa["data"] == ob["data"]
            por_data.setdefault(str(oa["data"]), []).append(oa["crps"] - ob["crps"])
    d = np.array([np.mean(v) for v in por_data.values()])
    t = stats.ttest_1samp(d, 0.0)
    media_b = float(np.mean([o["crps"] for r in res if r["metodo"] == b for o in r["origens"]]))
    return {
        "datas": len(d),
        "diferenca_media": float(d.mean()),
        "diferenca_relativa_pct": float(d.mean() / media_b * 100),
        "p_valor": float(t.pvalue),
        "fracao_datas_a_melhor": float(np.mean(d < 0)),
    }


def tabela_pareada(comp: dict[str, dict[str, float]]) -> str:
    linhas = [
        "| Comparação (A x B) | Datas | Diferença de CRPS (A − B) | Relativa | p-valor "
        "| Datas em que A foi melhor |",
        "|---|---:|---:|---:|---:|---:|",
    ]
    for nome, c in comp.items():
        linhas.append(
            f"| {nome} | {c['datas']} | {c['diferenca_media']:+.5f}".replace(".", ",")
            + f" | {c['diferenca_relativa_pct']:+.1f}%".replace(".", ",")
            + f" | {_fmt_p(c['p_valor'])} | {_pct(c['fracao_datas_a_melhor'])} |"
        )
    return "\n".join(linhas)


def desempenho() -> dict[str, Any]:
    """Tempo e pico de memória de UMA previsão: original x novo (252 pregões)."""
    h = carregar("PETR4.SA", refresh=False)
    spec = importlib.util.spec_from_file_location(
        "legacy_mc", ROOT / "legacy" / "monte_carlo_garch_original.py"
    )
    assert spec and spec.loader
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    out: dict[str, Any] = {}
    np.random.seed(1)
    tracemalloc.start()
    t0 = time.perf_counter()
    mod.MonteCarloGARCH(n_simulacoes=10_000).gerar_cenarios(h.adj_close, 252)
    out["original"] = {
        "simulacoes": 10_000,
        "tempo_s": round(time.perf_counter() - t0, 2),
        "pico_memoria_mb": round(tracemalloc.get_traced_memory()[1] / 2**20, 1),
    }
    tracemalloc.stop()
    tracemalloc.start()
    t0 = time.perf_counter()
    run_forecast(
        h, ForecastRequest("PETR4.SA", horizon=252, n_paths=20_000, seed=1), today=h.last_date
    )
    out["novo"] = {
        "simulacoes": 20_000,
        "tempo_s": round(time.perf_counter() - t0, 2),
        "pico_memoria_mb": round(tracemalloc.get_traced_memory()[1] / 2**20, 1),
    }
    tracemalloc.stop()
    return out


# --------------------------------------------------------------------------- relatório
def _fmt_p(p: float) -> str:
    if p is None or not math.isfinite(p):
        return "—"
    return "<0,001" if p < 0.001 else f"{p:.3f}".replace(".", ",")


def _pct(x: float) -> str:
    return f"{x * 100:.1f}%".replace(".", ",")


def _num(x: float, nd: int = 4) -> str:
    return f"{x:.{nd}f}".replace(".", ",")


def tabela_agregada(agg: dict[str, dict[str, Any]], metodos: list[str]) -> str:
    linhas = [
        "| Método | Origens | Cobertura 90% | Kupiec p (90%) | Exceções VaR 95% | Kupiec p (VaR) "
        "| CRPS médio | Pinball médio | PIT uniforme (KS p) |",
        "|---|---:|---:|---:|---:|---:|---:|---:|---:|",
    ]
    for m in metodos:
        a = agg[m]
        linhas.append(
            f"| {m} | {a['n_origens']} | {_pct(a['cobertura_90'])} | {_fmt_p(a['kupiec_p_90'])} "
            f"| {_pct(a['excecoes_var95'])} | {_fmt_p(a['kupiec_p_var95'])} "
            f"| {_num(a['crps_medio'])} | {_num(a['pinball_medio'])} | {_fmt_p(a['pit_ks_p'])} |"
        )
    return "\n".join(linhas)


def tabela_por_ativo(res: list[dict[str, Any]], metodos: list[str]) -> str:
    linhas = [
        "| Ativo | Método | Origens | Cobertura 90% | Kupiec p | Exceções VaR 95% "
        "| Christoffersen p | CRPS |",
        "|---|---|---:|---:|---:|---:|---:|---:|",
    ]
    for tk in ATIVOS:
        for m in metodos:
            r = next(x for x in res if x["ticker"] == tk and x["metodo"] == m)
            linhas.append(
                f"| {tk.removesuffix('.SA')} | {m} | {r['n_origens']} | {_pct(r['cobertura_90'])} "
                f"| {_fmt_p(r['kupiec_p_90'])} | {_pct(r['excecoes_var95'])} "
                f"| {_fmt_p(r['christoffersen_p_var95'])} | {_num(r['crps_medio'])} |"
            )
    return "\n".join(linhas)


def tabela_direcao(agg: dict[str, dict[str, Any]], metodos: list[str]) -> str:
    linhas = ["| Método | Acerto do sinal da mediana | IC 95% (Wilson) |", "|---|---:|---:|"]
    for m in metodos:
        a = agg[m]
        lo, hi = a["acerto_direcao_ic95"]
        linhas.append(f"| {m} | {_pct(a['acerto_direcao'])} | {_pct(lo)} a {_pct(hi)} |")
    return "\n".join(linhas)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--refresh", action="store_true")
    ap.add_argument("--workers", type=int, default=os.cpu_count() or 2)
    args = ap.parse_args()

    t_all = time.perf_counter()
    historicos = {tk: carregar(tk, args.refresh) for tk in ATIVOS}
    inicio = min(h.close.index[0] for h in historicos.values()).date()
    macro = load_macro(inicio - timedelta(days=400), max(h.last_date for h in historicos.values()))

    tarefas = [Tarefa(tk, m, 21) for tk in ATIVOS for m in METODOS_21]
    tarefas += [Tarefa(tk, m, 63) for tk in ATIVOS for m in METODOS_63]
    with ProcessPoolExecutor(max_workers=args.workers) as ex:
        resultados = list(ex.map(executar, tarefas, [macro] * len(tarefas)))
    for t, r in zip(tarefas, resultados, strict=True):
        r["horizonte"] = t.horizon

    res21 = [r for r in resultados if r["horizonte"] == 21]
    res63 = [r for r in resultados if r["horizonte"] == 63]
    agg21 = {m: agregar([r for r in res21 if r["metodo"] == m]) for m in METODOS_21}
    agg63 = {m: agregar([r for r in res63 if r["metodo"] == m]) for m in METODOS_63}

    # Inovação padrão: entre as calibradas nos dois horizontes (Kupiec p > 0,05), a de menor
    # CRPS relativo ao original, em média nos dois horizontes.
    candidatos = ["novo-t", "novo-skewt", "novo-fhs"]
    calibrados = [
        m for m in candidatos if agg21[m]["kupiec_p_90"] > 0.05 and agg63[m]["kupiec_p_90"] > 0.05
    ]
    pool = calibrados or candidatos

    def crps_relativo(m: str) -> float:
        return 0.5 * (
            agg21[m]["crps_medio"] / agg21["original"]["crps_medio"]
            + agg63[m]["crps_medio"] / agg63["original"]["crps_medio"]
        )

    vencedor = min(pool, key=crps_relativo)
    comparacoes = {
        f"{a} x {b} ({h} pregões)": comparacao_pareada(res, a, b)
        for h, res, pares in (
            (
                21,
                res21,
                [
                    ("novo-t", "original"),
                    ("novo-t", "gbm"),
                    ("novo-t", "ewma-t"),
                    ("novo-fhs", "novo-t"),
                    ("novo-skewt", "novo-t"),
                    ("novo-t + macro experimental", "novo-t"),
                ],
            ),
            (63, res63, [("novo-t", "original"), ("novo-t", "gbm")]),
        )
        for a, b in pares
    }

    perf = desempenho()
    meta = {
        "gerado_em": datetime.now(UTC).isoformat(timespec="seconds"),
        "fonte_precos": "Yahoo Finance via yfinance (somente desenvolvimento)",
        "periodo": {
            tk: [h.close.index[0].date().isoformat(), h.last_date.isoformat()]
            for tk, h in historicos.items()
        },
        "python": platform.python_version(),
        "maquina": f"{platform.machine()}, {os.cpu_count()} CPUs",
        "simulacoes_por_origem": 4000,
        "tempo_total_s": round(time.perf_counter() - t_all, 1),
        "inovacao_escolhida": vencedor,
        "crps_relativo_ao_original": {m: round(crps_relativo(m), 4) for m in candidatos},
    }
    payload = {
        "comparacoes_pareadas": comparacoes,
        "meta": meta,
        "agregado_21": agg21,
        "agregado_63": agg63,
        "desempenho": perf,
        "por_ativo": [{k: v for k, v in r.items() if k != "origens"} for r in resultados],
    }
    DOCS.mkdir(exist_ok=True)
    (DOCS / "validacao_resultados.json").write_text(
        json.dumps(payload, ensure_ascii=False, indent=1, default=str), "utf-8"
    )
    tabelas = {
        "TABELA_21": tabela_agregada(agg21, METODOS_21),
        "TABELA_63": tabela_agregada(agg63, METODOS_63),
        "TABELA_ATIVOS": tabela_por_ativo(res21, ["original", "gbm", "ewma-t", vencedor]),
        "TABELA_PAREADA": tabela_pareada(comparacoes),
        "TABELA_DIRECAO": tabela_direcao(agg21, METODOS_21),
    }
    (ROOT / "out").mkdir(exist_ok=True)
    (ROOT / "out" / "tabelas_validacao.md").write_text(
        "\n\n".join(f"<!-- {k} -->\n{v}" for k, v in tabelas.items()), "utf-8"
    )
    print(json.dumps({"meta": meta, "desempenho": perf}, ensure_ascii=False, indent=1))
    for k, v in tabelas.items():
        print(f"\n## {k}\n{v}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

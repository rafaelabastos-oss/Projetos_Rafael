"""Testes de contrato da API: rotas, erros, limite de pedidos e integridade (sem rede)."""

from __future__ import annotations

import json
from dataclasses import replace
from datetime import date
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from api.integrity import IntegrityError, IntegrityVerifier, check_verdict
from api.main import create_app, default_seed
from api.ratelimit import TokenBucket
from api.schemas import ForecastIn
from api.services import ForecastService
from api.settings import Settings
from macroforecast_core.data import PriceHistory
from macroforecast_core.errors import DataSourceError
from macroforecast_core.macro import MacroData, load_macro
from tests.test_macro import FakeBCB

TODAY = date(2026, 12, 7)
OPENAPI = Path(__file__).resolve().parents[1] / "api" / "openapi.json"


class FakeProvider:
    name = "fake"

    def __init__(self, h: PriceHistory) -> None:
        self.h, self.calls = h, 0

    def history(self, ticker: str, start: date, end: date) -> PriceHistory:
        self.calls += 1
        if ticker == "VALE3.SA":
            raise DataSourceError("VALE3.SA: fonte fora do ar.")
        return replace(self.h, ticker=ticker)


def _macro_loader(start: date, end: date | None = None) -> MacroData:
    return load_macro(start, date(2026, 12, 4), session=FakeBCB())  # type: ignore[arg-type]


def _client(h: PriceHistory, **kw: Any) -> tuple[TestClient, FakeProvider]:
    settings = Settings(**({"rate_limit_per_min": 100} | kw))
    prov = FakeProvider(h)
    svc = ForecastService(settings, prov, _macro_loader, today=lambda: TODAY)
    return TestClient(create_app(settings, svc)), prov


@pytest.fixture(scope="module")
def client(garch_history: PriceHistory) -> TestClient:
    return _client(garch_history)[0]


def test_health_and_meta(client: TestClient) -> None:
    r = client.get("/v1/health")
    assert r.status_code == 200 and r.json()["status"] == "ok"
    assert r.headers["x-content-type-options"] == "nosniff"
    m = client.get("/v1/meta").json()
    assert m["horizontes"]["12m"] == 252 and "recomendação" in m["aviso_legal"]


def test_assets_search(client: TestClient) -> None:
    r = client.get("/v1/assets", params={"q": "petr", "limite": 5}).json()
    assert r["ativos"][0]["codigo"].startswith("PETR")
    fii = client.get("/v1/assets", params={"categoria": "fii", "limite": 3}).json()
    assert all(a["categoria"] == "fii" for a in fii["ativos"])
    assert client.get("/v1/assets", params={"categoria": "cripto"}).status_code == 422
    assert client.get("/v1/assets/petr4").json()["nome"]
    err = client.get("/v1/assets/ZZZZ3").json()
    assert err["erro"]["codigo"] == "parametro_invalido"


def test_history(client: TestClient) -> None:
    r = client.get("/v1/assets/PETR4/history", params={"pontos": 100}).json()
    assert len(r["datas"]) == 100 == len(r["precos"]) and r["ticker"] == "PETR4.SA"


def test_forecast_contract_and_cache(garch_history: PriceHistory) -> None:
    client, prov = _client(garch_history)
    body = {"ticker": "PETR4", "horizonte": 21, "simulacoes": 2000}
    r1 = client.post("/v1/forecast", json=body)
    assert r1.status_code == 200, r1.text
    out = r1.json()
    assert out["ativo"]["codigo"] == "PETR4"
    assert out["parametros"]["inovacoes"] == "t"
    assert len(out["projecao"]["bandas"]["p50"]) == 21
    assert out["macro"]["selic_meta_pct"] == 15.0
    r2 = client.post("/v1/forecast", json=body).json()
    assert r2 == out  # semente estável + cache
    assert prov.calls == 1  # histórico em cache
    seeded = client.post("/v1/forecast", json=body | {"semente": 5}).json()
    assert seeded["parametros"]["semente"] == 5


def test_forecast_validation_errors(client: TestClient) -> None:
    for bad in (
        {"ticker": "PETR4", "horizonte": 0},
        {"ticker": "PETR4; DROP"},
        {"ticker": "PETR4", "simulacoes": 999_999},
        {"ticker": "PETR4", "inovacoes": "cauchy"},
        {"ticker": "PETR4", "extra": 1},
    ):
        r = client.post("/v1/forecast", json=bad)
        assert r.status_code == 422 and r.json()["erro"]["codigo"] == "parametro_invalido"
    r = client.post("/v1/forecast", json={"ticker": "VALE3"})
    assert r.status_code == 503 and r.json()["erro"]["codigo"] == "fonte_indisponivel"


def test_stale_asset(garch_history: PriceHistory) -> None:
    settings = Settings(rate_limit_per_min=100)
    svc = ForecastService(
        settings, FakeProvider(garch_history), _macro_loader, today=lambda: date(2027, 6, 1)
    )
    c = TestClient(create_app(settings, svc))
    r = c.post("/v1/forecast", json={"ticker": "PETR4", "simulacoes": 1000})
    assert r.status_code == 422 and r.json()["erro"]["codigo"] == "ativo_sem_negociacao"


def test_macro_endpoint_and_outage(garch_history: PriceHistory, client: TestClient) -> None:
    m = client.get("/v1/macro").json()
    assert m["selic_meta_pct"] == 15.0 and set(m["focus"]) == {"2026", "2027"}

    def down(start: date, end: date | None = None) -> MacroData:
        raise DataSourceError("BCB fora do ar")

    settings = Settings()
    svc = ForecastService(settings, FakeProvider(garch_history), down, today=lambda: TODAY)
    c = TestClient(create_app(settings, svc))
    assert c.get("/v1/macro").status_code == 503
    # sem macro, a previsão segue (sem Selic) e o modo neutro a risco é recusado
    ok = c.post("/v1/forecast", json={"ticker": "PETR4", "simulacoes": 1000})
    assert ok.status_code == 200 and ok.json()["macro"] is None
    rn = c.post(
        "/v1/forecast", json={"ticker": "PETR4", "simulacoes": 1000, "modo_drift": "neutro_a_risco"}
    )
    assert rn.status_code == 422


def test_backtest_endpoint(client: TestClient) -> None:
    r = client.get("/v1/assets/PETR4/backtest", params={"horizonte": 21})
    assert r.status_code == 200, r.text
    b = r.json()
    assert b["n_origens"] == 60 and 0 <= b["cobertura_90"] <= 1 and "garante" in b["aviso"]
    assert client.get("/v1/assets/PETR4/backtest", params={"horizonte": 5}).status_code == 422


def test_rate_limit_per_installation(garch_history: PriceHistory) -> None:
    c, _ = _client(garch_history, rate_limit_per_min=2)
    h1 = {"X-Installation-Id": "instalacao-0001"}
    body = {"ticker": "PETR4", "simulacoes": 1000}
    assert c.post("/v1/forecast", json=body, headers=h1).status_code == 200
    assert c.post("/v1/forecast", json=body, headers=h1).status_code == 200
    r = c.post("/v1/forecast", json=body, headers=h1)
    assert r.status_code == 429 and int(r.headers["retry-after"]) >= 1
    other = {"X-Installation-Id": "instalacao-0002"}
    assert c.post("/v1/forecast", json=body, headers=other).status_code == 200


def test_token_bucket_refills() -> None:
    now = [0.0]
    b = TokenBucket(60, clock=lambda: now[0], max_keys=20)
    for _ in range(60):
        assert b.take("a") == 0.0
    assert b.take("a") == pytest.approx(1.0)
    now[0] += 1.0
    assert b.take("a") == 0.0
    for i in range(30):
        b.take(f"k{i}")
    assert len(b._state) <= 21


def _verdict(**over: Any) -> dict[str, Any]:
    v = {
        "requestDetails": {
            "requestPackageName": "br.com.macroforecast.app",
            "timestampMillis": "1000000",
        },
        "appIntegrity": {"appRecognitionVerdict": "PLAY_RECOGNIZED"},
        "deviceIntegrity": {"deviceRecognitionVerdict": ["MEETS_DEVICE_INTEGRITY"]},
    }
    v.update(over)
    return v


def test_check_verdict_rules() -> None:
    pkg = "br.com.macroforecast.app"
    check_verdict(_verdict(), pkg, now_ms=1_000_000 + 1000)
    bad = [
        _verdict(requestDetails={"requestPackageName": "x", "timestampMillis": "1000000"}),
        _verdict(appIntegrity={"appRecognitionVerdict": "UNRECOGNIZED_VERSION"}),
        _verdict(deviceIntegrity={"deviceRecognitionVerdict": []}),
    ]
    for v in bad:
        with pytest.raises(IntegrityError):
            check_verdict(v, pkg, now_ms=1_000_000 + 1000)
    with pytest.raises(IntegrityError, match="expirado"):
        check_verdict(_verdict(), pkg, now_ms=1_000_000 + 10 * 60 * 1000)


def test_integrity_mode_play(garch_history: PriceHistory) -> None:
    import time

    calls: list[str] = []

    def decoder(token: str) -> dict[str, Any]:
        calls.append(token)
        if token == "ruim":
            raise ValueError("token malformado")
        v = _verdict()
        v["requestDetails"]["timestampMillis"] = str(int(time.time() * 1000))
        return v

    settings = Settings(integrity_mode="play")
    svc = ForecastService(settings, FakeProvider(garch_history), _macro_loader, today=lambda: TODAY)
    verifier = IntegrityVerifier("play", settings.play_package, decoder)
    c = TestClient(create_app(settings, svc, verifier))
    assert c.get("/v1/health").status_code == 200  # saúde não exige token
    assert c.get("/v1/assets").status_code == 403
    assert c.get("/v1/assets", headers={"X-Play-Integrity": "ruim"}).status_code == 403
    assert c.get("/v1/assets", headers={"X-Play-Integrity": "bom"}).status_code == 200
    assert c.get("/v1/assets", headers={"X-Play-Integrity": "bom"}).status_code == 200
    assert calls.count("bom") == 1  # veredito em cache
    with pytest.raises(IntegrityError):
        IntegrityVerifier("play", "pkg", None).verify("x")
    with pytest.raises(ValueError):
        IntegrityVerifier("talvez", "pkg")


def test_default_seed_is_stable() -> None:
    a = ForecastIn(ticker="PETR4")
    assert default_seed(a, "2026-12-04") == default_seed(
        ForecastIn(ticker="petr4.SA"), "2026-12-04"
    )
    assert default_seed(a, "2026-12-04") != default_seed(a, "2026-12-07")


def test_settings_from_env(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("MF_RATE_LIMIT_PER_MIN", "7")
    monkeypatch.setenv("MF_CORS_ORIGINS", "https://a.com, https://b.com")
    monkeypatch.setenv("MF_DOCS", "0")
    s = Settings.from_env()
    assert s.rate_limit_per_min == 7 and s.cors_origins == ("https://a.com", "https://b.com")
    assert not s.docs_enabled
    app = create_app(s, ForecastService(s, FakeProvider.__new__(FakeProvider)))
    assert TestClient(app).get("/docs").status_code == 404


def test_openapi_is_committed_and_current(client: TestClient) -> None:
    """O contrato versionado (usado pelo app) tem de bater com o código."""
    current = client.get("/openapi.json").json()
    assert OPENAPI.exists(), "rode: python scripts/export_openapi.py"
    assert json.loads(OPENAPI.read_text("utf-8")) == current

"""API HTTP do MacroForecast (FastAPI).

Rodar localmente:  uvicorn api.main:app --reload
Variáveis de ambiente: ver api/settings.py e README.
"""

from __future__ import annotations

import hashlib
import logging
import re
from typing import Annotated, Any

from fastapi import Depends, FastAPI, Header, Query, Request
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint
from starlette.responses import Response

from macroforecast_core import __version__
from macroforecast_core.catalog import catalog_metadata, search
from macroforecast_core.config import DISCLAIMER, MAX_HORIZON, MAX_PATHS, MIN_PATHS
from macroforecast_core.errors import (
    DataSourceError,
    InsufficientDataError,
    InvalidParameterError,
    MacroForecastError,
    StaleDataError,
)
from macroforecast_core.forecast import DEFAULT_INNOVATIONS, HORIZON_PRESETS, ForecastRequest
from macroforecast_core.risk import to_jsonable

from .integrity import IntegrityError, IntegrityVerifier, google_decoder
from .ratelimit import TokenBucket
from .schemas import (
    AtivoOut,
    AtivosOut,
    BacktestOut,
    ErroOut,
    ForecastIn,
    ForecastOut,
    HealthOut,
    HistoricoOut,
    MacroOut,
    MetaOut,
)
from .services import ForecastService, make_provider
from .settings import Settings

log = logging.getLogger("macroforecast.api")

INSTALLATION_RE = re.compile(r"^[A-Za-z0-9-]{8,64}$")

_ERRORS: dict[type[MacroForecastError], tuple[int, str]] = {
    InvalidParameterError: (422, "parametro_invalido"),
    InsufficientDataError: (422, "historico_insuficiente"),
    StaleDataError: (422, "ativo_sem_negociacao"),
    DataSourceError: (503, "fonte_indisponivel"),
}

ERROR_RESPONSES: dict[int | str, dict[str, Any]] = {
    422: {"model": ErroOut},
    429: {"model": ErroOut},
    403: {"model": ErroOut},
    503: {"model": ErroOut},
}


def _erro(
    status: int, codigo: str, mensagem: str, headers: dict[str, str] | None = None
) -> JSONResponse:
    return JSONResponse(
        {"erro": {"codigo": codigo, "mensagem": mensagem}}, status_code=status, headers=headers
    )


class _SecurityHeaders(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next: RequestResponseEndpoint) -> Response:
        resp = await call_next(request)
        resp.headers["X-Content-Type-Options"] = "nosniff"
        resp.headers["Referrer-Policy"] = "no-referrer"
        resp.headers.setdefault("Cache-Control", "no-store")
        return resp


class _BlockedError(Exception):
    def __init__(
        self, status: int, codigo: str, mensagem: str, headers: dict[str, str] | None = None
    ) -> None:
        super().__init__(mensagem)
        self.status, self.codigo, self.mensagem, self.headers = status, codigo, mensagem, headers


def default_seed(req: ForecastIn, ultimo_pregao: str) -> int:
    """Semente estável por ativo, dia e parâmetros: mesmo pedido, mesma resposta (e cache)."""
    raw = "|".join(
        map(
            str,
            (
                req.ticker.upper().removesuffix(".SA"),
                ultimo_pregao,
                req.horizonte,
                req.simulacoes,
                req.inovacoes,
                req.modo_drift,
                req.ajuste_macro_experimental,
            ),
        )
    )
    return int(hashlib.sha256(raw.encode()).hexdigest()[:8], 16) % (2**31 - 1)


def create_app(
    settings: Settings | None = None,
    service: ForecastService | None = None,
    verifier: IntegrityVerifier | None = None,
) -> FastAPI:
    settings = settings or Settings.from_env()
    if service is None:
        service = ForecastService(settings, make_provider(settings))
    if verifier is None:
        decoder = None
        if settings.integrity_mode == "play":
            decoder = google_decoder(settings.play_package, settings.google_credentials_file)
        verifier = IntegrityVerifier(settings.integrity_mode, settings.play_package, decoder)
    heavy = TokenBucket(settings.rate_limit_per_min)
    light = TokenBucket(settings.rate_limit_per_min * 4)

    app = FastAPI(
        title="MacroForecast API",
        version=__version__,
        description="Simulação estatística de preços de ativos da B3. Uso educacional; "
        "não constitui recomendação de investimento.",
        docs_url="/docs" if settings.docs_enabled else None,
        redoc_url=None,
        openapi_url="/openapi.json" if settings.docs_enabled else None,
    )
    app.add_middleware(_SecurityHeaders)
    if settings.cors_origins:
        app.add_middleware(
            CORSMiddleware,
            allow_origins=list(settings.cors_origins),
            allow_methods=["GET", "POST"],
            allow_headers=["*"],
        )
    app.state.service = service

    @app.exception_handler(MacroForecastError)
    async def _core_error(_: Request, exc: MacroForecastError) -> JSONResponse:
        status, codigo = next(
            (v for k, v in _ERRORS.items() if isinstance(exc, k)), (500, "erro_interno")
        )
        if status >= 500:
            log.warning("Erro de fonte: %s", exc)
        return _erro(status, codigo, str(exc))

    @app.exception_handler(RequestValidationError)
    async def _validation(_: Request, exc: RequestValidationError) -> JSONResponse:
        campos = ", ".join(".".join(str(p) for p in e["loc"][1:]) for e in exc.errors())
        return _erro(422, "parametro_invalido", f"Parâmetros inválidos: {campos}.")

    @app.exception_handler(_BlockedError)
    async def _blocked(_: Request, exc: _BlockedError) -> JSONResponse:
        return _erro(exc.status, exc.codigo, exc.mensagem, exc.headers)

    def _guard(bucket: TokenBucket) -> Any:
        def dep(
            request: Request,
            x_installation_id: Annotated[str | None, Header()] = None,
            x_play_integrity: Annotated[str | None, Header()] = None,
        ) -> None:
            try:
                verifier.verify(x_play_integrity)
            except IntegrityError as exc:
                raise _BlockedError(403, "integridade", str(exc)) from exc
            key = (
                x_installation_id
                if x_installation_id and INSTALLATION_RE.match(x_installation_id)
                else f"ip:{request.client.host if request.client else '?'}"
            )
            wait = bucket.take(key)
            if wait > 0:
                raise _BlockedError(
                    429,
                    "limite_de_pedidos",
                    "Muitos pedidos em pouco tempo. Tente de novo em instantes.",
                    {"Retry-After": str(max(1, round(wait)))},
                )

        return dep

    light_guard = [Depends(_guard(light))]
    heavy_guard = [Depends(_guard(heavy))]

    @app.get("/v1/health", response_model=HealthOut, tags=["sistema"])
    def health() -> dict[str, Any]:
        return {
            "status": "ok",
            "versao": __version__,
            "provedor_precos": settings.price_provider,
            "integridade": settings.integrity_mode,
            "catalogo": catalog_metadata(),
        }

    @app.get("/v1/meta", response_model=MetaOut, tags=["sistema"], dependencies=light_guard)
    def meta() -> dict[str, Any]:
        return {
            "versao": __version__,
            "aviso_legal": DISCLAIMER,
            "horizontes": HORIZON_PRESETS,
            "limites": {
                "horizonte_max": MAX_HORIZON,
                "simulacoes_min": MIN_PATHS,
                "simulacoes_max": MAX_PATHS,
            },
            "inovacao_padrao": DEFAULT_INNOVATIONS,
            "descricao_modelo": [
                "Volatilidade condicional por GARCH(1,1), GJR-GARCH ou EGARCH, escolhido pelo "
                "critério BIC, reestimado com até 10 anos de preços diários.",
                "Milhares de trajetórias simuladas; a volatilidade evolui em cada trajetória.",
                "Tendência histórica encolhida em direção à taxa livre de risco, descontados os "
                "proventos médios.",
                "Faixas de 50% e 90%: em backtest, a faixa de 90% deve conter o preço realizado "
                "cerca de 9 em cada 10 vezes.",
            ],
        }

    @app.get("/v1/assets", response_model=AtivosOut, tags=["ativos"], dependencies=light_guard)
    def assets(
        q: Annotated[str, Query(max_length=40)] = "",
        categoria: Annotated[str | None, Query(pattern="^(acao|fii|etf|bdr)$")] = None,
        limite: Annotated[int, Query(ge=1, le=500)] = 50,
    ) -> dict[str, Any]:
        items = search(q, categoria, limite)
        meta_cat = catalog_metadata()
        return {
            "total": len(items),
            "catalogo_gerado_em": meta_cat["gerado_em"],
            "ativos": [
                {
                    "ticker": a.ticker,
                    "codigo": a.codigo,
                    "nome": a.nome,
                    "categoria": a.categoria,
                    "ultimo_pregao": a.ultimo_pregao,
                }
                for a in items
            ],
        }

    @app.get(
        "/v1/assets/{codigo}",
        response_model=AtivoOut,
        tags=["ativos"],
        responses=ERROR_RESPONSES,
        dependencies=light_guard,
    )
    def asset(codigo: str) -> dict[str, Any]:
        a = ForecastService.asset(codigo)
        return {
            "ticker": a.ticker,
            "codigo": a.codigo,
            "nome": a.nome,
            "categoria": a.categoria,
            "ultimo_pregao": a.ultimo_pregao,
        }

    @app.get(
        "/v1/assets/{codigo}/history",
        response_model=HistoricoOut,
        tags=["ativos"],
        responses=ERROR_RESPONSES,
        dependencies=light_guard,
    )
    def history(codigo: str, pontos: Annotated[int, Query(ge=20, le=2600)] = 520) -> dict[str, Any]:
        h = service.history(codigo)
        s = h.close.iloc[-pontos:]
        return {
            "ticker": h.ticker,
            "fonte": h.source,
            "ultimo_pregao": h.last_date.isoformat(),
            "datas": [d.date().isoformat() for d in s.index],
            "precos": [round(float(v), 2) for v in s.to_numpy()],
        }

    @app.post(
        "/v1/forecast",
        response_model=ForecastOut,
        tags=["previsão"],
        responses=ERROR_RESPONSES,
        dependencies=heavy_guard,
    )
    def forecast(body: ForecastIn) -> dict[str, Any]:
        h = service.history(body.ticker)
        seed = (
            body.semente
            if body.semente is not None
            else default_seed(body, h.last_date.isoformat())
        )
        req = ForecastRequest(
            ticker=h.ticker,
            horizon=body.horizonte,
            n_paths=body.simulacoes,
            innovations=body.inovacoes,
            drift_mode=body.modo_drift,
            seed=seed,
            macro_experimental=body.ajuste_macro_experimental,
        )
        return service.forecast(req)

    @app.get(
        "/v1/macro",
        response_model=MacroOut,
        tags=["macro"],
        responses=ERROR_RESPONSES,
        dependencies=light_guard,
    )
    def macro() -> dict[str, Any]:
        m = service.macro()
        if m is None:
            raise DataSourceError("Dados do Banco Central indisponíveis no momento.")
        snap: dict[str, Any] = m.snapshot(service.today())
        return snap

    @app.get(
        "/v1/assets/{codigo}/backtest",
        response_model=BacktestOut,
        tags=["previsão"],
        responses=ERROR_RESPONSES,
        dependencies=heavy_guard,
    )
    def backtest(codigo: str, horizonte: Annotated[int, Query()] = 21) -> Any:
        return jsonable_encoder(to_jsonable(service.backtest(codigo, horizonte)))

    return app

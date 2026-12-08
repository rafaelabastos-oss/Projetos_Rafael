"""Verificação do Play Integrity no servidor.

Modo "off": nada é verificado (desenvolvimento e testes).
Modo "play": cada pedido precisa do cabeçalho X-Play-Integrity com o token gerado pelo app.
O servidor decodifica o token na API do Google (decodeIntegrityToken) com uma conta de
serviço e exige: pacote certo, app reconhecido pela Play, dispositivo íntegro e token recente.

A chave da conta de serviço NUNCA vai no app nem no repositório: é montada no servidor e
apontada por GOOGLE_APPLICATION_CREDENTIALS.
"""

from __future__ import annotations

import hashlib
import time
from collections.abc import Callable
from typing import Any

DECODE_URL = "https://playintegrity.googleapis.com/v1/{package}:decodeIntegrityToken"
SCOPE = "https://www.googleapis.com/auth/playintegrity"
MAX_TOKEN_AGE_S = 300

Decoder = Callable[[str], dict[str, Any]]


class IntegrityError(Exception):
    """Pedido recusado pela verificação de integridade."""


def google_decoder(package: str, credentials_file: str | None) -> Decoder:
    """Decodificador real (precisa do extra `integrity`: google-auth)."""
    from google.auth.transport.requests import AuthorizedSession
    from google.oauth2 import service_account

    if not credentials_file:
        raise RuntimeError("GOOGLE_APPLICATION_CREDENTIALS não configurado.")
    creds = service_account.Credentials.from_service_account_file(credentials_file, scopes=[SCOPE])
    session = AuthorizedSession(creds)
    url = DECODE_URL.format(package=package)

    def decode(token: str) -> dict[str, Any]:
        resp = session.post(url, json={"integrityToken": token}, timeout=10)
        resp.raise_for_status()
        payload: dict[str, Any] = resp.json()["tokenPayloadExternal"]
        return payload

    return decode


def check_verdict(payload: dict[str, Any], package: str, now_ms: float | None = None) -> None:
    """Aplica as regras ao veredito decodificado. Lança IntegrityError se reprovar."""
    now_ms = time.time() * 1000 if now_ms is None else now_ms
    req = payload.get("requestDetails", {})
    if req.get("requestPackageName") != package:
        raise IntegrityError("Pacote do app não confere.")
    ts = float(req.get("timestampMillis", 0))
    if abs(now_ms - ts) > MAX_TOKEN_AGE_S * 1000:
        raise IntegrityError("Token de integridade expirado.")
    app = payload.get("appIntegrity", {})
    if app.get("appRecognitionVerdict") != "PLAY_RECOGNIZED":
        raise IntegrityError("App não reconhecido pela Google Play.")
    device = payload.get("deviceIntegrity", {}).get("deviceRecognitionVerdict", [])
    if "MEETS_DEVICE_INTEGRITY" not in device:
        raise IntegrityError("Dispositivo não passou na verificação de integridade.")


class IntegrityVerifier:
    def __init__(
        self, mode: str, package: str, decoder: Decoder | None = None, cache_ttl_s: float = 60.0
    ) -> None:
        if mode not in ("off", "play"):
            raise ValueError("MF_INTEGRITY_MODE deve ser 'off' ou 'play'.")
        self.mode = mode
        self.package = package
        self.decoder = decoder
        self.cache_ttl_s = cache_ttl_s
        self._ok: dict[str, float] = {}

    def verify(self, token: str | None) -> None:
        if self.mode == "off":
            return
        if not token:
            raise IntegrityError("Cabeçalho X-Play-Integrity ausente.")
        key = hashlib.sha256(token.encode()).hexdigest()
        now = time.monotonic()
        if self._ok.get(key, 0.0) > now:
            return
        if self.decoder is None:
            raise IntegrityError("Verificação de integridade não configurada no servidor.")
        try:
            payload = self.decoder(token)
        except IntegrityError:
            raise
        except Exception as exc:  # erro de rede ou token malformado
            raise IntegrityError("Não foi possível validar o token de integridade.") from exc
        check_verdict(payload, self.package)
        self._ok[key] = now + self.cache_ttl_s
        if len(self._ok) > 10_000:
            self._ok = {k: v for k, v in self._ok.items() if v > now}

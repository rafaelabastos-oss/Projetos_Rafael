"""Grava api/openapi.json (o contrato que o app Flutter segue)."""

from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from api.main import create_app  # noqa: E402
from api.services import ForecastService  # noqa: E402
from api.settings import Settings  # noqa: E402


class _NoProvider:
    name = "none"

    def history(self, *a: object) -> None:  # pragma: no cover
        raise RuntimeError


def main() -> int:
    s = Settings()
    app = create_app(s, ForecastService(s, _NoProvider()))  # type: ignore[arg-type]
    out = ROOT / "api" / "openapi.json"
    out.write_text(json.dumps(app.openapi(), ensure_ascii=False, indent=1) + "\n", "utf-8")
    print(f"gravado {out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

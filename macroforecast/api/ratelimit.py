"""Limite de pedidos por instalação (balde de fichas, em memória).

Para várias instâncias atrás de um balanceador, troque por um armazenamento compartilhado
(Redis, Memorystore). Em uma instância só, isto basta.
"""

from __future__ import annotations

import threading
import time
from collections.abc import Callable


class TokenBucket:
    def __init__(
        self,
        rate_per_min: int,
        burst: int | None = None,
        clock: Callable[[], float] = time.monotonic,
        max_keys: int = 50_000,
    ) -> None:
        self.rate = rate_per_min / 60.0
        self.capacity = float(burst if burst is not None else rate_per_min)
        self.clock = clock
        self.max_keys = max_keys
        self._state: dict[str, tuple[float, float]] = {}
        self._lock = threading.Lock()

    def take(self, key: str) -> float:
        """Consome uma ficha. Devolve 0 se liberado ou os segundos até a próxima ficha."""
        now = self.clock()
        with self._lock:
            tokens, last = self._state.get(key, (self.capacity, now))
            tokens = min(self.capacity, tokens + (now - last) * self.rate)
            if tokens >= 1.0:
                self._state[key] = (tokens - 1.0, now)
                self._evict_if_needed()
                return 0.0
            self._state[key] = (tokens, now)
            return (1.0 - tokens) / self.rate

    def _evict_if_needed(self) -> None:
        if len(self._state) > self.max_keys:
            # descarta as chaves mais antigas (as que estão cheias de novo)
            for k, _ in sorted(self._state.items(), key=lambda kv: kv[1][1])[: self.max_keys // 10]:
                del self._state[k]

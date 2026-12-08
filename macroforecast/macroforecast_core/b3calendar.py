"""Calendário de pregões da B3 (regras vigentes desde 2024).

Usado só para datas FUTURAS: as datas do histórico vêm da própria série de preços.

Sem pregão: fins de semana, feriados nacionais (Confraternização, Carnaval segunda e terça,
Sexta-feira Santa, Tiradentes, Dia do Trabalho, Corpus Christi, Independência, Nossa Senhora
Aparecida, Finados, Proclamação da República, Consciência Negra), 24/12 e 31/12.
A Quarta-feira de Cinzas tem pregão (começa à tarde) e conta como dia de pregão.
Desde 2022 a B3 abre nos feriados municipais e estaduais de São Paulo (25/01 e 09/07).
"""

from __future__ import annotations

from datetime import date, timedelta
from functools import lru_cache


def easter(year: int) -> date:
    """Domingo de Páscoa (algoritmo gregoriano anônimo, Meeus/Jones/Butcher)."""
    a = year % 19
    b, c = divmod(year, 100)
    d, e = divmod(b, 4)
    f = (b + 8) // 25
    g = (b - f + 1) // 3
    h = (19 * a + b - d - g + 15) % 30
    i, k = divmod(c, 4)
    ell = (32 + 2 * e + 2 * i - h - k) % 7
    m = (a + 11 * h + 22 * ell) // 451
    month, day = divmod(h + ell - 7 * m + 114, 31)
    return date(year, month, day + 1)


@lru_cache(maxsize=64)
def b3_holidays(year: int) -> frozenset[date]:
    """Dias úteis (segunda a sexta) sem pregão na B3 no ano dado."""
    e = easter(year)
    fixed = [
        (1, 1),
        (4, 21),
        (5, 1),
        (9, 7),
        (10, 12),
        (11, 2),
        (11, 15),
        (11, 20),
        (12, 24),
        (12, 25),
        (12, 31),
    ]
    days = {date(year, m, d) for m, d in fixed}
    days |= {
        e - timedelta(days=48),  # Carnaval (segunda)
        e - timedelta(days=47),  # Carnaval (terça)
        e - timedelta(days=2),  # Sexta-feira Santa
        e + timedelta(days=60),  # Corpus Christi
    }
    return frozenset(d for d in days if d.weekday() < 5)


def is_trading_day(d: date) -> bool:
    return d.weekday() < 5 and d not in b3_holidays(d.year)


def next_trading_days(after: date, n: int) -> list[date]:
    """Os `n` próximos pregões estritamente depois de `after`."""
    out: list[date] = []
    d = after
    while len(out) < n:
        d += timedelta(days=1)
        if is_trading_day(d):
            out.append(d)
    return out


def trading_days_between(start: date, end: date) -> int:
    """Quantidade de pregões em (start, end]."""
    if end <= start:
        return 0
    count = 0
    d = start
    while d < end:
        d += timedelta(days=1)
        if is_trading_day(d):
            count += 1
    return count

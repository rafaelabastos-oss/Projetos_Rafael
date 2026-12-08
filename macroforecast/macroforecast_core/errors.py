"""Exceções do núcleo. Todas herdam de MacroForecastError e têm mensagem em pt-BR."""

from __future__ import annotations


class MacroForecastError(Exception):
    """Erro base do MacroForecast."""


class DataSourceError(MacroForecastError):
    """A fonte de dados falhou (rede, limite de uso, formato inesperado)."""


class InsufficientDataError(MacroForecastError):
    """Histórico curto demais para estimar o modelo com segurança."""


class StaleDataError(MacroForecastError):
    """O ativo não tem negociação recente (pode ter sido deslistado)."""


class InvalidParameterError(MacroForecastError):
    """Parâmetro fora dos limites aceitos."""

"""MacroForecast: simulação estatística de preços de ativos da B3 (uso educacional)."""

from .backtest import BacktestConfig, BacktestResult, run_backtest
from .catalog import Ativo, find, load_catalog, search
from .config import DISCLAIMER
from .data import CsvProvider, PriceHistory, validate_history
from .errors import (
    DataSourceError,
    InsufficientDataError,
    InvalidParameterError,
    MacroForecastError,
    StaleDataError,
)
from .forecast import HORIZON_PRESETS, ForecastRequest, run_forecast
from .simulate import SimulationConfig, SimulationResult, simulate
from .volatility import VolatilityModel, fit_volatility

__version__ = "1.0.0"

__all__ = [
    "DISCLAIMER",
    "HORIZON_PRESETS",
    "Ativo",
    "BacktestConfig",
    "BacktestResult",
    "CsvProvider",
    "DataSourceError",
    "ForecastRequest",
    "InsufficientDataError",
    "InvalidParameterError",
    "MacroForecastError",
    "PriceHistory",
    "SimulationConfig",
    "SimulationResult",
    "StaleDataError",
    "VolatilityModel",
    "__version__",
    "find",
    "fit_volatility",
    "load_catalog",
    "run_backtest",
    "run_forecast",
    "search",
    "simulate",
    "validate_history",
]

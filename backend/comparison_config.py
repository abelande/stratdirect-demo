"""Configuration for the comparison service.

Toggle settings for hypothetical holdings comparison and live portfolio comparison.
"""

from typing import List, Optional

from pydantic import BaseModel, Field


class HypotheticalHoldingsConfig(BaseModel):
    """Settings for Mode A: hypothetical buy-and-hold comparison."""

    enabled: bool = True
    default_tickers: List[str] = Field(
        default=["SPY", "QQQ"],
        description="Default tickers for buy-and-hold comparison if none specified",
    )
    data_source: str = Field(
        default="yfinance",
        description="Data source for pulling historical/live prices: 'yfinance' or 'broker'",
    )
    include_dividends: bool = False
    rebalance_frequency: Optional[str] = None  # None = buy-and-hold, or "daily"/"weekly"/"monthly"


class LivePortfolioConfig(BaseModel):
    """Settings for Mode B: live portfolio comparison via broker API."""

    enabled: bool = True
    broker_type: str = Field(
        default="robinhood",
        description="Broker to pull live portfolio from: 'robinhood' or 'paper'",
    )
    sync_interval_seconds: int = Field(
        default=300,
        description="How often to refresh live portfolio data (seconds)",
    )
    include_cash_position: bool = True
    include_crypto: bool = True


class ComparisonConfig(BaseModel):
    """Top-level comparison service configuration."""

    hypothetical: HypotheticalHoldingsConfig = HypotheticalHoldingsConfig()
    live_portfolio: LivePortfolioConfig = LivePortfolioConfig()
    default_metrics: List[str] = Field(
        default=[
            "total_return_pct",
            "sharpe_ratio",
            "max_drawdown",
            "win_rate",
            "profit_factor",
            "calmar_ratio",
            "sortino_ratio",
        ],
        description="Metrics to compute in every comparison",
    )
    currency: str = "USD"


# Module-level singleton, importable by services
comparison_settings = ComparisonConfig()

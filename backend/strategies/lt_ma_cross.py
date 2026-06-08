"""Long-Term Moving Average Crossover Strategy.

Goes long when a fast MA crosses above a slow MA, exits when it crosses below.
Pure price-action, no ML features required — just OHLCV.
"""

from typing import Any, Dict, List, Optional

import pandas as pd

from backend.core.strategy_interface import (
    Signal,
    StrategyInterface,
    StrategyParameter,
)


class LongTermMACrossover(StrategyInterface):
    """Dual moving average crossover on closing prices."""

    def __init__(self):
        self.fast_period: int = 50
        self.slow_period: int = 200
        self.ma_type: str = "EMA"  # "SMA" or "EMA"

    def name(self) -> str:
        return "LT MA Crossover"

    def version(self) -> str:
        return "1.0.0"

    def parameters(self) -> List[StrategyParameter]:
        return [
            StrategyParameter(
                name="fast_period",
                type="int",
                default=50,
                description="Fast moving average lookback period",
                min_val=5,
                max_val=200,
            ),
            StrategyParameter(
                name="slow_period",
                type="int",
                default=200,
                description="Slow moving average lookback period",
                min_val=20,
                max_val=500,
            ),
            StrategyParameter(
                name="ma_type",
                type="choice",
                default="EMA",
                description="Moving average type",
                choices=["SMA", "EMA"],
            ),
        ]

    def describe(self) -> Dict[str, str]:
        return {
            "summary": (
                "A trend-following strategy that uses two moving averages "
                "(fast and slow) to identify regime shifts. When the fast MA "
                "crosses above the slow MA, the market is trending up."
            ),
            "technical": (
                f"Computes a {self.fast_period}-period and {self.slow_period}-period "
                f"{self.ma_type} on close prices. Generates a long signal on golden "
                f"cross (fast > slow) and a flat/exit signal on death cross (fast < slow)."
            ),
            "entry_long": (
                "Fast MA crosses above slow MA (golden cross). "
                "Signal strength is proportional to the spread between the two MAs."
            ),
            "entry_short": (
                "Not implemented — this is a long-only strategy suitable for "
                "equities and crypto on Robinhood."
            ),
            "exit_long": "Fast MA crosses below slow MA (death cross).",
            "exit_short": "N/A (long-only).",
            "risk_management": (
                "Position sizing is delegated to the execution module. "
                "The MA spread magnitude serves as a confidence signal — "
                "wider spread = higher conviction."
            ),
        }

    def required_features(self) -> List[str]:
        return []

    def _compute_ma(self, series: pd.Series, period: int) -> pd.Series:
        if self.ma_type == "EMA":
            return series.ewm(span=period, adjust=False).mean()
        return series.rolling(window=period).mean()

    def generate_signals(self, df: pd.DataFrame) -> List[Signal]:
        if len(df) < self.slow_period + 1:
            return []

        close = df["Close"]
        fast_ma = self._compute_ma(close, self.fast_period)
        slow_ma = self._compute_ma(close, self.slow_period)

        signals: List[Signal] = []

        for i in range(self.slow_period, len(df)):
            fast_now = fast_ma.iloc[i]
            slow_now = slow_ma.iloc[i]
            fast_prev = fast_ma.iloc[i - 1]
            slow_prev = slow_ma.iloc[i - 1]

            spread = (fast_now - slow_now) / slow_now if slow_now != 0 else 0.0
            strength = min(abs(spread) * 20, 1.0)

            # Golden cross
            if fast_prev <= slow_prev and fast_now > slow_now:
                signals.append(
                    Signal(
                        timestamp=df.index[i],
                        direction=1,
                        strength=strength,
                        reason=f"Golden cross: {self.fast_period} {self.ma_type} crossed above {self.slow_period} {self.ma_type}",
                        metadata={
                            "fast_ma": round(fast_now, 4),
                            "slow_ma": round(slow_now, 4),
                            "spread_pct": round(spread * 100, 4),
                        },
                    )
                )

            # Death cross
            elif fast_prev >= slow_prev and fast_now < slow_now:
                signals.append(
                    Signal(
                        timestamp=df.index[i],
                        direction=0,
                        strength=strength,
                        reason=f"Death cross: {self.fast_period} {self.ma_type} crossed below {self.slow_period} {self.ma_type}",
                        metadata={
                            "fast_ma": round(fast_now, 4),
                            "slow_ma": round(slow_now, 4),
                            "spread_pct": round(spread * 100, 4),
                        },
                    )
                )

        return signals

    def on_bar(self, bar: pd.Series, position: Optional[Dict] = None) -> Optional[Signal]:
        """For live trading — needs enough history to compute both MAs."""
        df = bar.to_frame().T
        signals = self.generate_signals(df)
        return signals[-1] if signals else None

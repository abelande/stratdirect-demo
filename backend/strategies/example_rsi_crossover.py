"""Example rule-based strategy: RSI Crossover."""

from typing import Dict, List

import pandas as pd

from backend.core.strategy_interface import Signal, StrategyInterface, StrategyParameter


class RSICrossoverStrategy(StrategyInterface):
    """Buys on oversold RSI, sells on overbought RSI."""

    def __init__(self):
        self.rsi_period = 14
        self.overbought = 70
        self.oversold = 30

    def name(self) -> str:
        return "RSI Crossover"

    def version(self) -> str:
        return "1.0.0"

    def parameters(self) -> List[StrategyParameter]:
        return [
            StrategyParameter("rsi_period", "int", 14, "RSI lookback period", 5, 50),
            StrategyParameter("overbought", "float", 70, "RSI level to sell", 60, 90),
            StrategyParameter("oversold", "float", 30, "RSI level to buy", 10, 40),
        ]

    def describe(self) -> Dict[str, str]:
        return {
            "summary": (
                f"Buys when the {self.rsi_period}-period RSI drops below "
                f"{self.oversold} (oversold), sells when RSI rises above "
                f"{self.overbought} (overbought)."
            ),
            "technical": (
                f"Uses a {self.rsi_period}-bar Relative Strength Index. "
                f"Entry signals fire on threshold crossovers. "
                f"No position sizing or risk management built in."
            ),
            "entry_long": f"RSI({self.rsi_period}) crosses below {self.oversold} from above",
            "entry_short": f"RSI({self.rsi_period}) crosses above {self.overbought} from below",
            "exit_long": f"RSI({self.rsi_period}) crosses above {self.overbought}",
            "exit_short": f"RSI({self.rsi_period}) crosses below {self.oversold}",
            "risk_management": "None built-in. Relies on terminal-level position sizing.",
        }

    def required_features(self) -> List[str]:
        return [f"RSI_{self.rsi_period}"]

    def generate_signals(self, df: pd.DataFrame) -> List[Signal]:
        rsi_col = f"RSI_{self.rsi_period}"
        if rsi_col not in df.columns:
            return []

        signals = []
        rsi = df[rsi_col]

        for i in range(1, len(df)):
            prev, curr = rsi.iloc[i - 1], rsi.iloc[i]

            if curr < self.oversold and prev >= self.oversold:
                signals.append(Signal(
                    timestamp=df.index[i],
                    direction=1,
                    strength=min(1.0, (self.oversold - curr) / self.oversold),
                    reason=f"RSI crossed below {self.oversold} ({curr:.1f})",
                ))
            elif curr > self.overbought and prev <= self.overbought:
                signals.append(Signal(
                    timestamp=df.index[i],
                    direction=-1,
                    strength=min(1.0, (curr - self.overbought) / (100 - self.overbought)),
                    reason=f"RSI crossed above {self.overbought} ({curr:.1f})",
                ))

        return signals

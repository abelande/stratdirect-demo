"""Bar-by-bar backtesting engine with PnL tracking, metrics, and buy-and-hold comparison."""

import logging
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any, Dict, List, Optional

import numpy as np
import pandas as pd

from backend.core.strategy_interface import Signal, StrategyInterface
from backend.services.data_service import DataService
from backend.services.feature_service import FeatureService

logger = logging.getLogger(__name__)


@dataclass
class Trade:
    entry_time: pd.Timestamp
    entry_price: float
    direction: int  # 1=long, -1=short
    exit_time: Optional[pd.Timestamp] = None
    exit_price: Optional[float] = None
    pnl: float = 0.0
    pnl_pct: float = 0.0
    bars_held: int = 0


@dataclass
class BacktestState:
    """Mutable state tracked during simulation."""
    position: int = 0  # 1=long, -1=short, 0=flat
    entry_price: float = 0.0
    entry_time: Optional[pd.Timestamp] = None
    bars_in_trade: int = 0
    equity: float = 0.0
    peak_equity: float = 0.0
    trades: List[Trade] = field(default_factory=list)
    equity_curve: List[Dict[str, Any]] = field(default_factory=list)


class BacktestEngine:
    """Vectorized-signal, bar-by-bar PnL simulation engine."""

    def __init__(self, data_service: DataService, feature_service: FeatureService):
        self.data_service = data_service
        self.feature_service = feature_service

    async def run_backtest(
        self,
        run_id: str,
        strategy: StrategyInterface,
        tickers: List[str],
        start_date: str,
        end_date: str,
        initial_capital: float = 100_000.0,
        data_source: str = "csv",
        timeframe: Optional[str] = None,
    ) -> Dict[str, Any]:
        """
        Run a full backtest for a strategy on the given tickers/date range.

        Returns a dict matching BacktestResult schema.
        """
        # Load and merge data for all tickers (single ticker for now)
        ticker = tickers[0]
        if data_source == "live" and timeframe:
            df = self.data_service.fetch_live(ticker, period="max", interval=timeframe)
        else:
            df = self.data_service.load_ticker(ticker)

        # Filter date range
        start = pd.Timestamp(start_date, tz="UTC")
        end = pd.Timestamp(end_date, tz="UTC")
        df = df.loc[start:end]

        if len(df) < 2:
            raise ValueError(f"Insufficient data for {ticker} in [{start_date}, {end_date}]: {len(df)} rows")

        logger.info("Backtest %s: %s on %s, %d bars [%s → %s]",
                     run_id, strategy.name(), ticker, len(df),
                     df.index[0].date(), df.index[-1].date())

        # Build features if strategy needs them
        required = strategy.required_features()
        if required:
            _, full_df, _ = self.feature_service.build_subset(df, required)
            # Merge features back — full_df has OHLCV + features
            df = full_df.loc[df.index[0]:df.index[-1]]

        # Generate signals
        signals = strategy.generate_signals(df)
        logger.info("Strategy produced %d signals", len(signals))

        # Build signal lookup: timestamp → Signal
        signal_map: Dict[pd.Timestamp, Signal] = {s.timestamp: s for s in signals}

        # Run bar-by-bar simulation
        state = BacktestState(equity=initial_capital, peak_equity=initial_capital)
        prices = df["Close"].values
        timestamps = df.index

        for i in range(len(df)):
            ts = timestamps[i]
            price = float(prices[i])
            signal = signal_map.get(ts)

            # Update equity for open position (mark-to-market)
            if state.position != 0:
                state.bars_in_trade += 1

            # Process signal
            if signal is not None:
                self._process_signal(state, signal, price, ts, initial_capital)

            # Record equity
            current_equity = self._mark_to_market(state, price, initial_capital)
            state.equity_curve.append({
                "timestamp": ts.isoformat(),
                "equity": round(current_equity, 2),
            })
            state.peak_equity = max(state.peak_equity, current_equity)

        # Close any open position at the last bar
        if state.position != 0:
            last_price = float(prices[-1])
            last_ts = timestamps[-1]
            self._close_position(state, last_price, last_ts, initial_capital)

        # Compute buy-and-hold curve
        buy_hold = self._buy_and_hold(df, initial_capital)

        # Compute metrics
        metrics = self._compute_metrics(state, initial_capital, len(df))

        # Serialize trades
        trade_records = [
            {
                "entry_time": t.entry_time.isoformat(),
                "exit_time": t.exit_time.isoformat() if t.exit_time else "",
                "direction": t.direction,
                "entry_price": round(t.entry_price, 4),
                "exit_price": round(t.exit_price, 4) if t.exit_price else 0.0,
                "pnl": round(t.pnl, 2),
                "pnl_pct": round(t.pnl_pct, 4),
            }
            for t in state.trades
        ]

        return {
            "run_id": run_id,
            "strategy_id": strategy.name(),
            "tickers": tickers,
            "start_date": start_date,
            "end_date": end_date,
            "metrics": metrics,
            "trades": trade_records,
            "equity_curve": state.equity_curve,
            "buy_hold_curve": buy_hold,
        }

    def _process_signal(
        self,
        state: BacktestState,
        signal: Signal,
        price: float,
        ts: pd.Timestamp,
        capital: float,
    ) -> None:
        """Handle a signal: close opposite positions, open new ones."""
        direction = signal.direction

        # If signal is flat (0) or opposite to current position, close first
        if state.position != 0 and (direction == 0 or direction != state.position):
            self._close_position(state, price, ts, capital)

        # Open new position if direction is non-zero and we're now flat
        if direction != 0 and state.position == 0:
            state.position = direction
            state.entry_price = price
            state.entry_time = ts
            state.bars_in_trade = 0

    def _close_position(
        self,
        state: BacktestState,
        price: float,
        ts: pd.Timestamp,
        capital: float,
    ) -> None:
        """Close the current position and record the trade."""
        if state.position == 0:
            return

        # PnL calculation
        if state.position == 1:  # long
            pnl_pct = (price - state.entry_price) / state.entry_price
        else:  # short
            pnl_pct = (state.entry_price - price) / state.entry_price

        pnl_dollar = pnl_pct * capital

        trade = Trade(
            entry_time=state.entry_time,
            entry_price=state.entry_price,
            direction=state.position,
            exit_time=ts,
            exit_price=price,
            pnl=pnl_dollar,
            pnl_pct=pnl_pct,
            bars_held=state.bars_in_trade,
        )
        state.trades.append(trade)

        # Update equity
        state.equity += pnl_dollar

        # Reset
        state.position = 0
        state.entry_price = 0.0
        state.entry_time = None
        state.bars_in_trade = 0

    def _mark_to_market(self, state: BacktestState, price: float, capital: float) -> float:
        """Compute current equity including unrealized PnL."""
        if state.position == 0:
            return state.equity

        if state.position == 1:
            unrealized = (price - state.entry_price) / state.entry_price * capital
        else:
            unrealized = (state.entry_price - price) / state.entry_price * capital

        return state.equity + unrealized

    def _buy_and_hold(self, df: pd.DataFrame, capital: float) -> List[Dict[str, Any]]:
        """Compute buy-and-hold equity curve for comparison."""
        prices = df["Close"].values
        start_price = float(prices[0])
        curve = []
        for i, ts in enumerate(df.index):
            value = capital * (float(prices[i]) / start_price)
            curve.append({
                "timestamp": ts.isoformat(),
                "value": round(value, 2),
            })
        return curve

    def _compute_metrics(
        self, state: BacktestState, capital: float, total_bars: int
    ) -> Dict[str, Any]:
        """Compute standard backtest metrics."""
        trades = state.trades
        n_trades = len(trades)

        if n_trades == 0:
            return {
                "total_pnl": 0.0,
                "sharpe_ratio": 0.0,
                "max_drawdown": 0.0,
                "win_rate": 0.0,
                "profit_factor": 0.0,
                "total_trades": 0,
                "avg_trade_duration_bars": 0.0,
            }

        # Total PnL
        total_pnl = sum(t.pnl for t in trades)

        # Win rate
        wins = [t for t in trades if t.pnl > 0]
        losses = [t for t in trades if t.pnl <= 0]
        win_rate = len(wins) / n_trades

        # Profit factor
        gross_profit = sum(t.pnl for t in wins) if wins else 0.0
        gross_loss = abs(sum(t.pnl for t in losses)) if losses else 0.0
        profit_factor = (gross_profit / gross_loss) if gross_loss > 0 else float("inf")

        # Sharpe ratio (annualized from trade returns)
        returns = np.array([t.pnl_pct for t in trades])
        if len(returns) > 1 and np.std(returns) > 0:
            # Annualize assuming ~252 trading days
            avg_bars_per_trade = np.mean([t.bars_held for t in trades])
            trades_per_year = (252 * 6.5 * 4) / max(avg_bars_per_trade, 1)  # rough for 15min bars
            sharpe = (np.mean(returns) / np.std(returns)) * np.sqrt(trades_per_year)
        else:
            sharpe = 0.0

        # Max drawdown from equity curve
        equities = [pt["equity"] for pt in state.equity_curve]
        max_dd = self._max_drawdown(equities)

        # Average trade duration
        avg_duration = np.mean([t.bars_held for t in trades])

        return {
            "total_pnl": round(total_pnl, 2),
            "sharpe_ratio": round(float(sharpe), 3),
            "max_drawdown": round(max_dd, 4),
            "win_rate": round(win_rate, 4),
            "profit_factor": round(profit_factor, 3) if profit_factor != float("inf") else 999.99,
            "total_trades": n_trades,
            "avg_trade_duration_bars": round(float(avg_duration), 1),
        }

    @staticmethod
    def _max_drawdown(equity_series: List[float]) -> float:
        """Compute maximum drawdown as a fraction (0.0 to 1.0)."""
        if not equity_series:
            return 0.0
        peak = equity_series[0]
        max_dd = 0.0
        for eq in equity_series:
            peak = max(peak, eq)
            dd = (peak - eq) / peak if peak > 0 else 0.0
            max_dd = max(max_dd, dd)
        return max_dd

    async def run_portfolio_backtest(
        self,
        run_id: str,
        strategies: Dict[str, StrategyInterface],
        tickers: List[str],
        weights: Dict[str, float],
        start_date: str,
        end_date: str,
        initial_capital: float = 100_000.0,
        data_source: str = "csv",
        timeframe: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Run multiple strategies and combine equity curves with weights."""
        results = {}
        for sid, strategy in strategies.items():
            w = weights.get(sid, 1.0 / len(strategies))
            allocated = initial_capital * w
            result = await self.run_backtest(
                run_id=f"{run_id}_{sid}",
                strategy=strategy,
                tickers=tickers,
                start_date=start_date,
                end_date=end_date,
                initial_capital=allocated,
                data_source=data_source,
                timeframe=timeframe,
            )
            results[sid] = result

        # Combine equity curves (sum across strategies)
        combined = self._combine_equity_curves(results, initial_capital)

        return {
            "run_id": run_id,
            "strategy_results": results,
            "combined_equity_curve": combined,
            "initial_capital": initial_capital,
        }

    @staticmethod
    def _combine_equity_curves(
        results: Dict[str, Dict], total_capital: float
    ) -> List[Dict[str, Any]]:
        """Sum equity curves from multiple strategy backtests."""
        all_curves = {}
        for sid, result in results.items():
            for pt in result["equity_curve"]:
                ts = pt["timestamp"]
                if ts not in all_curves:
                    all_curves[ts] = 0.0
                all_curves[ts] += pt["equity"]

        return [
            {"timestamp": ts, "equity": round(eq, 2)}
            for ts, eq in sorted(all_curves.items())
        ]

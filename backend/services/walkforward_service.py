"""Walk-forward simulation: fold-by-fold OOS backtesting with optional purge/embargo."""

import logging
from typing import Any, Dict, List, Optional

import numpy as np
import pandas as pd

from backend.core.strategy_interface import Signal, StrategyInterface
from backend.services.data_service import DataService
from backend.services.feature_service import FeatureService

logger = logging.getLogger(__name__)

# Import myquantlab CV splitter
from cv.cv_walkforward import WalkForwardSplit


class WalkForwardService:
    """Runs walk-forward simulation using myquantlab's WalkForwardSplit."""

    def __init__(self, data_service: DataService, feature_service: FeatureService):
        self.data_service = data_service
        self.feature_service = feature_service

    async def run_walkforward(
        self,
        run_id: str,
        strategy: StrategyInterface,
        tickers: List[str],
        train_size: int = 252,
        test_size: int = 63,
        step: Optional[int] = None,
        expanding: bool = False,
        start_date: Optional[str] = None,
        end_date: Optional[str] = None,
        initial_capital: float = 100_000.0,
        data_source: str = "csv",
        timeframe: Optional[str] = None,
    ) -> Dict[str, Any]:
        """
        Run walk-forward analysis with fold-by-fold backtesting.

        For each fold:
          1. strategy.fit(train_df)  — calibrate on training window
          2. strategy.generate_signals(test_df)  — generate OOS signals
          3. Backtest the OOS signals  — compute per-fold metrics

        Returns WalkForwardResult-shaped dict.
        """
        ticker = tickers[0]
        if str(data_source) == "live":
            df = self.data_service.fetch_live(
                ticker,
                period="max",
                interval=timeframe or "1h",
            )
        else:
            df = self.data_service.load_ticker(ticker)

        if start_date:
            df = df.loc[pd.Timestamp(start_date, tz="UTC"):]
        if end_date:
            df = df.loc[:pd.Timestamp(end_date, tz="UTC")]

        if len(df) < train_size + test_size:
            raise ValueError(
                f"Insufficient data: {len(df)} bars, need at least {train_size + test_size}"
            )

        logger.info(
            "Walk-forward %s: %s on %s, %d bars, train=%d test=%d step=%s expanding=%s",
            run_id, strategy.name(), ticker, len(df),
            train_size, test_size, step, expanding,
        )

        # Build features if strategy needs them
        required = strategy.required_features()
        if required:
            _, full_df, feature_cols = self.feature_service.build_subset(df, required)
            df = full_df.loc[df.index[0]:df.index[-1]]
        else:
            feature_cols = []

        # Create walk-forward splitter
        splitter = WalkForwardSplit(
            train_size=train_size,
            test_size=test_size,
            step=step or test_size,
            expanding=expanding,
        )

        folds: List[Dict[str, Any]] = []
        all_oos_trades = []

        for fold_num, (train_idx, test_idx) in enumerate(splitter.split(df)):
            train_df = df.iloc[train_idx]
            test_df = df.iloc[test_idx]

            fold_info = {
                "fold_number": fold_num,
                "train_start": train_df.index[0].isoformat(),
                "train_end": train_df.index[-1].isoformat(),
                "test_start": test_df.index[0].isoformat(),
                "test_end": test_df.index[-1].isoformat(),
                "train_bars": len(train_idx),
                "test_bars": len(test_idx),
            }

            logger.info(
                "  Fold %d: train[%s → %s] (%d) | test[%s → %s] (%d)",
                fold_num,
                train_df.index[0].date(), train_df.index[-1].date(), len(train_idx),
                test_df.index[0].date(), test_df.index[-1].date(), len(test_idx),
            )

            # 1. Fit strategy on training window
            strategy.fit(train_df)

            # 2. Generate OOS signals
            signals = strategy.generate_signals(test_df)

            # 3. Backtest OOS signals
            fold_metrics = self._backtest_fold(
                test_df, signals, initial_capital,
            )

            fold_info.update(fold_metrics)
            folds.append(fold_info)
            all_oos_trades.extend(fold_metrics.get("trades", []))

        # Aggregate OOS metrics
        agg = self._aggregate_folds(folds)

        return {
            "run_id": run_id,
            "strategy_id": strategy.name(),
            "tickers": tickers,
            "train_size": train_size,
            "test_size": test_size,
            "step": step or test_size,
            "expanding": expanding,
            "folds": folds,
            "aggregate_sharpe": agg["sharpe"],
            "aggregate_pnl": agg["total_pnl"],
            "aggregate_win_rate": agg["win_rate"],
            "aggregate_trades": agg["total_trades"],
            "aggregate_max_drawdown": agg["max_drawdown"],
            "oos_equity_curve": agg["oos_equity_curve"],
        }

    def _backtest_fold(
        self,
        df: pd.DataFrame,
        signals: List[Signal],
        capital: float,
    ) -> Dict[str, Any]:
        """Run a mini-backtest on a single OOS fold."""
        signal_map = {s.timestamp: s for s in signals}

        position = 0
        entry_price = 0.0
        entry_time = None
        bars_held = 0
        equity = capital
        trades = []
        equity_points = []
        prices = df["Close"].values
        timestamps = df.index

        for i in range(len(df)):
            ts = timestamps[i]
            price = float(prices[i])
            sig = signal_map.get(ts)

            if position != 0:
                bars_held += 1

            if sig is not None:
                direction = sig.direction

                # Close opposite or flat
                if position != 0 and (direction == 0 or direction != position):
                    if position == 1:
                        pnl_pct = (price - entry_price) / entry_price
                    else:
                        pnl_pct = (entry_price - price) / entry_price
                    pnl = pnl_pct * capital
                    trades.append({
                        "entry_time": entry_time.isoformat(),
                        "exit_time": ts.isoformat(),
                        "direction": position,
                        "entry_price": round(entry_price, 4),
                        "exit_price": round(price, 4),
                        "pnl": round(pnl, 2),
                        "pnl_pct": round(pnl_pct, 4),
                        "bars_held": bars_held,
                    })
                    equity += pnl
                    position = 0
                    bars_held = 0

                # Open new
                if direction != 0 and position == 0:
                    position = direction
                    entry_price = price
                    entry_time = ts
                    bars_held = 0

            # Mark-to-market
            if position == 0:
                mtm = equity
            elif position == 1:
                mtm = equity + (price - entry_price) / entry_price * capital
            else:
                mtm = equity + (entry_price - price) / entry_price * capital

            equity_points.append({"timestamp": ts.isoformat(), "equity": round(mtm, 2)})

        # Close open position at end
        if position != 0:
            price = float(prices[-1])
            ts = timestamps[-1]
            if position == 1:
                pnl_pct = (price - entry_price) / entry_price
            else:
                pnl_pct = (entry_price - price) / entry_price
            pnl = pnl_pct * capital
            trades.append({
                "entry_time": entry_time.isoformat(),
                "exit_time": ts.isoformat(),
                "direction": position,
                "entry_price": round(entry_price, 4),
                "exit_price": round(price, 4),
                "pnl": round(pnl, 2),
                "pnl_pct": round(pnl_pct, 4),
                "bars_held": bars_held,
            })
            equity += pnl

        # Compute fold metrics
        n_trades = len(trades)
        total_pnl = sum(t["pnl"] for t in trades)
        wins = [t for t in trades if t["pnl"] > 0]
        losses = [t for t in trades if t["pnl"] <= 0]
        win_rate = len(wins) / n_trades if n_trades > 0 else 0.0

        # Sharpe from trade returns
        returns = [t["pnl_pct"] for t in trades]
        if len(returns) > 1 and np.std(returns) > 0:
            sharpe = float(np.mean(returns) / np.std(returns) * np.sqrt(len(returns)))
        else:
            sharpe = 0.0

        # Max drawdown
        equities = [p["equity"] for p in equity_points]
        max_dd = 0.0
        peak = equities[0] if equities else capital
        for eq in equities:
            peak = max(peak, eq)
            dd = (peak - eq) / peak if peak > 0 else 0.0
            max_dd = max(max_dd, dd)

        return {
            "sharpe": round(sharpe, 3),
            "total_pnl": round(total_pnl, 2),
            "win_rate": round(win_rate, 4),
            "total_trades": n_trades,
            "max_drawdown": round(max_dd, 4),
            "trades": trades,
            "equity_points": equity_points,
        }

    @staticmethod
    def _aggregate_folds(folds: List[Dict[str, Any]]) -> Dict[str, Any]:
        """Compute aggregate OOS metrics across all folds."""
        if not folds:
            return {
                "sharpe": 0.0, "total_pnl": 0.0, "win_rate": 0.0,
                "total_trades": 0, "max_drawdown": 0.0, "oos_equity_curve": [],
            }

        total_pnl = sum(f["total_pnl"] for f in folds)
        total_trades = sum(f["total_trades"] for f in folds)

        # Weighted win rate by number of trades
        if total_trades > 0:
            win_rate = sum(f["win_rate"] * f["total_trades"] for f in folds) / total_trades
        else:
            win_rate = 0.0

        # Average Sharpe across folds
        sharpes = [f["sharpe"] for f in folds if f["total_trades"] > 0]
        avg_sharpe = float(np.mean(sharpes)) if sharpes else 0.0

        # Overall max drawdown
        max_dd = max(f["max_drawdown"] for f in folds) if folds else 0.0

        # Concatenate OOS equity curves
        oos_curve = []
        for f in folds:
            oos_curve.extend(f.get("equity_points", []))

        return {
            "sharpe": round(avg_sharpe, 3),
            "total_pnl": round(total_pnl, 2),
            "win_rate": round(win_rate, 4),
            "total_trades": total_trades,
            "max_drawdown": round(max_dd, 4),
            "oos_equity_curve": oos_curve,
        }

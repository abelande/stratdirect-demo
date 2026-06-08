"""Backtest PnL analytics comparison service.

Three comparison modes:
  A. Hypothetical Holdings: specify tickers, pull historical/live data,
     compare buy-and-hold performance against backtest results.
  B. Live Portfolio: connect via broker API to get real portfolio holdings,
     compare live portfolio PnL against backtest results.
  C. Portfolio Comparison: user-defined holdings with buy/sell dates,
     compute equity curves, optional Monte Carlo simulations.
"""

import logging
from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
import pandas as pd

from backend.comparison_config import comparison_settings, ComparisonConfig
from backend.core.checkpoint_manager import CheckpointManager
from backend.core.event_bus import EventBus
from backend.connectors.broker_interface import BrokerInterface
from backend.services.data_service import DataService

logger = logging.getLogger(__name__)

# Module-level price cache: (ticker, start, end, interval) -> DataFrame
_price_cache: Dict[Tuple[str, str, str, str], pd.DataFrame] = {}


def _cache_key(ticker: str, start: str, end: str, interval: str = "1d") -> Tuple[str, str, str, str]:
    return (ticker.upper(), start, end, interval)


class ComparisonService:
    """Compares backtest PnL against hypothetical holdings or live portfolio."""

    def __init__(
        self,
        data_service: DataService,
        checkpoint_mgr: CheckpointManager,
        event_bus: EventBus,
        config: Optional[ComparisonConfig] = None,
    ):
        self.data_service = data_service
        self.checkpoint_mgr = checkpoint_mgr
        self.event_bus = event_bus
        self.config = config or comparison_settings

    # ------------------------------------------------------------------
    # Mode C: Portfolio Comparison (new)
    # ------------------------------------------------------------------

    async def compare_portfolio(
        self,
        holdings: List[Dict[str, Any]],
        include_simulations: bool = False,
    ) -> Dict[str, Any]:
        """Compute equity curves for user-defined holdings.

        For each holding, fetches historical prices via yfinance and computes
        a buy-and-hold equity curve. Returns per-ticker and combined portfolio
        PnL series plus summary metrics.
        """
        per_ticker: Dict[str, Dict[str, Any]] = {}
        combined_pnl: Dict[str, float] = {}  # date -> combined PnL

        for h in holdings:
            ticker = h["ticker"].upper()
            date_bought = h["date_bought"]
            date_held_to = h["date_held_to"]
            use_time = h.get("use_time", False)
            shares = h.get("shares")
            market_value = h.get("market_value")

            # Fetch price data
            interval = "1h" if use_time else "1d"
            df = self._fetch_price_data(ticker, date_bought, date_held_to, interval)
            if df.empty:
                per_ticker[ticker] = {
                    "error": f"No price data for {ticker} in range",
                    "equity_curve": [],
                    "metrics": {},
                }
                continue

            # Get entry/exit prices
            if use_time and h.get("time_bought") and h.get("time_held_to"):
                entry_price = self._get_price_at_time(df, date_bought, h["time_bought"])
                exit_price = self._get_price_at_time(df, date_held_to, h["time_held_to"])
            else:
                entry_price = float(df["Open"].iloc[0])
                exit_price = float(df["Close"].iloc[-1])

            # Determine shares from market_value if needed
            if shares is None and market_value is not None and entry_price > 0:
                shares = market_value / entry_price
            elif shares is None:
                shares = 1.0

            # Build equity curve
            equity_curve = []
            prices = df["Close"] if not use_time else df["Close"]
            for ts, price in prices.items():
                ts_str = ts.isoformat() if hasattr(ts, "isoformat") else str(ts)
                equity = shares * float(price)
                pnl = shares * (float(price) - entry_price)
                equity_curve.append({
                    "timestamp": ts_str,
                    "equity": round(equity, 2),
                    "pnl": round(pnl, 2),
                })
                # Accumulate to combined
                date_key = ts_str[:10]
                combined_pnl[date_key] = combined_pnl.get(date_key, 0.0) + pnl

            # Compute metrics
            equity_values = [p["equity"] for p in equity_curve]
            returns = np.diff(equity_values) / np.array(equity_values[:-1]) if len(equity_values) > 1 else np.array([])
            total_return = (exit_price - entry_price) / entry_price if entry_price > 0 else 0.0
            days_held = max((pd.Timestamp(date_held_to) - pd.Timestamp(date_bought)).days, 1)
            ann_return = (1 + total_return) ** (365.0 / days_held) - 1 if days_held > 0 else 0.0

            per_ticker[ticker] = {
                "equity_curve": equity_curve,
                "entry_price": round(entry_price, 4),
                "exit_price": round(exit_price, 4),
                "shares": round(shares, 4),
                "metrics": {
                    "total_return": round(total_return * 100, 2),
                    "annualized_return": round(ann_return * 100, 2),
                    "max_drawdown": round(self._max_drawdown(equity_values) * 100, 2),
                    "sharpe_ratio": round(self._sharpe_ratio(returns), 4),
                    "total_pnl": round(shares * (exit_price - entry_price), 2),
                },
            }

        # Build combined equity curve
        sorted_dates = sorted(combined_pnl.keys())
        total_initial = sum(
            per_ticker[h["ticker"].upper()]["shares"]
            * per_ticker[h["ticker"].upper()]["entry_price"]
            for h in holdings
            if h["ticker"].upper() in per_ticker and "shares" in per_ticker[h["ticker"].upper()]
        )
        combined_curve = [
            {"timestamp": d, "pnl": round(combined_pnl[d], 2), "equity": round(total_initial + combined_pnl[d], 2)}
            for d in sorted_dates
        ]

        # Combined metrics
        combined_equity = [p["equity"] for p in combined_curve] if combined_curve else []
        combined_returns = np.diff(combined_equity) / np.array(combined_equity[:-1]) if len(combined_equity) > 1 else np.array([])
        total_combined_pnl = combined_pnl[sorted_dates[-1]] if sorted_dates else 0.0
        combined_total_return = total_combined_pnl / total_initial if total_initial > 0 else 0.0

        result: Dict[str, Any] = {
            "per_ticker": per_ticker,
            "combined": {
                "equity_curve": combined_curve,
                "metrics": {
                    "total_return": round(combined_total_return * 100, 2),
                    "max_drawdown": round(self._max_drawdown(combined_equity) * 100, 2) if combined_equity else 0.0,
                    "sharpe_ratio": round(self._sharpe_ratio(combined_returns), 4) if len(combined_returns) > 0 else 0.0,
                    "total_pnl": round(total_combined_pnl, 2),
                },
            },
            "generated_at": datetime.utcnow().isoformat(),
        }

        if include_simulations and combined_equity:
            result["monte_carlo"] = self.run_monte_carlo(combined_returns, combined_equity[-1])
            result["ev_distribution"] = self.compute_ev_distribution(combined_returns, combined_equity[-1])

        return result

    async def compare_vs_saved(
        self,
        run_id: str,
        run_type: str,
        holdings: List[Dict[str, Any]],
        include_simulations: bool = False,
    ) -> Dict[str, Any]:
        """Load a saved backtest/walkforward result and overlay against portfolio equity."""
        # Load saved run output
        output = self.checkpoint_mgr.get_output(run_id)
        if not output:
            raise ValueError(f"No saved {run_type} found for run_id '{run_id}'")

        # Extract saved equity curve
        if run_type == "walkforward":
            saved_curve = output.get("oos_equity_curve", [])
            saved_label = "walkforward"
        else:
            saved_curve = output.get("equity_curve", [])
            saved_label = "backtest"

        # Compute portfolio equity
        portfolio_result = await self.compare_portfolio(holdings, include_simulations)

        # Compute delta/alpha between saved and portfolio
        saved_equity = [p.get("equity", p.get("value", 0)) for p in saved_curve]
        portfolio_equity = [p["equity"] for p in portfolio_result["combined"]["equity_curve"]]

        saved_return = (saved_equity[-1] / saved_equity[0] - 1) if saved_equity and saved_equity[0] > 0 else 0.0
        port_return = portfolio_result["combined"]["metrics"]["total_return"] / 100.0

        delta = {
            "return_delta": round((saved_return - port_return) * 100, 2),
            "alpha": round((saved_return - port_return) * 100, 2),
            "saved_total_return": round(saved_return * 100, 2),
            "portfolio_total_return": round(port_return * 100, 2),
        }

        return {
            "saved_run": {
                "run_id": run_id,
                "run_type": run_type,
                "equity_curve": saved_curve,
                "metrics": output.get("metrics", {}),
            },
            "portfolio": portfolio_result,
            "delta": delta,
            "generated_at": datetime.utcnow().isoformat(),
        }

    # ------------------------------------------------------------------
    # Monte Carlo Simulation (GBM)
    # ------------------------------------------------------------------

    def run_monte_carlo(
        self,
        returns: np.ndarray,
        last_equity: float,
        n_simulations: int = 1000,
        n_days: int = 252,
    ) -> Dict[str, Any]:
        """Run GBM-based Monte Carlo forward simulation.

        Returns percentile bands (10/25/50/75/90) for equity projections.
        """
        if len(returns) < 2:
            return {"bands": {}, "paths": []}

        mu = float(np.mean(returns))
        sigma = float(np.std(returns))

        # Generate GBM paths
        dt = 1.0 / 252
        paths = np.zeros((n_simulations, n_days + 1))
        paths[:, 0] = last_equity

        rng = np.random.default_rng(42)
        for t in range(1, n_days + 1):
            z = rng.standard_normal(n_simulations)
            paths[:, t] = paths[:, t - 1] * np.exp((mu - 0.5 * sigma**2) * dt + sigma * np.sqrt(dt) * z)

        # Compute percentile bands
        percentiles = [10, 25, 50, 75, 90]
        bands: Dict[str, List[float]] = {}
        for p in percentiles:
            band = np.percentile(paths, p, axis=0)
            bands[f"p{p}"] = [round(float(v), 2) for v in band]

        # Sample paths for visualization (every 100th)
        sample_paths = [
            [round(float(v), 2) for v in paths[i]]
            for i in range(0, min(n_simulations, 100), 10)
        ]

        return {
            "bands": bands,
            "sample_paths": sample_paths,
            "n_simulations": n_simulations,
            "n_days": n_days,
            "mu": round(mu, 6),
            "sigma": round(sigma, 6),
        }

    # ------------------------------------------------------------------
    # Expected Value Distribution
    # ------------------------------------------------------------------

    def compute_ev_distribution(
        self,
        returns: np.ndarray,
        last_equity: float,
        n_simulations: int = 10000,
        horizon_days: int = 252,
    ) -> Dict[str, Any]:
        """Compute return distribution histogram, EV, and confidence intervals."""
        if len(returns) < 2:
            return {"histogram": [], "ev": 0.0, "ci_90": [0.0, 0.0], "ci_95": [0.0, 0.0]}

        mu = float(np.mean(returns))
        sigma = float(np.std(returns))

        rng = np.random.default_rng(123)
        # Simulate terminal values
        dt = horizon_days / 252.0
        z = rng.standard_normal(n_simulations)
        terminal = last_equity * np.exp((mu - 0.5 * sigma**2) * dt * 252 + sigma * np.sqrt(dt * 252) * z)
        terminal_returns = (terminal / last_equity - 1) * 100  # percentage returns

        # Histogram
        counts, bin_edges = np.histogram(terminal_returns, bins=50)
        histogram = [
            {"bin_start": round(float(bin_edges[i]), 2), "bin_end": round(float(bin_edges[i + 1]), 2), "count": int(counts[i])}
            for i in range(len(counts))
        ]

        ev = float(np.mean(terminal_returns))
        ci_90 = [float(np.percentile(terminal_returns, 5)), float(np.percentile(terminal_returns, 95))]
        ci_95 = [float(np.percentile(terminal_returns, 2.5)), float(np.percentile(terminal_returns, 97.5))]

        return {
            "histogram": histogram,
            "ev": round(ev, 2),
            "ci_90": [round(v, 2) for v in ci_90],
            "ci_95": [round(v, 2) for v in ci_95],
            "median": round(float(np.median(terminal_returns)), 2),
        }

    # ------------------------------------------------------------------
    # Price data fetching (with cache)
    # ------------------------------------------------------------------

    def _fetch_price_data(
        self, ticker: str, start_date: str, end_date: str, interval: str = "1d"
    ) -> pd.DataFrame:
        """Fetch OHLCV data via yfinance, with dict-based caching."""
        key = _cache_key(ticker, start_date, end_date, interval)
        if key in _price_cache:
            return _price_cache[key]

        try:
            import yfinance as yf

            # Add buffer day to end_date to include the last day
            end_dt = pd.Timestamp(end_date) + timedelta(days=1)
            tk = yf.Ticker(ticker)
            df = tk.history(start=start_date, end=end_dt.strftime("%Y-%m-%d"), interval=interval)
            if df.empty:
                logger.warning("No data returned for %s (%s to %s)", ticker, start_date, end_date)
                return df
            _price_cache[key] = df
            return df
        except Exception as e:
            logger.error("Failed to fetch data for %s: %s", ticker, e)
            return pd.DataFrame()

    def _get_price_at_time(
        self, df: pd.DataFrame, date: str, time_str: str
    ) -> float:
        """Get the closest price to a specific date+time from intraday data."""
        try:
            target = pd.Timestamp(f"{date} {time_str}")
            if df.index.tz is not None:
                target = target.tz_localize(df.index.tz)
            idx = df.index.get_indexer([target], method="nearest")[0]
            return float(df["Close"].iloc[idx])
        except Exception:
            return float(df["Close"].iloc[0])

    # ------------------------------------------------------------------
    # Mode A: Hypothetical Holdings Comparison (existing)
    # ------------------------------------------------------------------

    async def compare_hypothetical(
        self,
        run_id: str,
        backtest_run_id: str,
        comparison_tickers: List[str],
        start_date: str,
        end_date: str,
        initial_capital: float = 100_000.0,
    ) -> Dict[str, Any]:
        """Compare backtest results against buy-and-hold of specified tickers."""
        # Step 1: Retrieve backtest results
        backtest_output = self.checkpoint_mgr.get_output(backtest_run_id)
        if not backtest_output:
            raise ValueError(f"No backtest found for run_id '{backtest_run_id}'")

        backtest_metrics = backtest_output.get("metrics", {})

        # Step 2: Pull historical data and compute buy-and-hold
        comparison_curves: Dict[str, List[Dict[str, Any]]] = {}
        comparison_metrics: Dict[str, Any] = {}

        for ticker in comparison_tickers:
            df = self._fetch_price_data(ticker, start_date, end_date)
            if df.empty:
                continue

            entry_price = float(df["Open"].iloc[0])
            shares = initial_capital / entry_price if entry_price > 0 else 0

            curve = []
            for ts, row in df.iterrows():
                ts_str = ts.isoformat() if hasattr(ts, "isoformat") else str(ts)
                eq = shares * float(row["Close"])
                curve.append({"timestamp": ts_str, "equity": round(eq, 2)})

            comparison_curves[ticker] = curve

            equity_vals = [p["equity"] for p in curve]
            rets = np.diff(equity_vals) / np.array(equity_vals[:-1]) if len(equity_vals) > 1 else np.array([])
            exit_price = float(df["Close"].iloc[-1])
            total_ret = (exit_price - entry_price) / entry_price if entry_price > 0 else 0.0

            comparison_metrics[ticker] = {
                "total_return": round(total_ret * 100, 2),
                "max_drawdown": round(self._max_drawdown(equity_vals) * 100, 2),
                "sharpe_ratio": round(self._sharpe_ratio(rets), 4),
            }

        # Step 3: Compute delta
        delta = self._compute_delta(backtest_metrics, comparison_metrics)

        # Step 4: Build result
        result = {
            "backtest_run_id": backtest_run_id,
            "comparison_mode": "hypothetical",
            "backtest_metrics": backtest_metrics,
            "comparison_metrics": comparison_metrics,
            "delta": delta,
            "equity_curves": {
                "backtest": backtest_output.get("equity_curve", []),
                **comparison_curves,
            },
            "generated_at": datetime.utcnow().isoformat(),
        }

        # Step 5: Emit event
        await self.event_bus.emit("comparison_completed", result)
        return result

    # ------------------------------------------------------------------
    # Mode B: Live Portfolio Comparison (existing)
    # ------------------------------------------------------------------

    async def compare_live_portfolio(
        self,
        run_id: str,
        backtest_run_id: str,
        broker: Optional[BrokerInterface] = None,
    ) -> Dict[str, Any]:
        """Compare backtest results against the live broker portfolio."""
        backtest_output = self.checkpoint_mgr.get_output(backtest_run_id)
        if not backtest_output:
            raise ValueError(f"No backtest found for run_id '{backtest_run_id}'")

        if not broker or not broker.is_connected():
            raise ValueError("Broker not connected")

        positions = await broker.get_positions()
        account_value = await broker.get_account_value()

        portfolio_snapshot = self._build_portfolio_snapshot(positions, account_value)
        backtest_metrics = backtest_output.get("metrics", {})

        live_metrics = {
            "account_value": account_value,
            "num_positions": len(positions),
            "total_unrealized_pnl": sum(p.get("unrealized_pnl", 0) for p in positions),
        }

        delta = self._compute_delta(backtest_metrics, live_metrics)

        result = {
            "backtest_run_id": backtest_run_id,
            "comparison_mode": "live_portfolio",
            "backtest_metrics": backtest_metrics,
            "comparison_metrics": live_metrics,
            "delta": delta,
            "equity_curves": {
                "backtest": backtest_output.get("equity_curve", []),
            },
            "portfolio_snapshot": portfolio_snapshot,
            "generated_at": datetime.utcnow().isoformat(),
        }

        await self.event_bus.emit("comparison_completed", result)
        return result

    def _build_portfolio_snapshot(
        self, positions: List[Dict], account_value: float
    ) -> Dict[str, Any]:
        """Build a structured snapshot of the current live portfolio."""
        holdings = []
        for p in positions:
            val = p.get("quantity", 0) * p.get("current_price", p.get("avg_price", 0))
            holdings.append({
                "ticker": p.get("ticker", ""),
                "quantity": p.get("quantity", 0),
                "avg_price": p.get("avg_price", 0),
                "current_price": p.get("current_price"),
                "market_value": round(val, 2),
                "weight": round(val / account_value * 100, 2) if account_value > 0 else 0,
                "unrealized_pnl": p.get("unrealized_pnl", 0),
            })
        return {
            "account_value": account_value,
            "holdings": holdings,
            "snapshot_at": datetime.utcnow().isoformat(),
        }

    # ------------------------------------------------------------------
    # Shared utilities
    # ------------------------------------------------------------------

    def _compute_delta(
        self, backtest_metrics: Dict[str, Any], comparison_metrics: Dict[str, Any]
    ) -> Dict[str, Any]:
        """Compute difference between backtest and comparison metrics."""
        delta: Dict[str, Any] = {}
        for key in backtest_metrics:
            bt_val = backtest_metrics.get(key)
            cmp_val = comparison_metrics.get(key)
            if isinstance(bt_val, (int, float)) and isinstance(cmp_val, (int, float)):
                delta[key] = round(bt_val - cmp_val, 4)
        return delta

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

    @staticmethod
    def _sharpe_ratio(returns: np.ndarray, periods_per_year: float = 252.0) -> float:
        """Compute annualized Sharpe ratio from a return series."""
        if len(returns) < 2 or np.std(returns) == 0:
            return 0.0
        return float(np.mean(returns) / np.std(returns) * np.sqrt(periods_per_year))

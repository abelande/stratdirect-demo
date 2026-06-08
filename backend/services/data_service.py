"""Load and normalize OHLCV data for the pipeline."""

import logging
from pathlib import Path
from typing import Optional

import numpy as np
import pandas as pd

from backend.config import settings

logger = logging.getLogger(__name__)

# myquantlab expects title-case columns
_COLUMN_MAP = {
    "time": "time",
    "open": "Open",
    "high": "High",
    "low": "Low",
    "close": "Close",
    "volume": "Volume",
}


class DataService:
    """Loads CSV data and normalizes to the format myquantlab expects."""

    def __init__(self, data_dir: Optional[Path] = None):
        self.data_dir = data_dir or settings.myquantlab_data_path

    def load_csv(self, path: str | Path) -> pd.DataFrame:
        """Load a CSV file and normalize to DatetimeIndex + title-case OHLCV."""
        df = pd.read_csv(path)

        # Normalize column names to title case
        rename = {}
        for col in df.columns:
            lower = col.lower()
            if lower in _COLUMN_MAP:
                rename[col] = _COLUMN_MAP[lower]
        if rename:
            df = df.rename(columns=rename)

        # Convert timestamp to DatetimeIndex
        if "time" in df.columns:
            # Try unix seconds first, then standard datetime parsing
            sample = df["time"].iloc[0]
            if isinstance(sample, (int, float, np.integer, np.floating)) or (
                isinstance(sample, str) and sample.replace(".", "").isdigit()
            ):
                df.index = pd.to_datetime(df["time"], unit="s", utc=True)
            else:
                df.index = pd.to_datetime(df["time"], utc=True)
            df = df.drop(columns=["time"])
        elif not isinstance(df.index, pd.DatetimeIndex):
            df.index = pd.to_datetime(df.index, utc=True)

        df = df.sort_index()
        df = df[~df.index.duplicated(keep="first")]

        required = ["Open", "High", "Low", "Close"]
        missing = [c for c in required if c not in df.columns]
        if missing:
            raise ValueError(f"Missing required columns: {missing}")

        return df

    def list_available(self) -> list[dict]:
        """List all CSV files in the data directory."""
        files = []
        for p in sorted(self.data_dir.glob("*.csv")):
            files.append({
                "filename": p.name,
                "path": str(p),
                "size_mb": round(p.stat().st_size / 1e6, 2),
            })
        return files

    def load_ticker(self, ticker: str) -> pd.DataFrame:
        """Find and load data for a ticker. Checks CSV files first, falls back to yfinance."""
        # Strip .csv extension if user passed the full filename
        search = ticker.strip()
        if search.lower().endswith(".csv"):
            search = search[:-4]

        # Try exact filename match first, then substring match
        for p in self.data_dir.glob("*.csv"):
            if p.stem.upper() == search.upper():
                return self.load_csv(p)
        for p in self.data_dir.glob("*.csv"):
            if search.upper() in p.stem.upper():
                return self.load_csv(p)

        # Fall back to yfinance
        logger.info("No CSV found for '%s', trying yfinance...", ticker)
        try:
            return self.fetch_live(ticker)
        except Exception as e:
            raise FileNotFoundError(
                f"No CSV file found matching ticker '{ticker}' in {self.data_dir} "
                f"and yfinance download failed: {e}"
            )

    # ------------------------------------------------------------------
    # yfinance live data methods
    # ------------------------------------------------------------------

    def fetch_live(
        self, ticker: str, period: str = "1y", interval: str = "1h"
    ) -> pd.DataFrame:
        """Download OHLCV data via yfinance and normalize to standard format."""
        import yfinance as yf

        logger.info("Fetching yfinance data: %s period=%s interval=%s", ticker, period, interval)
        tk = yf.Ticker(ticker)
        df = tk.history(period=period, interval=interval)

        if df.empty:
            raise ValueError(f"yfinance returned no data for {ticker} (period={period}, interval={interval})")

        # yfinance returns title-case columns already (Open, High, Low, Close, Volume)
        # Ensure UTC timezone
        if df.index.tz is None:
            df.index = df.index.tz_localize("UTC")
        else:
            df.index = df.index.tz_convert("UTC")

        # Keep only OHLCV columns
        keep = [c for c in ["Open", "High", "Low", "Close", "Volume"] if c in df.columns]
        df = df[keep]

        # Drop dividends/stock splits columns if present
        df = df.sort_index()
        df = df[~df.index.duplicated(keep="first")]

        return df

    def fetch_realtime_quote(self, ticker: str) -> dict:
        """Return latest price, change, and volume for a ticker via yfinance."""
        import yfinance as yf

        tk = yf.Ticker(ticker)
        info = tk.fast_info

        try:
            last_price = float(info.last_price)
        except Exception:
            last_price = 0.0

        try:
            prev_close = float(info.previous_close)
        except Exception:
            prev_close = last_price

        try:
            volume = int(info.last_volume)
        except Exception:
            volume = 0

        change = last_price - prev_close
        change_pct = (change / prev_close * 100) if prev_close else 0.0

        return {
            "ticker": ticker.upper(),
            "price": round(last_price, 4),
            "change": round(change, 4),
            "change_pct": round(change_pct, 4),
            "volume": volume,
            "previous_close": round(prev_close, 4),
        }

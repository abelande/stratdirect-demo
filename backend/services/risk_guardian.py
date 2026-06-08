"""Risk Guardian — enforces trading discipline and prop firm rules.

Sits between strategy signals and order execution. Every order request
passes through check_order(). If any rule is violated, the order is
blocked and logged.
"""

import logging
from datetime import datetime, time, timezone
from typing import Dict, Optional, Tuple

logger = logging.getLogger(__name__)


class RiskGuardian:
    """Pre-trade risk gate for prop firm (TopStepX) and playbook rules."""

    def __init__(self, config: Optional[dict] = None):
        cfg = config or {}
        self.max_daily_loss: float = cfg.get("max_daily_loss", 500.0)
        self.max_trades_per_day: int = cfg.get("max_trades_per_day", 6)
        self.max_open_positions: int = cfg.get("max_open_positions", 2)
        self.trailing_drawdown: float = cfg.get("trailing_drawdown", 2000.0)
        self.max_consecutive_losses: int = cfg.get("max_consecutive_losses", 3)
        self.cooldown_minutes: int = cfg.get("cooldown_minutes", 15)

        # Trading hours (ET assumed) — CME futures: 18:00–17:00 next day
        start_str = cfg.get("trading_hours_start", "18:00")
        end_str = cfg.get("trading_hours_end", "17:00")
        h, m = map(int, start_str.split(":"))
        self.trading_start = time(h, m)
        h, m = map(int, end_str.split(":"))
        self.trading_end = time(h, m)

        # Per-instrument size limits
        self.max_position_size: Dict[str, int] = cfg.get("max_position_size", {
            "default": 2, "ES": 2, "NQ": 2,
            "MES": 5, "MNQ": 5, "CL": 1, "GC": 1,
        })

        # Running state — reset daily
        self.daily_pnl: float = 0.0
        self.daily_trade_count: int = 0
        self.open_position_count: int = 0
        self.consecutive_losses: int = 0
        self.balance_high_water: float = 0.0
        self.locked_out: bool = False
        self.lockout_reason: str = ""
        self._last_reset_date: Optional[str] = None

    # ------------------------------------------------------------------
    # Core gate
    # ------------------------------------------------------------------

    def check_order(self, signal: dict) -> Tuple[bool, str]:
        """Returns (allowed, reason). If not allowed, reason explains why."""
        self._auto_reset_if_new_day()

        if self.locked_out:
            return False, f"LOCKED OUT: {self.lockout_reason}"

        # Trading hours
        now = datetime.now(timezone.utc)
        # Rough ET approximation (UTC-4 / UTC-5)
        et_hour = (now.hour - 4) % 24
        current_time = time(et_hour, now.minute)
        if self.trading_start <= self.trading_end:
            # Same-day window (e.g. 09:30–16:00)
            in_hours = self.trading_start <= current_time <= self.trading_end
        else:
            # Overnight window (e.g. 18:00–17:00): allowed if after start OR before end
            in_hours = current_time >= self.trading_start or current_time <= self.trading_end
        if not in_hours:
            return False, f"Outside trading hours ({self.trading_start}-{self.trading_end} ET)"

        # Daily loss limit
        if self.daily_pnl <= -abs(self.max_daily_loss):
            self.locked_out = True
            self.lockout_reason = f"Daily loss limit hit: ${self.daily_pnl:.2f}"
            return False, self.lockout_reason

        # Trade count
        if self.daily_trade_count >= self.max_trades_per_day:
            return False, f"Max trades/day reached: {self.daily_trade_count}"

        # Open positions
        if self.open_position_count >= self.max_open_positions:
            return False, f"Max open positions: {self.open_position_count}"

        # Position size
        ticker = signal.get("ticker", "")
        size = signal.get("quantity", 1)
        base = "".join(c for c in ticker if c.isalpha()).upper()
        max_size = self.max_position_size.get(
            base, self.max_position_size.get("default", 5)
        )
        if size > max_size:
            return False, f"Position size {size} exceeds max {max_size} for {ticker}"

        # Consecutive losses cooldown
        if self.consecutive_losses >= self.max_consecutive_losses:
            return False, f"Consecutive loss limit ({self.consecutive_losses}), cooling down"

        return True, "OK"

    # ------------------------------------------------------------------
    # State updates
    # ------------------------------------------------------------------

    def on_trade_closed(self, pnl: float) -> None:
        self.daily_pnl += pnl
        self.daily_trade_count += 1
        if pnl < 0:
            self.consecutive_losses += 1
        else:
            self.consecutive_losses = 0

        logger.info(
            "RiskGuardian: trade closed pnl=%.2f | daily_pnl=%.2f | trades=%d | consec_loss=%d",
            pnl, self.daily_pnl, self.daily_trade_count, self.consecutive_losses,
        )

    def on_position_opened(self) -> None:
        self.open_position_count += 1

    def on_position_closed(self) -> None:
        self.open_position_count = max(0, self.open_position_count - 1)

    def on_balance_update(self, balance: float) -> None:
        if balance > self.balance_high_water:
            self.balance_high_water = balance
        floor = self.balance_high_water - self.trailing_drawdown
        if balance <= floor:
            self.locked_out = True
            self.lockout_reason = (
                f"Trailing drawdown breach: balance=${balance:.2f}, floor=${floor:.2f}"
            )
            logger.warning("RiskGuardian: %s", self.lockout_reason)

    def sync_positions(self, count: int) -> None:
        self.open_position_count = count

    # ------------------------------------------------------------------
    # Daily reset
    # ------------------------------------------------------------------

    def reset_daily(self) -> None:
        self.daily_pnl = 0.0
        self.daily_trade_count = 0
        self.consecutive_losses = 0
        self.locked_out = False
        self.lockout_reason = ""
        self._last_reset_date = datetime.now(timezone.utc).strftime("%Y-%m-%d")
        logger.info("RiskGuardian: daily counters reset")

    def _auto_reset_if_new_day(self) -> None:
        today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
        if self._last_reset_date != today:
            self.reset_daily()

    # ------------------------------------------------------------------
    # Status for API
    # ------------------------------------------------------------------

    def get_status(self) -> dict:
        return {
            "locked_out": self.locked_out,
            "lockout_reason": self.lockout_reason,
            "daily_pnl": self.daily_pnl,
            "daily_trade_count": self.daily_trade_count,
            "max_trades_per_day": self.max_trades_per_day,
            "open_positions": self.open_position_count,
            "max_open_positions": self.max_open_positions,
            "consecutive_losses": self.consecutive_losses,
            "balance_high_water": self.balance_high_water,
        }

"""Position Tracker — polls broker for position and balance updates.

Runs as a background task during active trading, emitting events and
syncing state with the Risk Guardian.
"""

import asyncio
import logging
from typing import Optional

from backend.core.event_bus import EventBus
from backend.connectors.broker_interface import BrokerInterface
from backend.services.risk_guardian import RiskGuardian

logger = logging.getLogger(__name__)


class PositionTracker:
    """Polls broker positions and balance, syncs with RiskGuardian."""

    def __init__(
        self,
        risk_guardian: RiskGuardian,
        event_bus: EventBus,
        position_poll_interval: float = 1.5,
        balance_poll_interval: float = 5.0,
    ):
        self.risk = risk_guardian
        self.event_bus = event_bus
        self.position_interval = position_poll_interval
        self.balance_interval = balance_poll_interval

        self._task: Optional[asyncio.Task] = None
        self._running = False

    def start(self, broker: BrokerInterface) -> None:
        if self._running:
            return
        self._running = True
        self._task = asyncio.create_task(self._poll_loop(broker))
        logger.info("PositionTracker started")

    async def stop(self) -> None:
        self._running = False
        if self._task:
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass
            self._task = None
        logger.info("PositionTracker stopped")

    async def _poll_loop(self, broker: BrokerInterface) -> None:
        cycle = 0
        consecutive_failures = 0

        while self._running:
            try:
                await asyncio.sleep(self.position_interval)
                cycle += 1

                # Poll positions
                try:
                    positions = await broker.get_positions()
                    self.risk.sync_positions(len(positions))
                    await self.event_bus.emit("position_update", positions)
                    consecutive_failures = 0
                except Exception:
                    consecutive_failures += 1
                    logger.warning("Position poll failed (%d consecutive)", consecutive_failures)

                # Poll balance less frequently
                if cycle % int(self.balance_interval / self.position_interval) == 0:
                    try:
                        balance = await broker.get_account_value()
                        self.risk.on_balance_update(balance)
                    except Exception:
                        logger.warning("Balance poll failed")

                # Safety: pause trading on repeated failures
                if consecutive_failures >= 3:
                    logger.error("3 consecutive position poll failures — pausing new orders")
                    self.risk.locked_out = True
                    self.risk.lockout_reason = "Position data stale (3 poll failures)"

            except asyncio.CancelledError:
                break
            except Exception:
                logger.debug("PositionTracker loop error (non-fatal)")

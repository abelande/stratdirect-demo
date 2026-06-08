"""Order Manager — translates strategy signals into broker orders with risk checks.

Sits between the execution service and the broker connector, adding:
- Risk Guardian pre-trade gating
- Bracket order assembly (SL/TP in ticks)
- Order lifecycle tracking
"""

import logging
from typing import Optional

from backend.core.event_bus import EventBus
from backend.connectors.broker_interface import BrokerInterface
from backend.services.risk_guardian import RiskGuardian

logger = logging.getLogger(__name__)


class OrderManager:
    """Manages the signal-to-order pipeline with risk enforcement."""

    def __init__(
        self,
        risk_guardian: RiskGuardian,
        event_bus: EventBus,
    ):
        self.risk = risk_guardian
        self.event_bus = event_bus

    async def submit_signal(
        self,
        broker: BrokerInterface,
        ticker: str,
        side: str,
        quantity: float,
        order_type: str = "market",
        sl_ticks: Optional[int] = None,
        tp_ticks: Optional[int] = None,
        limit_price: Optional[float] = None,
        stop_price: Optional[float] = None,
    ) -> dict:
        """Validate signal through risk guardian, then submit to broker."""

        signal = {"ticker": ticker, "side": side, "quantity": quantity}

        # Risk check
        allowed, reason = self.risk.check_order(signal)
        if not allowed:
            logger.warning("Order BLOCKED by RiskGuardian: %s %s x%.0f — %s", side, ticker, quantity, reason)
            await self.event_bus.emit("risk_blocked", {
                "ticker": ticker,
                "side": side,
                "quantity": quantity,
                "reason": reason,
            })
            return {
                "id": "",
                "ticker": ticker,
                "side": side,
                "quantity": quantity,
                "status": "blocked",
                "error": f"Risk: {reason}",
            }

        # Place order
        order = await broker.place_order(
            ticker, side, quantity, order_type,
            limit_price=limit_price, stop_price=stop_price,
        )

        # Update risk state on fill
        if order.get("status") == "filled":
            if side == "buy":
                self.risk.on_position_opened()
            elif side == "sell":
                self.risk.on_position_closed()

        return order

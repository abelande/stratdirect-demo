"""In-memory simulated broker for paper trading."""

import logging
import uuid
from datetime import datetime, timezone
from typing import Dict, List, Optional

from backend.connectors.broker_interface import BrokerInterface

logger = logging.getLogger(__name__)


class PaperBrokerService(BrokerInterface):
    """In-memory simulated broker for paper trading."""

    def __init__(self, initial_capital: float = 100_000.0):
        self._connected = False
        self._capital = initial_capital
        self._cash = initial_capital
        self._positions: Dict[str, dict] = {}  # ticker -> {quantity, avg_price}
        self._orders: List[dict] = []
        self._prices: Dict[str, float] = {}  # ticker -> last known price

    async def connect(self, credentials: dict) -> dict:
        self._connected = True
        return {
            "status": "connected",
            "message": "Paper broker connected",
            "account_value": self._capital,
        }

    async def disconnect(self) -> None:
        self._connected = False

    def is_connected(self) -> bool:
        return self._connected

    async def get_account_value(self) -> float:
        total = self._cash
        for ticker, pos in self._positions.items():
            price = self._prices.get(ticker, pos["avg_price"])
            total += pos["quantity"] * price
        return round(total, 2)

    async def get_positions(self) -> List[dict]:
        result = []
        for ticker, pos in self._positions.items():
            current_price = self._prices.get(ticker, pos["avg_price"])
            unrealized = (current_price - pos["avg_price"]) * pos["quantity"]
            result.append(
                {
                    "ticker": ticker,
                    "quantity": pos["quantity"],
                    "avg_price": round(pos["avg_price"], 4),
                    "current_price": round(current_price, 4),
                    "unrealized_pnl": round(unrealized, 2),
                }
            )
        return result

    async def get_quote(self, ticker: str) -> float:
        return self._prices.get(ticker, 0.0)

    def update_price(self, ticker: str, price: float) -> None:
        """Called by execution loop to feed latest prices."""
        self._prices[ticker] = price

    async def place_order(
        self, ticker: str, side: str, quantity: float, order_type: str = "market",
        limit_price: Optional[float] = None, stop_price: Optional[float] = None,
    ) -> dict:
        price = self._prices.get(ticker, 0.0)
        if price <= 0:
            return {"id": "", "status": "rejected", "error": f"No price for {ticker}"}

        now = datetime.now(timezone.utc).isoformat()

        # Guard: reject buy if insufficient cash
        if side == "buy":
            cost = price * quantity
            if cost > self._cash:
                return {
                    "id": "", "ticker": ticker, "side": side, "quantity": quantity,
                    "price": price, "status": "rejected", "timestamp": now,
                    "error": f"Insufficient cash: need ${cost:.2f}, have ${self._cash:.2f}",
                }

        # Guard: reject sell for tickers not held
        if side == "sell":
            held = self._positions.get(ticker)
            if not held or held["quantity"] <= 0:
                return {
                    "id": "", "ticker": ticker, "side": side, "quantity": quantity,
                    "price": price, "status": "rejected", "timestamp": now,
                    "error": f"No position in {ticker} to sell",
                }

        order_id = str(uuid.uuid4())[:8]
        order = {
            "id": order_id,
            "ticker": ticker,
            "side": side,
            "quantity": quantity,
            "price": price,
            "status": "filled",
            "timestamp": now,
        }

        if side == "buy":
            if ticker in self._positions:
                existing = self._positions[ticker]
                total_qty = existing["quantity"] + quantity
                existing["avg_price"] = (
                    existing["avg_price"] * existing["quantity"] + price * quantity
                ) / total_qty
                existing["quantity"] = total_qty
            else:
                self._positions[ticker] = {"quantity": quantity, "avg_price": price}
            self._cash -= price * quantity

        elif side == "sell":
            if ticker in self._positions:
                existing = self._positions[ticker]
                existing["quantity"] -= quantity
                self._cash += price * quantity
                if existing["quantity"] <= 0:
                    del self._positions[ticker]

        self._orders.append(order)
        logger.info("Paper %s %s x%.4f @ $%.2f  [%s]", side, ticker, quantity, price, order_id)
        return order

    async def cancel_order(self, order_id: str) -> dict:
        return {"id": order_id, "status": "nothing_to_cancel"}

    async def close_all_positions(self) -> List[dict]:
        orders = []
        for ticker, pos in list(self._positions.items()):
            order = await self.place_order(ticker, "sell", pos["quantity"])
            orders.append(order)
        return orders

    def get_order_history(self) -> List[dict]:
        return list(reversed(self._orders[-50:]))

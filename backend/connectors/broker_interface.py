"""Abstract broker interface contract."""

from abc import ABC, abstractmethod
from typing import List, Optional


class BrokerInterface(ABC):
    """Abstract broker contract."""

    @abstractmethod
    async def connect(self, credentials: dict) -> dict:
        """Connect to broker. Returns {status, message, account_value?}."""
        ...

    @abstractmethod
    async def disconnect(self) -> None:
        ...

    @abstractmethod
    def is_connected(self) -> bool:
        ...

    @abstractmethod
    async def get_account_value(self) -> float:
        ...

    @abstractmethod
    async def get_positions(self) -> List[dict]:
        ...

    @abstractmethod
    async def get_quote(self, ticker: str) -> float:
        ...

    @abstractmethod
    async def place_order(
        self, ticker: str, side: str, quantity: float, order_type: str = "market",
        limit_price: Optional[float] = None, stop_price: Optional[float] = None,
    ) -> dict:
        """Place an order. Returns Order-compatible dict."""
        ...

    @abstractmethod
    async def cancel_order(self, order_id: str) -> dict:
        ...

    @abstractmethod
    async def close_all_positions(self) -> List[dict]:
        """Kill switch: close everything."""
        ...

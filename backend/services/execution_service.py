"""Async execution loop for live/paper trading."""

import asyncio
import logging
from datetime import datetime, timezone
from typing import Optional

import pandas as pd

from backend.core.event_bus import EventBus
from backend.core.strategy_interface import StrategyInterface
from backend.connectors.broker_interface import BrokerInterface
from backend.connectors.paper_broker import PaperBrokerService
from backend.connectors.tradingview_paper_connector import TradingViewPaperConnector
from backend.connectors.robinhood_broker import RobinhoodBrokerService
from backend.connectors.projectx_connector import ProjectXConnector
from backend.services.data_service import DataService
from backend.services.feature_service import FeatureService
from backend.services.risk_guardian import RiskGuardian
from backend.services.order_manager import OrderManager
from backend.services.position_tracker import PositionTracker

logger = logging.getLogger(__name__)


class ExecutionService:
    """Manages broker connection and the async trading loop."""

    def __init__(
        self,
        event_bus: EventBus,
        data_service: DataService,
        feature_service: FeatureService,
    ):
        self.event_bus = event_bus
        self.data_service = data_service
        self.feature_service = feature_service

        self._broker: Optional[BrokerInterface] = None
        self._broker_type: str = "paper"  # "paper" | "robinhood" | "projectx"
        self._strategy: Optional[StrategyInterface] = None
        self._ticker: str = ""
        self._interval: int = 900
        self._paper_mode: bool = True
        self._execution_mode: str = "paper"  # "paper" | "livesim" | "live"
        self._timeframe: Optional[str] = None
        self._loop_task: Optional[asyncio.Task] = None
        self._is_trading: bool = False
        self._last_signal: Optional[dict] = None
        self._signal_history: list = []

        # ProjectX-specific services (initialized on connect)
        self._risk_guardian: Optional[RiskGuardian] = None
        self._order_manager: Optional[OrderManager] = None
        self._position_tracker: Optional[PositionTracker] = None

    # ------------------------------------------------------------------
    # Broker connection
    # ------------------------------------------------------------------

    async def connect_broker(
        self,
        credentials: dict,
        paper_mode: bool = True,
        broker_type: str = "robinhood",
    ) -> dict:
        """Connect to paper, TradingView paper, Robinhood, or ProjectX broker."""
        self._paper_mode = paper_mode
        self._broker_type = broker_type if not paper_mode else "paper"

        if paper_mode and broker_type == "tradingview":
            self._broker_type = "tradingview"
            self._broker = TradingViewPaperConnector()
        elif paper_mode:
            self._broker = PaperBrokerService()
        elif broker_type == "projectx":
            self._broker = ProjectXConnector(
                api_url=credentials.get("api_url", "https://api.topstepx.com")
            )
            # Initialize risk guardian and order manager for ProjectX
            risk_config = credentials.get("risk_config", {})
            self._risk_guardian = RiskGuardian(risk_config)
            self._order_manager = OrderManager(self._risk_guardian, self.event_bus)
            self._position_tracker = PositionTracker(
                self._risk_guardian, self.event_bus
            )
        else:
            self._broker = RobinhoodBrokerService()

        result = await self._broker.connect(credentials)

        if result.get("status") == "connected":
            # Initialize risk guardian balance tracking
            if self._risk_guardian and result.get("account_value"):
                self._risk_guardian.balance_high_water = result["account_value"]

            await self.event_bus.emit(
                "execution_status",
                {
                    "is_connected": True,
                    "is_trading": False,
                    "paper_mode": paper_mode,
                    "account_value": result.get("account_value"),
                    "broker_type": self._broker_type,
                },
            )

        return result

    async def disconnect_broker(self) -> None:
        if self._is_trading:
            await self.stop_trading()
        if self._position_tracker:
            await self._position_tracker.stop()
            self._position_tracker = None
        self._risk_guardian = None
        self._order_manager = None
        if self._broker:
            await self._broker.disconnect()
            self._broker = None
        self._broker_type = "paper"
        await self.event_bus.emit(
            "execution_status",
            {
                "is_connected": False,
                "is_trading": False,
                "paper_mode": self._paper_mode,
                "account_value": None,
                "broker_type": "paper",
            },
        )

    # ------------------------------------------------------------------
    # Trading loop control
    # ------------------------------------------------------------------

    async def start_trading(
        self,
        strategy: StrategyInterface,
        ticker: str,
        interval_seconds: int = 900,
        execution_mode: str = "paper",
        timeframe: Optional[str] = None,
    ) -> dict:
        if not self._broker or not self._broker.is_connected():
            return {"status": "error", "message": "Broker not connected"}
        if self._is_trading:
            return {"status": "error", "message": "Trading already active"}

        self._strategy = strategy
        self._ticker = ticker
        self._interval = interval_seconds
        self._execution_mode = execution_mode
        self._timeframe = timeframe
        self._paper_mode = execution_mode != "live"
        self._is_trading = True
        self._signal_history = []

        self._loop_task = asyncio.create_task(self._trading_loop())

        # Start position tracker for ProjectX
        if self._position_tracker and self._broker:
            self._position_tracker.start(self._broker)

        account_value = await self._broker.get_account_value()
        await self.event_bus.emit(
            "execution_status",
            {
                "is_connected": True,
                "is_trading": True,
                "paper_mode": self._paper_mode,
                "account_value": account_value,
                "broker_type": self._broker_type,
            },
        )

        logger.info(
            "Trading started: %s on %s every %ds (paper=%s)",
            strategy.name(),
            ticker,
            interval_seconds,
            self._paper_mode,
        )
        return {"status": "started", "ticker": ticker, "interval": interval_seconds}

    async def stop_trading(self) -> dict:
        self._is_trading = False
        if self._position_tracker:
            await self._position_tracker.stop()
        if self._loop_task:
            self._loop_task.cancel()
            try:
                await self._loop_task
            except asyncio.CancelledError:
                pass
            self._loop_task = None

        account_value = None
        if self._broker and self._broker.is_connected():
            account_value = await self._broker.get_account_value()

        await self.event_bus.emit(
            "execution_status",
            {
                "is_connected": self._broker.is_connected() if self._broker else False,
                "is_trading": False,
                "paper_mode": self._paper_mode,
                "account_value": account_value,
                "broker_type": self._broker_type,
            },
        )
        logger.info("Trading stopped")
        return {"status": "stopped"}

    # ------------------------------------------------------------------
    # Kill switch
    # ------------------------------------------------------------------

    async def kill_all(self) -> dict:
        """Emergency: stop trading + close all positions."""
        await self.stop_trading()

        if not self._broker or not self._broker.is_connected():
            return {"status": "error", "message": "Broker not connected"}

        orders = await self._broker.close_all_positions()

        for order in orders:
            await self.event_bus.emit("trade_executed", order)

        await self.event_bus.emit(
            "position_update", await self._broker.get_positions()
        )

        logger.warning("KILL SWITCH: closed %d positions", len(orders))
        return {"status": "killed", "orders_placed": len(orders), "orders": orders}

    # ------------------------------------------------------------------
    # Core loop
    # ------------------------------------------------------------------

    async def _trading_loop(self) -> None:
        logger.info(
            "Loop started: %s every %ds (paper=%s)",
            self._ticker,
            self._interval,
            self._paper_mode,
        )

        while self._is_trading:
            try:
                await self._tick()
            except asyncio.CancelledError:
                break
            except Exception:
                logger.exception("Error in trading loop tick")
                await self.event_bus.emit(
                    "execution_error",
                    {
                        "message": "Trading loop error — see server logs",
                        "timestamp": datetime.now(timezone.utc).isoformat(),
                    },
                )

            try:
                await asyncio.sleep(self._interval)
            except asyncio.CancelledError:
                break

        logger.info("Loop exited")

    async def _tick(self) -> None:
        """Single iteration: data -> features -> signal -> execute -> broadcast."""
        now = datetime.now(timezone.utc)

        # 1. Fetch latest price — livesim uses real yfinance quotes
        try:
            if self._execution_mode == "livesim":
                quote = self.data_service.fetch_realtime_quote(self._ticker)
                current_price = quote["price"]
            else:
                current_price = await self._broker.get_quote(self._ticker)
        except Exception:
            logger.warning("Failed to fetch quote for %s, skipping tick", self._ticker)
            return

        if current_price <= 0:
            logger.warning("Invalid price %.4f for %s, skipping tick", current_price, self._ticker)
            return

        # Feed price to paper broker
        if isinstance(self._broker, PaperBrokerService):
            self._broker.update_price(self._ticker, current_price)

        # 2. Load data + features for signal generation
        df = self._load_data_for_signal(current_price, now)

        # 3. Generate signal via strategy.on_bar
        latest_bar = df.iloc[-1]
        try:
            current_positions = await self._broker.get_positions()
        except Exception:
            logger.warning("Failed to fetch positions, using empty list")
            current_positions = []

        my_position = next(
            (p for p in current_positions if p["ticker"] == self._ticker), None
        )

        signal = self._strategy.on_bar(latest_bar, my_position)

        # 4. Broadcast signal
        if signal:
            signal_data = {
                "timestamp": now.isoformat(),
                "ticker": self._ticker,
                "probability": signal.metadata.get("probability")
                if signal.metadata
                else None,
                "signal": signal.direction,
                "signal_label": {1: "LONG", -1: "SHORT", 0: "FLAT"}.get(
                    signal.direction, "FLAT"
                ),
                "confidence": signal.strength,
                "reason": signal.reason,
                "components": signal.metadata or None,
            }

            self._signal_history.append(signal_data)
            if len(self._signal_history) > 100:
                self._signal_history = self._signal_history[-100:]
            self._last_signal = signal_data

            await self.event_bus.emit("signal_update", signal_data)

            # 5. Execute if direction warrants action
            await self._execute_signal(signal, my_position, current_price)

        # 6. Broadcast positions
        try:
            positions = await self._broker.get_positions()
        except Exception:
            logger.warning("Failed to fetch positions for broadcast")
            positions = []
        await self.event_bus.emit("position_update", positions)

        # 7. Broadcast account value
        try:
            account_value = await self._broker.get_account_value()
        except Exception:
            logger.warning("Failed to fetch account value")
            account_value = None
        await self.event_bus.emit(
            "execution_status",
            {
                "is_connected": True,
                "is_trading": True,
                "paper_mode": self._paper_mode,
                "account_value": account_value,
            },
        )

    def _load_data_for_signal(
        self, current_price: float, now: datetime
    ) -> pd.DataFrame:
        """Load historical data + build features, fallback to price-only bar."""
        try:
            df = self.data_service.load_ticker(self._ticker)
            required = self._strategy.required_features()
            if required:
                _, full_df, _ = self.feature_service.build_subset(df, required)
                return full_df
            return df
        except Exception:
            logger.warning(
                "Could not load data for %s, using price-only bar", self._ticker
            )
            return pd.DataFrame(
                {
                    "Open": [current_price],
                    "High": [current_price],
                    "Low": [current_price],
                    "Close": [current_price],
                    "Volume": [0],
                },
                index=[pd.Timestamp(now)],
            )

    async def _execute_signal(
        self,
        signal,
        current_position: Optional[dict],
        current_price: float,
    ) -> None:
        """Translate signal direction into broker orders."""
        direction = signal.direction
        has_position = current_position and current_position["quantity"] > 0

        if direction == 0 and has_position:
            # Close position
            order = await self._place_order(
                self._ticker, "sell", current_position["quantity"]
            )
            await self.event_bus.emit("trade_executed", order)

        elif direction == 1 and not has_position:
            # Open long
            quantity = self._compute_quantity(current_price, signal.strength)
            if quantity > 0:
                order = await self._place_order(
                    self._ticker, "buy", quantity
                )
                await self.event_bus.emit("trade_executed", order)

        elif direction == -1 and has_position:
            # Close long (or go short on ProjectX which supports it)
            order = await self._place_order(
                self._ticker, "sell", current_position["quantity"]
            )
            await self.event_bus.emit("trade_executed", order)

    async def _place_order(
        self, ticker: str, side: str, quantity: float, order_type: str = "market"
    ) -> dict:
        """Route order through OrderManager (ProjectX) or direct to broker."""
        if self._order_manager and self._broker:
            return await self._order_manager.submit_signal(
                self._broker, ticker, side, quantity, order_type
            )
        return await self._broker.place_order(ticker, side, quantity, order_type)

    def _compute_quantity(self, price: float, strength: float) -> float:
        """Simple position sizing: 10% of 100k base, scaled by signal strength."""
        if price <= 0:
            return 0.0
        target_value = 10_000 * max(strength, 0.1)
        return round(target_value / price, 4)

    # ------------------------------------------------------------------
    # Getters for API
    # ------------------------------------------------------------------

    def get_status(self) -> dict:
        status = {
            "is_connected": self._broker.is_connected() if self._broker else False,
            "is_trading": self._is_trading,
            "paper_mode": self._paper_mode,
            "execution_mode": self._execution_mode,
            "broker_type": self._broker_type,
            "account_value": None,
        }
        if self._risk_guardian:
            status["risk_guardian"] = self._risk_guardian.get_status()
        return status

    def get_last_signal(self) -> Optional[dict]:
        return self._last_signal

    def get_signal_history(self) -> list:
        return list(self._signal_history)

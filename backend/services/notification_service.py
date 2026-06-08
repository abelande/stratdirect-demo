"""In-memory notification service with EventBus auto-capture."""

import json
import logging
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import List, Optional

from backend.core.event_bus import EventBus

logger = logging.getLogger(__name__)

MAX_NOTIFICATIONS = 200


class NotificationService:
    """Stores notifications in memory and auto-generates them from system events."""

    def __init__(self, event_bus: EventBus, settings_path: Optional[Path] = None):
        self._event_bus = event_bus
        self._notifications: List[dict] = []
        self._config = {
            "trade_alerts": True,
            "signal_alerts": True,
            "error_alerts": True,
            "drift_alerts": True,
        }

        # Load config from settings file if available
        if settings_path and settings_path.exists():
            try:
                data = json.loads(settings_path.read_text())
                self._config.update(data.get("notification", {}))
            except Exception:
                pass

        # Subscribe to system events
        event_bus.subscribe("module_status", self._on_module_status)
        event_bus.subscribe("trade_executed", self._on_trade_executed)
        event_bus.subscribe("execution_error", self._on_execution_error)

    # ------------------------------------------------------------------
    # Public API
    # ------------------------------------------------------------------

    async def add(
        self, ntype: str, message: str, module: Optional[str] = None
    ) -> dict:
        """Create and broadcast a notification."""
        notification = {
            "id": str(uuid.uuid4())[:8],
            "type": ntype,
            "message": message,
            "module": module,
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "dismissed": False,
        }

        self._notifications.insert(0, notification)
        if len(self._notifications) > MAX_NOTIFICATIONS:
            self._notifications = self._notifications[:MAX_NOTIFICATIONS]

        await self._event_bus.emit("notification", notification)
        return notification

    def get_all(self, include_dismissed: bool = False) -> List[dict]:
        if include_dismissed:
            return list(self._notifications)
        return [n for n in self._notifications if not n["dismissed"]]

    def dismiss(self, notification_id: str) -> bool:
        for n in self._notifications:
            if n["id"] == notification_id:
                n["dismissed"] = True
                return True
        return False

    def dismiss_all(self) -> int:
        count = 0
        for n in self._notifications:
            if not n["dismissed"]:
                n["dismissed"] = True
                count += 1
        return count

    def update_config(self, config: dict) -> None:
        self._config.update(config)

    def get_config(self) -> dict:
        return dict(self._config)

    # ------------------------------------------------------------------
    # EventBus subscribers (auto-generate notifications from events)
    # ------------------------------------------------------------------

    async def _on_module_status(self, message: dict) -> None:
        data = message.get("data", {})
        module = data.get("module", "unknown")
        status = data.get("status", "")

        if status == "success":
            await self.add(
                "info",
                f"{module.title()} completed successfully",
                module=module,
            )
        elif status == "error":
            if not self._config.get("error_alerts"):
                return
            error_msg = data.get("error", "Unknown error")
            await self.add(
                "error",
                f"{module.title()} failed: {error_msg}",
                module=module,
            )
        # Skip "running" — too noisy

    async def _on_trade_executed(self, message: dict) -> None:
        if not self._config.get("trade_alerts"):
            return
        data = message.get("data", {})
        side = data.get("side", "?")
        ticker = data.get("ticker", "?")
        qty = data.get("quantity", 0)
        price = data.get("price", 0)
        status = data.get("status", "?")

        await self.add(
            "trade",
            f"{side.upper()} {qty} {ticker} @ ${price:.2f} — {status}",
            module="execution",
        )

    async def _on_execution_error(self, message: dict) -> None:
        if not self._config.get("error_alerts"):
            return
        data = message.get("data", {})
        msg = data.get("message", "Unknown execution error")
        await self.add("error", msg, module="execution")

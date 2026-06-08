"""In-process pub/sub event bus for broadcasting to WebSocket clients."""

import asyncio
import json
import logging
from collections import defaultdict
from typing import Any, Callable, Dict

logger = logging.getLogger(__name__)


class EventBus:
    """Simple async event bus. Services emit events, WebSocket handler subscribes."""

    def __init__(self):
        self._subscribers: Dict[str, list[Callable]] = defaultdict(list)
        self._queue: asyncio.Queue = asyncio.Queue()

    def subscribe(self, event_type: str, callback: Callable) -> None:
        self._subscribers[event_type].append(callback)

    def unsubscribe(self, event_type: str, callback: Callable) -> None:
        if callback in self._subscribers[event_type]:
            self._subscribers[event_type].remove(callback)

    async def emit(self, event_type: str, data: Any) -> None:
        """Emit an event to all subscribers of that type."""
        message = {"type": event_type, "data": data}
        for callback in self._subscribers.get(event_type, []):
            try:
                if asyncio.iscoroutinefunction(callback):
                    await callback(message)
                else:
                    callback(message)
            except Exception:
                logger.exception("Error in event subscriber for %s", event_type)

        # Also put on the queue for the WebSocket broadcaster
        await self._queue.put(message)

    def emit_sync(self, event_type: str, data: Any) -> None:
        """Synchronous emit — schedules the async emit on the running loop."""
        message = {"type": event_type, "data": data}
        try:
            loop = asyncio.get_running_loop()
            loop.call_soon_threadsafe(self._queue.put_nowait, message)
        except RuntimeError:
            # No running loop — just put directly
            self._queue.put_nowait(message)

    async def get_next(self) -> Dict:
        """Block until the next event is available (used by WS broadcaster)."""
        return await self._queue.get()

    def serialize(self, message: Dict) -> str:
        return json.dumps(message, default=str)

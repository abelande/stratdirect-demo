"""WebSocket endpoint for real-time pipeline events."""

import asyncio
import logging
from typing import Set

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from backend.core.event_bus import EventBus

logger = logging.getLogger(__name__)

ws_router = APIRouter()

# Active WebSocket connections
_connections: Set[WebSocket] = set()


async def broadcast_loop(event_bus: EventBus) -> None:
    """Background task: reads events from the bus and sends to all WS clients."""
    while True:
        message = await event_bus.get_next()
        serialized = event_bus.serialize(message)
        disconnected = set()
        for ws in _connections:
            try:
                await ws.send_text(serialized)
            except Exception:
                disconnected.add(ws)
        _connections.difference_update(disconnected)


@ws_router.websocket("/ws/pipeline")
async def pipeline_ws(websocket: WebSocket) -> None:
    await websocket.accept()
    _connections.add(websocket)
    logger.info("WebSocket client connected (%d total)", len(_connections))
    try:
        while True:
            # Keep connection alive; client can send pings
            await websocket.receive_text()
    except WebSocketDisconnect:
        pass
    finally:
        _connections.discard(websocket)
        logger.info("WebSocket client disconnected (%d remaining)", len(_connections))

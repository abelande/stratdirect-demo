"""FastAPI application entry point."""

import asyncio
import logging
import sys
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from backend.config import settings
from backend.api.router import api_router
from backend.api.ws import ws_router, broadcast_loop
from cryptography.fernet import Fernet

from backend.core.checkpoint_manager import CheckpointManager
from backend.core.event_bus import EventBus
from backend.core.settings_db import SettingsDB
from backend.core.module_runner import ModuleRunner
from backend.core.strategy_registry import StrategyRegistry
from backend.services.data_service import DataService
from backend.services.feature_service import FeatureService
from backend.services.backtest_engine import BacktestEngine
from backend.services.walkforward_service import WalkForwardService
from backend.services.execution_service import ExecutionService
from backend.services.notification_service import NotificationService
from backend.services.audit_service import AuditService
from backend.services.comparison_service import ComparisonService

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s %(levelname)s %(message)s")
logger = logging.getLogger(__name__)

# Ensure myquantlab is importable
for p in (str(settings.myquantlab_path), str(settings.myquantlab_path / "src")):
    if p not in sys.path:
        sys.path.insert(0, p)


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Startup / shutdown lifecycle."""
    logger.info("Starting QuantLab Terminal...")

    # Core services
    event_bus = EventBus()
    checkpoint_mgr = CheckpointManager(settings.data_dir / "checkpoints.db")
    module_runner = ModuleRunner(checkpoint_mgr, event_bus)

    # Settings DB (generate key on first run if not configured)
    secret_key = settings.settings_secret_key
    if not secret_key:
        secret_key = Fernet.generate_key().decode()
        logger.warning(
            "No SETTINGS_SECRET_KEY in .env — generated a temporary key. "
            "Add this to your .env to persist across restarts:\n"
            "SETTINGS_SECRET_KEY=%s", secret_key,
        )
    settings_db = SettingsDB(settings.data_dir / "settings.db", secret_key)

    # Strategy discovery
    strategy_registry = StrategyRegistry(settings.strategies_dir)
    strategy_registry.discover()

    # Data & feature services
    data_service = DataService()
    feature_service = FeatureService()
    backtest_engine = BacktestEngine(data_service, feature_service)
    walkforward_service = WalkForwardService(data_service, feature_service)
    execution_service = ExecutionService(event_bus, data_service, feature_service)
    notification_service = NotificationService(
        event_bus, settings_path=settings.data_dir / "settings.json"
    )
    audit_service = AuditService(
        data_service, feature_service, backtest_engine,
        walkforward_service, checkpoint_mgr, event_bus,
    )
    comparison_service = ComparisonService(
        data_service, checkpoint_mgr, event_bus,
    )

    # Attach to app state
    app.state.event_bus = event_bus
    app.state.checkpoint_mgr = checkpoint_mgr
    app.state.settings_db = settings_db
    app.state.module_runner = module_runner
    app.state.strategy_registry = strategy_registry
    app.state.data_service = data_service
    app.state.feature_service = feature_service
    app.state.backtest_engine = backtest_engine
    app.state.walkforward_service = walkforward_service
    app.state.execution_service = execution_service
    app.state.notification_service = notification_service
    app.state.audit_service = audit_service
    app.state.comparison_service = comparison_service
    app.state.pipeline_running = False

    # Restore broker credentials from DB into memory (per-broker dict)
    app.state.broker_credentials = settings_db.load_all_broker_credentials()
    for bt in app.state.broker_credentials:
        logger.info("Restored %s credentials from settings DB", bt)

    # Start WebSocket broadcaster
    broadcast_task = asyncio.create_task(broadcast_loop(event_bus))

    logger.info(
        "Ready. Strategies loaded: %s",
        list(strategy_registry.strategies.keys()),
    )

    yield

    # Shutdown
    if execution_service._is_trading:
        await execution_service.stop_trading()
    if execution_service._broker and execution_service._broker.is_connected():
        await execution_service.disconnect_broker()
    broadcast_task.cancel()
    try:
        await asyncio.wait_for(broadcast_task, timeout=5.0)
    except (asyncio.CancelledError, asyncio.TimeoutError):
        pass
    settings_db.close()
    logger.info("QuantLab Terminal shut down.")


app = FastAPI(
    title="QuantLab Terminal",
    version="0.1.0",
    description="Trading terminal bridging myquantlab research to production",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.frontend_url],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(api_router)
app.include_router(ws_router)


@app.get("/health")
async def health():
    return {"status": "ok"}


# Demo: serve the built React frontend (SPA). API/ws routes above take precedence;
# this catch-all serves built assets, falling back to index.html for client routes.
import os as _os
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse

_dist = _os.path.join(_os.path.dirname(_os.path.dirname(_os.path.abspath(__file__))), "frontend", "dist")
if _os.path.isdir(_dist):
    _assets = _os.path.join(_dist, "assets")
    if _os.path.isdir(_assets):
        app.mount("/assets", StaticFiles(directory=_assets), name="assets")

    @app.get("/{full_path:path}", include_in_schema=False)
    async def _serve_spa(full_path: str):
        candidate = _os.path.join(_dist, full_path)
        if full_path and _os.path.isfile(candidate):
            return FileResponse(candidate)
        return FileResponse(_os.path.join(_dist, "index.html"))

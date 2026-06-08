"""Aggregates all API routers under /api/v1."""

from fastapi import APIRouter

from backend.api.checkpoints import router as checkpoints_router
from backend.api.strategies import router as strategies_router
from backend.api.backtesting import router as backtesting_router
from backend.api.walkforward import router as walkforward_router
from backend.api.execution import router as execution_router
from backend.api.notifications import router as notifications_router
from backend.api.settings import router as settings_router
from backend.api.pipeline import router as pipeline_router
from backend.api.audit import router as audit_router
from backend.api.comparison import router as comparison_router
from backend.api.data import router as data_router

api_router = APIRouter(prefix="/api/v1")

api_router.include_router(checkpoints_router)
api_router.include_router(strategies_router)
api_router.include_router(backtesting_router)
api_router.include_router(walkforward_router)
api_router.include_router(execution_router)
api_router.include_router(notifications_router)
api_router.include_router(settings_router)
api_router.include_router(pipeline_router)
api_router.include_router(audit_router)
api_router.include_router(comparison_router)
api_router.include_router(data_router)

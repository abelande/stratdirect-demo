"""Checkpoint status endpoints — module save-point timestamps."""

from fastapi import APIRouter, Request

from backend.models.schemas import CheckpointInfo, PipelineStatus, ModuleName

router = APIRouter(prefix="/checkpoints", tags=["checkpoints"])


@router.get("", response_model=PipelineStatus)
async def get_all_checkpoints(request: Request) -> PipelineStatus:
    """Get latest checkpoint status for all modules."""
    mgr = request.app.state.checkpoint_mgr
    latest = mgr.get_all_latest()

    modules = {}
    for mod in ModuleName:
        if mod.value in latest:
            row = latest[mod.value]
            modules[mod.value] = CheckpointInfo(
                module=mod.value,
                last_success_at=row.get("last_success_at"),
                last_run_at=row.get("last_run_at"),
                last_status=row.get("last_status"),
                last_run_id=row.get("last_run_id"),
            )
        else:
            modules[mod.value] = CheckpointInfo(module=mod.value)

    return PipelineStatus(modules=modules)


@router.get("/{module}", response_model=CheckpointInfo)
async def get_module_checkpoint(module: ModuleName, request: Request) -> CheckpointInfo:
    """Get checkpoint for a specific module."""
    mgr = request.app.state.checkpoint_mgr
    row = mgr.get_latest(module.value)
    if row:
        return CheckpointInfo(
            module=module.value,
            last_success_at=row.get("last_success_at"),
            last_run_at=row.get("last_run_at"),
            last_status=row.get("last_status"),
            last_run_id=row.get("last_run_id"),
        )
    return CheckpointInfo(module=module.value)

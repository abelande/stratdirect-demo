"""Audit API endpoints for the 10-gate notebook validation protocol."""

import uuid

from fastapi import APIRouter, BackgroundTasks, HTTPException, Request

from backend.models.schemas import AuditRequest

router = APIRouter(prefix="/audit", tags=["audit"])


@router.post("/run")
async def run_audit(
    body: AuditRequest,
    request: Request,
    background_tasks: BackgroundTasks,
) -> dict:
    """Launch a full 10-gate audit (async). Returns run_id immediately."""
    runner = request.app.state.module_runner
    registry = request.app.state.strategy_registry
    audit_service = request.app.state.audit_service

    strategy = registry.get(body.strategy_id)
    if not strategy:
        raise HTTPException(404, f"Strategy '{body.strategy_id}' not found")

    run_id = str(uuid.uuid4())

    async def _execute(rid: str):
        return await audit_service.run_full_audit(
            run_id=rid,
            strategy_id=body.strategy_id,
            config_snapshot=body.config_snapshot or {},
            tickers=body.tickers,
            start_date=body.start_date,
            end_date=body.end_date,
        )

    background_tasks.add_task(
        runner.run_module, "audit", _execute, body.model_dump()
    )
    return {"run_id": run_id, "status": "started"}


@router.get("/results/{run_id}")
async def get_audit_results(run_id: str, request: Request) -> dict:
    """Get results of a completed or in-progress audit."""
    mgr = request.app.state.checkpoint_mgr
    output = mgr.get_output(run_id)
    if not output:
        raise HTTPException(404, f"No audit results found for run_id '{run_id}'")
    return output


@router.get("/latest")
async def get_latest_audit(request: Request) -> dict:
    """Get results from the most recent completed audit."""
    mgr = request.app.state.checkpoint_mgr
    history = mgr.get_run_history("audit", limit=10)
    for run in history:
        if run["status"] == "success":
            output = mgr.get_output(run["run_id"])
            if output:
                return output
    raise HTTPException(404, "No completed audits found")


@router.get("/gates/{run_id}")
async def get_gate_details(run_id: str, request: Request) -> dict:
    """Get per-gate breakdown for an audit run."""
    mgr = request.app.state.checkpoint_mgr
    output = mgr.get_output(run_id)
    if not output:
        raise HTTPException(404, f"No audit results for run_id '{run_id}'")
    return {
        "run_id": run_id,
        "gates": output.get("gate_results", []),
        "overall_verdict": output.get("overall_verdict", "unknown"),
    }


@router.get("/history")
async def audit_history(request: Request) -> list:
    """List past audit runs."""
    mgr = request.app.state.checkpoint_mgr
    return mgr.get_run_history("audit", limit=20)

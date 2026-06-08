"""Module 3: Walk-Forward Simulation API endpoints."""

import uuid

from fastapi import APIRouter, BackgroundTasks, HTTPException, Request

from backend.models.schemas import WalkForwardRequest

router = APIRouter(prefix="/walkforward", tags=["walkforward"])


@router.post("/run")
async def run_walkforward(
    body: WalkForwardRequest,
    request: Request,
    background_tasks: BackgroundTasks,
) -> dict:
    """Launch walk-forward simulation (async)."""
    runner = request.app.state.module_runner
    registry = request.app.state.strategy_registry
    wf_service = request.app.state.walkforward_service

    strategy = registry.get(body.strategy_id)
    if not strategy:
        raise HTTPException(404, f"Strategy '{body.strategy_id}' not found")

    run_id = str(uuid.uuid4())

    async def _execute(rid: str):
        return await wf_service.run_walkforward(
            run_id=rid,
            strategy=strategy,
            tickers=body.tickers,
            train_size=body.train_size,
            test_size=body.test_size,
            step=body.step,
            expanding=body.expanding,
            start_date=body.start_date,
            end_date=body.end_date,
            data_source=body.data_source,
            timeframe=body.timeframe,
        )

    background_tasks.add_task(
        runner.run_module, "walkforward", _execute, body.model_dump()
    )
    return {"run_id": run_id, "status": "started"}


@router.get("/results/{run_id}")
async def get_walkforward_results(run_id: str, request: Request) -> dict:
    """Get per-fold walk-forward results."""
    mgr = request.app.state.checkpoint_mgr
    output = mgr.get_output(run_id)
    if not output:
        history = mgr.get_run_history("walkforward", limit=5)
        for run in history:
            if run["status"] == "success" and run["output_ref"]:
                output = mgr.get_output(run["run_id"])
                if output:
                    return output
        raise HTTPException(404, f"No results found for run_id '{run_id}'")
    return output


@router.get("/latest")
async def get_latest_results(request: Request) -> dict:
    """Get results from the most recent successful walk-forward."""
    mgr = request.app.state.checkpoint_mgr
    history = mgr.get_run_history("walkforward", limit=10)
    for run in history:
        if run["status"] == "success":
            output = mgr.get_output(run["run_id"])
            if output:
                return output
    raise HTTPException(404, "No completed walk-forward runs found")


@router.get("/summary/{run_id}")
async def get_walkforward_summary(run_id: str, request: Request) -> dict:
    """Get aggregate OOS metrics."""
    mgr = request.app.state.checkpoint_mgr
    output = mgr.get_output(run_id)
    if not output:
        raise HTTPException(404, f"No results found for run_id '{run_id}'")
    return {
        "aggregate_sharpe": output.get("aggregate_sharpe"),
        "aggregate_pnl": output.get("aggregate_pnl"),
        "aggregate_win_rate": output.get("aggregate_win_rate"),
        "aggregate_trades": output.get("aggregate_trades"),
        "aggregate_max_drawdown": output.get("aggregate_max_drawdown"),
    }


@router.get("/history")
async def walkforward_history(request: Request) -> list:
    """List past walk-forward runs."""
    mgr = request.app.state.checkpoint_mgr
    return mgr.get_run_history("walkforward", limit=20)

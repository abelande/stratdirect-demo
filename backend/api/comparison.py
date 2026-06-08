"""Comparison API endpoints for backtest PnL analytics."""

import uuid

from fastapi import APIRouter, BackgroundTasks, HTTPException, Request

from backend.models.schemas import (
    HypotheticalComparisonRequest,
    LivePortfolioComparisonRequest,
    PortfolioComparisonRequest,
    VsSavedComparisonRequest,
)

router = APIRouter(prefix="/comparison", tags=["comparison"])


@router.post("/hypothetical")
async def run_hypothetical_comparison(
    body: HypotheticalComparisonRequest,
    request: Request,
    background_tasks: BackgroundTasks,
) -> dict:
    """Compare a backtest against buy-and-hold of specified tickers."""
    runner = request.app.state.module_runner
    comparison_service = request.app.state.comparison_service

    run_id = str(uuid.uuid4())

    async def _execute(rid: str):
        return await comparison_service.compare_hypothetical(
            run_id=rid,
            backtest_run_id=body.backtest_run_id,
            comparison_tickers=body.comparison_tickers,
            start_date=body.start_date,
            end_date=body.end_date,
            initial_capital=body.initial_capital,
        )

    background_tasks.add_task(
        runner.run_module, "comparison", _execute, body.model_dump()
    )
    return {"run_id": run_id, "status": "started"}


@router.post("/live-portfolio")
async def run_live_portfolio_comparison(
    body: LivePortfolioComparisonRequest,
    request: Request,
    background_tasks: BackgroundTasks,
) -> dict:
    """Compare a backtest against the currently connected live portfolio."""
    runner = request.app.state.module_runner
    comparison_service = request.app.state.comparison_service
    execution_service = request.app.state.execution_service

    broker = getattr(execution_service, "_broker", None)
    if body.use_broker and (not broker or not broker.is_connected()):
        raise HTTPException(
            400, "Broker not connected. Connect broker first or set use_broker=false."
        )

    run_id = str(uuid.uuid4())

    async def _execute(rid: str):
        return await comparison_service.compare_live_portfolio(
            run_id=rid,
            backtest_run_id=body.backtest_run_id,
            broker=broker if body.use_broker else None,
        )

    background_tasks.add_task(
        runner.run_module, "comparison", _execute, body.model_dump()
    )
    return {"run_id": run_id, "status": "started"}


@router.post("/portfolio")
async def run_portfolio_comparison(
    body: PortfolioComparisonRequest,
    request: Request,
) -> dict:
    """Compare user-defined portfolio holdings with equity curves and metrics."""
    comparison_service = request.app.state.comparison_service
    try:
        result = await comparison_service.compare_portfolio(
            holdings=[h.model_dump() for h in body.holdings],
            include_simulations=body.include_simulations,
        )
        return result
    except Exception as e:
        raise HTTPException(500, str(e))


@router.post("/vs-saved")
async def run_vs_saved_comparison(
    body: VsSavedComparisonRequest,
    request: Request,
) -> dict:
    """Compare portfolio holdings against a saved backtest/walkforward result."""
    comparison_service = request.app.state.comparison_service
    try:
        result = await comparison_service.compare_vs_saved(
            run_id=body.run_id,
            run_type=body.run_type,
            holdings=[h.model_dump() for h in body.holdings],
            include_simulations=body.include_simulations,
        )
        return result
    except ValueError as e:
        raise HTTPException(404, str(e))
    except Exception as e:
        raise HTTPException(500, str(e))


@router.get("/results/{run_id}")
async def get_comparison_results(run_id: str, request: Request) -> dict:
    """Get results of a completed comparison."""
    mgr = request.app.state.checkpoint_mgr
    output = mgr.get_output(run_id)
    if not output:
        raise HTTPException(404, f"No comparison results for run_id '{run_id}'")
    return output


@router.get("/latest")
async def get_latest_comparison(request: Request) -> dict:
    """Get results from the most recent comparison."""
    mgr = request.app.state.checkpoint_mgr
    history = mgr.get_run_history("comparison", limit=10)
    for run in history:
        if run["status"] == "success":
            output = mgr.get_output(run["run_id"])
            if output:
                return output
    raise HTTPException(404, "No completed comparisons found")


@router.get("/history")
async def comparison_history(request: Request) -> list:
    """List past comparison runs."""
    mgr = request.app.state.checkpoint_mgr
    return mgr.get_run_history("comparison", limit=20)

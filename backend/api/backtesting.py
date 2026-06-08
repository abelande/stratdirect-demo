"""Module 2: Backtesting API endpoints."""

import uuid

from fastapi import APIRouter, BackgroundTasks, HTTPException, Request

from backend.models.schemas import (
    BacktestRequest,
    PortfolioBacktestRequest,
)

router = APIRouter(prefix="/backtest", tags=["backtesting"])


@router.post("/run")
async def run_backtest(
    body: BacktestRequest,
    request: Request,
    background_tasks: BackgroundTasks,
) -> dict:
    """Launch a backtest (async). Returns run_id immediately."""
    runner = request.app.state.module_runner
    registry = request.app.state.strategy_registry
    engine = request.app.state.backtest_engine

    strategy = registry.get(body.strategy_id)
    if not strategy:
        raise HTTPException(404, f"Strategy '{body.strategy_id}' not found")

    run_id = str(uuid.uuid4())

    async def _execute(rid: str):
        return await engine.run_backtest(
            run_id=rid,
            strategy=strategy,
            tickers=body.tickers,
            start_date=body.start_date,
            end_date=body.end_date,
            initial_capital=body.initial_capital,
            data_source=body.data_source.value if body.data_source else "csv",
            timeframe=body.timeframe,
        )

    background_tasks.add_task(
        runner.run_module, "backtest", _execute, body.model_dump()
    )
    return {"run_id": run_id, "status": "started"}


@router.get("/results/{run_id}")
async def get_backtest_results(run_id: str, request: Request) -> dict:
    """Get results of a completed backtest."""
    mgr = request.app.state.checkpoint_mgr
    output = mgr.get_output(run_id)
    if not output:
        # Search recent runs (run_id from module_runner may differ)
        history = mgr.get_run_history("backtest", limit=5)
        for run in history:
            if run["status"] == "success" and run["output_ref"]:
                output = mgr.get_output(run["run_id"])
                if output:
                    return output
        raise HTTPException(404, f"No results found for run_id '{run_id}'")
    return output


@router.get("/latest")
async def get_latest_results(request: Request) -> dict:
    """Get results from the most recent successful backtest."""
    mgr = request.app.state.checkpoint_mgr
    history = mgr.get_run_history("backtest", limit=10)
    for run in history:
        if run["status"] == "success":
            output = mgr.get_output(run["run_id"])
            if output:
                return output
    raise HTTPException(404, "No completed backtests found")


@router.post("/portfolio")
async def run_portfolio_backtest(
    body: PortfolioBacktestRequest,
    request: Request,
    background_tasks: BackgroundTasks,
) -> dict:
    """Launch a portfolio backtest (multiple strategies + tickers)."""
    runner = request.app.state.module_runner
    registry = request.app.state.strategy_registry
    engine = request.app.state.backtest_engine

    strategies = {}
    for sid in body.strategy_ids:
        s = registry.get(sid)
        if not s:
            raise HTTPException(404, f"Strategy '{sid}' not found")
        strategies[sid] = s

    weights = body.weights or {sid: 1.0 / len(strategies) for sid in strategies}
    run_id = str(uuid.uuid4())

    async def _execute(rid: str):
        return await engine.run_portfolio_backtest(
            run_id=rid,
            strategies=strategies,
            tickers=body.tickers,
            weights=weights,
            start_date=body.start_date,
            end_date=body.end_date,
            initial_capital=body.initial_capital,
        )

    background_tasks.add_task(
        runner.run_module, "backtest", _execute, body.model_dump()
    )
    return {"run_id": run_id, "status": "started"}


@router.get("/history")
async def backtest_history(request: Request) -> list:
    """List past backtest runs."""
    mgr = request.app.state.checkpoint_mgr
    return mgr.get_run_history("backtest", limit=20)

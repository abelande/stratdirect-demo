"""Pipeline orchestration — the 'Go' button."""

import logging
import time

from fastapi import APIRouter, BackgroundTasks, HTTPException, Request

from backend.models.schemas import PipelineGoRequest, PipelineStatus

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/pipeline", tags=["pipeline"])


@router.post("/go")
async def go(
    body: PipelineGoRequest,
    request: Request,
    background_tasks: BackgroundTasks,
) -> dict:
    """Run the full pipeline: strategy -> backtest -> walkforward -> (optional) execution."""
    runner = request.app.state.module_runner
    registry = request.app.state.strategy_registry
    engine = request.app.state.backtest_engine
    wf_service = request.app.state.walkforward_service
    execution_svc = request.app.state.execution_service
    event_bus = request.app.state.event_bus
    notification_svc = request.app.state.notification_service

    # Validate strategy
    strategy = registry.get(body.strategy_id)
    if not strategy:
        raise HTTPException(404, f"Strategy '{body.strategy_id}' not found")

    # Prevent double-start
    if getattr(request.app.state, "pipeline_running", False):
        raise HTTPException(409, "Pipeline is already running")

    request.app.state.pipeline_running = True

    # Resolve data_source string
    data_source = body.data_source.value if body.data_source else "csv"
    timeframe = body.timeframe

    async def _run_pipeline():
        t0 = time.time()
        try:
            await event_bus.emit("pipeline_started", {"strategy_id": body.strategy_id})
            await notification_svc.add(
                "info", f"Pipeline started with {strategy.name()}", module="pipeline"
            )

            # --- 1. Strategy validation ---
            async def strategy_fn(run_id: str):
                errors = registry.validate(body.strategy_id)
                if errors:
                    raise ValueError(f"Strategy validation failed: {'; '.join(errors)}")
                return {
                    "strategy_id": body.strategy_id,
                    "name": strategy.name(),
                    "version": strategy.version(),
                    "valid": True,
                }

            # --- 2. Backtest ---
            async def backtest_fn(run_id: str):
                return await engine.run_backtest(
                    run_id=run_id,
                    strategy=strategy,
                    tickers=body.tickers,
                    start_date=body.start_date,
                    end_date=body.end_date,
                    initial_capital=100_000.0,
                    data_source=data_source,
                    timeframe=timeframe,
                )

            # --- 3. Walk-forward ---
            async def walkforward_fn(run_id: str):
                wf = body.walkforward_config
                return await wf_service.run_walkforward(
                    run_id=run_id,
                    strategy=strategy,
                    tickers=body.tickers,
                    train_size=wf.train_size if wf else 252,
                    test_size=wf.test_size if wf else 63,
                    step=wf.step if wf else None,
                    expanding=wf.expanding if wf else False,
                    start_date=body.start_date,
                    end_date=body.end_date,
                    data_source=data_source,
                    timeframe=timeframe,
                )

            # --- 4. Execution (optional) ---
            async def execution_fn(run_id: str):
                ex = body.execution_config
                if not ex:
                    return {"skipped": True, "reason": "No execution config provided"}

                # Auto-connect paper broker if not connected
                if not execution_svc._broker or not execution_svc._broker.is_connected():
                    await execution_svc.connect_broker({}, paper_mode=ex.paper_mode)

                result = await execution_svc.start_trading(
                    strategy=strategy,
                    ticker=ex.ticker,
                    interval_seconds=ex.interval_seconds,
                )
                return result

            # Run modules sequentially (skips walkforward/execution when not configured)
            results = await runner.run_full_pipeline(
                strategy_fn=strategy_fn,
                backtest_fn=backtest_fn,
                walkforward_fn=walkforward_fn if body.walkforward_config else None,
                execution_fn=execution_fn if body.execution_config else None,
                strategy_config={"strategy_id": body.strategy_id},
                backtest_config={
                    "tickers": body.tickers,
                    "start": body.start_date,
                    "end": body.end_date,
                    "data_source": data_source,
                    "timeframe": timeframe,
                },
                walkforward_config=(body.walkforward_config.model_dump() if body.walkforward_config else None),
                execution_config=(body.execution_config.model_dump() if body.execution_config else None),
                tickers=body.tickers,
                start_date=body.start_date,
                end_date=body.end_date,
            )

            duration = round(time.time() - t0, 1)
            modules_completed = [
                k for k, v in results.items()
                if not (isinstance(v, dict) and v.get("skipped"))
            ]

            await event_bus.emit("pipeline_success", {
                "strategy_id": body.strategy_id,
                "tickers": body.tickers,
                "modules_completed": modules_completed,
                "duration_seconds": duration,
            })
            await notification_svc.add(
                "info",
                f"Pipeline completed in {duration}s — {', '.join(modules_completed)}",
                module="pipeline",
            )

            return results

        except Exception as e:
            logger.exception("Pipeline failed")
            duration = round(time.time() - t0, 1)
            await event_bus.emit("pipeline_error", {
                "error": str(e),
                "duration_seconds": duration,
            })
            await notification_svc.add(
                "error", f"Pipeline failed: {e}", module="pipeline"
            )
        finally:
            request.app.state.pipeline_running = False

    background_tasks.add_task(_run_pipeline)
    return {"status": "started", "strategy_id": body.strategy_id}


@router.get("/status", response_model=PipelineStatus)
async def get_pipeline_status(request: Request) -> PipelineStatus:
    """Get status of all modules (delegates to checkpoints)."""
    from backend.api.checkpoints import get_all_checkpoints

    status = await get_all_checkpoints(request)
    status.is_pipeline_running = getattr(request.app.state, "pipeline_running", False)
    return status


@router.post("/cancel")
async def cancel_pipeline(request: Request) -> dict:
    """Cancel a running pipeline."""
    execution_svc = request.app.state.execution_service

    if not getattr(request.app.state, "pipeline_running", False):
        return {"status": "not_running"}

    # Stop execution if running
    if execution_svc._is_trading:
        await execution_svc.stop_trading()

    request.app.state.pipeline_running = False

    event_bus = request.app.state.event_bus
    await event_bus.emit("pipeline_completed", {"results": "cancelled"})

    notification_svc = request.app.state.notification_service
    await notification_svc.add("warning", "Pipeline cancelled by user", module="pipeline")

    return {"status": "cancelled"}

"""Orchestrates module execution with checkpoint tracking and event broadcasting."""

import re
import uuid
import logging
from datetime import datetime
from typing import Any, Callable, Coroutine, Dict, List, Optional

from backend.core.checkpoint_manager import CheckpointManager
from backend.core.event_bus import EventBus

logger = logging.getLogger(__name__)


def _build_run_id(
    module_name: str,
    tickers: Optional[List[str]] = None,
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
) -> str:
    """Build a descriptive run_id: {module}_{ticker}_{start}_{end}_{testDate}_{hash}."""
    now = datetime.now().strftime("%Y%m%d")
    ticker_slug = (tickers[0] if tickers else "unknown").replace(" ", "_")[:20]
    # Sanitise: keep only alnum, dash, underscore, dot
    ticker_slug = re.sub(r"[^A-Za-z0-9_\-.]", "", ticker_slug)
    date_range = ""
    if start_date and end_date:
        date_range = f"_{start_date}_{end_date}"
    short_hash = uuid.uuid4().hex[:6]
    return f"{module_name}_{ticker_slug}{date_range}_{now}_{short_hash}"


class ModuleRunner:
    """Wraps any module execution with checkpoint bookkeeping + WebSocket events."""

    MODULES = ("strategy", "backtest", "walkforward", "execution", "notifications", "settings", "audit", "comparison")

    def __init__(self, checkpoint_mgr: CheckpointManager, event_bus: EventBus):
        self.checkpoints = checkpoint_mgr
        self.events = event_bus

    async def run_module(
        self,
        module_name: str,
        execute_fn: Callable[[str], Coroutine[Any, Any, Any]],
        config: dict,
        *,
        tickers: Optional[List[str]] = None,
        start_date: Optional[str] = None,
        end_date: Optional[str] = None,
    ) -> Any:
        """
        Generic module execution wrapper.

        Args:
            module_name: one of MODULES
            execute_fn: async callable(run_id) that does the work
            config: config snapshot for reproducibility
            tickers: used to build a descriptive run_id
            start_date: used to build a descriptive run_id
            end_date: used to build a descriptive run_id
        """
        run_id = _build_run_id(module_name, tickers, start_date, end_date)

        # 1. Mark running
        self.checkpoints.start_run(module_name, run_id, config)
        await self.events.emit("module_status", {
            "module": module_name, "status": "running", "run_id": run_id,
        })

        try:
            # 2. Execute
            result = await execute_fn(run_id)

            # 3. Save output
            output_ref = self.checkpoints.save_output(
                run_id, module_name, result, as_file=True
            )

            # 4. Mark success
            self.checkpoints.complete_run(module_name, run_id, output_ref)
            await self.events.emit("module_status", {
                "module": module_name, "status": "success", "run_id": run_id,
            })

            return result

        except Exception as e:
            logger.exception("Module %s failed", module_name)
            self.checkpoints.fail_run(module_name, run_id, str(e))
            await self.events.emit("module_status", {
                "module": module_name, "status": "error",
                "run_id": run_id, "error": str(e),
            })
            raise

    async def run_full_pipeline(
        self,
        strategy_fn: Callable,
        backtest_fn: Callable,
        walkforward_fn: Optional[Callable],
        execution_fn: Optional[Callable],
        strategy_config: dict,
        backtest_config: dict,
        walkforward_config: Optional[dict] = None,
        execution_config: Optional[dict] = None,
        *,
        tickers: Optional[List[str]] = None,
        start_date: Optional[str] = None,
        end_date: Optional[str] = None,
    ) -> Dict[str, Any]:
        """
        The 'Go' button: runs modules sequentially, stopping on first failure.
        Skips walkforward/execution when their config is None or empty.
        """
        meta = dict(tickers=tickers, start_date=start_date, end_date=end_date)
        results: Dict[str, Any] = {}

        results["strategy"] = await self.run_module(
            "strategy", strategy_fn, strategy_config, **meta
        )
        results["backtest"] = await self.run_module(
            "backtest", backtest_fn, backtest_config, **meta
        )

        if walkforward_fn and walkforward_config:
            results["walkforward"] = await self.run_module(
                "walkforward", walkforward_fn, walkforward_config, **meta
            )
        else:
            results["walkforward"] = {"skipped": True, "reason": "Walk-forward not configured"}

        if execution_fn and execution_config:
            results["execution"] = await self.run_module(
                "execution", execution_fn, execution_config, **meta
            )
        else:
            results["execution"] = {"skipped": True, "reason": "Execution not configured"}

        return results
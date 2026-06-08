"""Module 1: Strategy Editor API endpoints."""

from fastapi import APIRouter, HTTPException, Request, UploadFile, File
from typing import List

from backend.models.schemas import (
    StrategyInfo,
    StrategyExplanation,
    StrategyParamUpdate,
)

router = APIRouter(prefix="/strategies", tags=["strategies"])


@router.get("", response_model=List[StrategyInfo])
async def list_strategies(request: Request) -> List[StrategyInfo]:
    """List all discovered strategies."""
    registry = request.app.state.strategy_registry
    return [
        StrategyInfo(
            id=sid,
            name=s.name(),
            version=s.version(),
            parameters=[p.__dict__ for p in s.parameters()],
            required_features=s.required_features(),
        )
        for sid, s in registry.strategies.items()
    ]


@router.get("/files")
async def list_strategy_files(request: Request) -> List[dict]:
    """List all .py files in the strategies directory."""
    registry = request.app.state.strategy_registry
    files = []
    for py_file in sorted(registry.strategies_dir.glob("*.py")):
        if py_file.name.startswith("_"):
            continue
        loaded = py_file.stem in registry.strategies
        files.append({
            "filename": py_file.name,
            "id": py_file.stem,
            "loaded": loaded,
            "size_bytes": py_file.stat().st_size,
        })
    return files


@router.get("/{strategy_id}", response_model=StrategyInfo)
async def get_strategy(strategy_id: str, request: Request) -> StrategyInfo:
    """Get strategy detail."""
    registry = request.app.state.strategy_registry
    s = registry.get(strategy_id)
    if not s:
        raise HTTPException(404, f"Strategy '{strategy_id}' not found")
    return StrategyInfo(
        id=strategy_id,
        name=s.name(),
        version=s.version(),
        parameters=[p.__dict__ for p in s.parameters()],
        required_features=s.required_features(),
    )


@router.post("/upload")
async def upload_strategy(request: Request, file: UploadFile = File(...)) -> dict:
    """Upload a .py strategy file."""
    if not file.filename.endswith(".py"):
        raise HTTPException(400, "File must be a .py file")

    registry = request.app.state.strategy_registry
    content = await file.read()

    # Track strategies before install
    before_keys = set(registry.strategies.keys())
    strategy_id = registry.install(file.filename, content)

    # Check if the strategy actually loaded
    if strategy_id not in registry.strategies and strategy_id not in before_keys:
        # Try to get the error by attempting a manual load
        import traceback
        try:
            import importlib.util
            dest = registry.strategies_dir / file.filename
            spec = importlib.util.spec_from_file_location(strategy_id, dest)
            if spec is None or spec.loader is None:
                raise HTTPException(
                    422,
                    f"Strategy '{file.filename}' could not be loaded as a Python module."
                )
            module = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(module)
            # If we get here, the file loaded but no valid strategy class was found
            raise HTTPException(
                422,
                f"File '{file.filename}' loaded but no valid StrategyInterface "
                f"subclass was found. Ensure the file contains a class that "
                f"inherits from StrategyInterface."
            )
        except HTTPException:
            raise
        except Exception as e:
            error_msg = traceback.format_exc()
            raise HTTPException(
                422,
                f"Strategy '{file.filename}' failed to load: {str(e)}\n\n{error_msg}"
            )

    return {"id": strategy_id, "message": f"Strategy '{strategy_id}' uploaded and loaded successfully"}


@router.post("/{strategy_id}/validate")
async def validate_strategy(strategy_id: str, request: Request) -> dict:
    """Validate that a strategy implements the required interface."""
    registry = request.app.state.strategy_registry
    s = registry.get(strategy_id)
    if not s:
        raise HTTPException(404, f"Strategy '{strategy_id}' not found")
    errors = registry.validate(strategy_id)
    return {"valid": len(errors) == 0, "errors": errors}


@router.get("/{strategy_id}/explain", response_model=StrategyExplanation)
async def explain_strategy(strategy_id: str, request: Request) -> StrategyExplanation:
    """Get layman + technical explanation of a strategy."""
    registry = request.app.state.strategy_registry
    s = registry.get(strategy_id)
    if not s:
        raise HTTPException(404, f"Strategy '{strategy_id}' not found")
    desc = s.describe()
    return StrategyExplanation(id=strategy_id, name=s.name(), **desc)


@router.put("/{strategy_id}/params")
async def update_params(
    strategy_id: str, body: StrategyParamUpdate, request: Request
) -> dict:
    """Update strategy parameters."""
    registry = request.app.state.strategy_registry
    s = registry.get(strategy_id)
    if not s:
        raise HTTPException(404, f"Strategy '{strategy_id}' not found")
    s.set_params(body.params)
    return {"message": "Parameters updated", "params": body.params}

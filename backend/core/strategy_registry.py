"""Auto-discover and manage strategy .py files."""

import importlib.util
import inspect
import logging
from pathlib import Path
from typing import Dict, List, Optional

from backend.core.strategy_interface import StrategyInterface

logger = logging.getLogger(__name__)


class StrategyRegistry:
    """Scans a directory for Python files that subclass StrategyInterface."""

    def __init__(self, strategies_dir: str | Path):
        self.strategies_dir = Path(strategies_dir)
        self.strategies: Dict[str, StrategyInterface] = {}

    def discover(self) -> None:
        """Scan the strategies directory and load all valid strategies."""
        if not self.strategies_dir.exists():
            logger.warning("Strategies directory does not exist: %s", self.strategies_dir)
            return

        for py_file in sorted(self.strategies_dir.glob("*.py")):
            if py_file.name.startswith("_"):
                continue
            self._load_file(py_file)

        logger.info("Discovered %d strategies: %s", len(self.strategies), list(self.strategies.keys()))

    def _load_file(self, path: Path) -> None:
        """Load a single .py file and extract StrategyInterface subclasses."""
        module_name = path.stem
        try:
            spec = importlib.util.spec_from_file_location(module_name, path)
            module = importlib.util.module_from_spec(spec)
            import sys
            sys.modules[module_name] = module
            spec.loader.exec_module(module)
        except Exception:
            logger.exception("Failed to load strategy file: %s", path)
            return

        for attr_name in dir(module):
            obj = getattr(module, attr_name)
            if (
                inspect.isclass(obj)
                and issubclass(obj, StrategyInterface)
                and obj is not StrategyInterface
            ):
                try:
                    instance = obj()
                    strategy_id = module_name
                    self.strategies[strategy_id] = instance
                    logger.info("Loaded strategy: %s (%s)", instance.name(), strategy_id)
                except Exception:
                    logger.exception("Failed to instantiate strategy %s from %s", attr_name, path)

    def get(self, strategy_id: str) -> Optional[StrategyInterface]:
        return self.strategies.get(strategy_id)

    def install(self, filename: str, content: bytes) -> str:
        """Save an uploaded .py file and load it."""
        dest = self.strategies_dir / filename
        dest.write_bytes(content)
        self._load_file(dest)
        return dest.stem

    def validate(self, strategy_id: str) -> List[str]:
        """Check that a strategy properly implements the interface. Returns error list."""
        s = self.get(strategy_id)
        if not s:
            return [f"Strategy '{strategy_id}' not found"]

        errors = []
        try:
            name = s.name()
            if not isinstance(name, str) or not name:
                errors.append("name() must return a non-empty string")
        except Exception as e:
            errors.append(f"name() raised: {e}")

        try:
            version = s.version()
            if not isinstance(version, str):
                errors.append("version() must return a string")
        except Exception as e:
            errors.append(f"version() raised: {e}")

        try:
            params = s.parameters()
            if not isinstance(params, list):
                errors.append("parameters() must return a list")
        except Exception as e:
            errors.append(f"parameters() raised: {e}")

        try:
            desc = s.describe()
            required_keys = {"summary", "technical", "entry_long", "entry_short", "exit_long", "exit_short", "risk_management"}
            missing = required_keys - set(desc.keys())
            if missing:
                errors.append(f"describe() missing keys: {missing}")
        except Exception as e:
            errors.append(f"describe() raised: {e}")

        try:
            features = s.required_features()
            if not isinstance(features, list):
                errors.append("required_features() must return a list")
        except Exception as e:
            errors.append(f"required_features() raised: {e}")

        return errors

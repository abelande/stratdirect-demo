"""Thin wrapper around myquantlab's feature pipeline."""

import sys
import logging
from typing import List, Optional, Tuple

import pandas as pd

from backend.config import settings

logger = logging.getLogger(__name__)

# Ensure myquantlab is importable
_mqlab = str(settings.myquantlab_path)
_mqlab_src = str(settings.myquantlab_path / "src")
for p in (_mqlab, _mqlab_src):
    if p not in sys.path:
        sys.path.insert(0, p)

from features.pipeline import PipelineConfig, build_feature_matrix  # noqa: E402


class FeatureService:
    """Wraps myquantlab build_feature_matrix with configurable toggles."""

    def __init__(self, config_overrides: Optional[dict] = None):
        self.config = PipelineConfig(**(config_overrides or {}))

    def build(self, df: pd.DataFrame) -> Tuple[pd.DataFrame, pd.DataFrame, List[str]]:
        """Run the feature pipeline.

        Returns:
            X: feature-only DataFrame
            full_df: OHLCV + all features
            feature_cols: list of feature column names
        """
        logger.info(
            "Building features (%d rows, config modules: %s)",
            len(df),
            [k for k, v in self.config.__dict__.items() if v is True],
        )
        X, full_df, feature_cols = build_feature_matrix(df, self.config)
        logger.info("Feature matrix: %d rows x %d features", len(X), len(feature_cols))
        return X, full_df, feature_cols

    def build_subset(
        self, df: pd.DataFrame, required_features: List[str]
    ) -> Tuple[pd.DataFrame, pd.DataFrame, List[str]]:
        """Build features, but only return the subset a strategy needs.

        If required_features is ["*"], returns everything.
        If required_features is [], skips feature computation entirely.
        """
        if not required_features:
            # Strategy only needs OHLCV
            return df, df, []

        X, full_df, all_cols = self.build(df)

        if required_features == ["*"]:
            return X, full_df, all_cols

        # Filter to only requested features (ignore missing gracefully)
        available = [c for c in required_features if c in all_cols]
        missing = [c for c in required_features if c not in all_cols]
        if missing:
            logger.warning("Strategy requested features not in pipeline output: %s", missing)

        return X[available], full_df, available

    def update_config(self, overrides: dict) -> None:
        """Replace the pipeline config."""
        self.config = PipelineConfig(**overrides)

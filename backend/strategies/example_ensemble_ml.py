"""Example ML strategy: uses myquantlab's ensemble inference engine."""

import json
import sys
import logging
from pathlib import Path
from typing import Dict, List, Optional

import pandas as pd

from backend.core.strategy_interface import Signal, StrategyInterface, StrategyParameter
from backend.config import settings

logger = logging.getLogger(__name__)

# Ensure myquantlab is importable
for p in (str(settings.myquantlab_path), str(settings.myquantlab_path / "src")):
    if p not in sys.path:
        sys.path.insert(0, p)


class EnsembleMLStrategy(StrategyInterface):
    """Uses a 7-model ensemble (RF, XGB, LGB, Logit, MLP, Meta-RF, Stacking)
    trained on 772 features to predict market direction."""

    def __init__(self):
        self.deploy_dir = str(settings.myquantlab_deploy_path)
        self.long_threshold = 0.55
        self.short_threshold = 0.45
        self.min_confidence = 0.1
        self._engine = None

        # Check if deployment artifacts exist
        deploy_path = Path(self.deploy_dir)
        inference_path = deploy_path / "inference.py"
        self._models_available = deploy_path.exists() and inference_path.exists()
        if not self._models_available:
            logger.warning(
                "EnsembleML: deployment directory missing or incomplete at %s. "
                "Run Full-RGNB.ipynb Section 15 to generate trained models.",
                self.deploy_dir,
            )

    def name(self) -> str:
        suffix = "" if self._models_available else " [NOT TRAINED]"
        return f"ML Ensemble (RGNB){suffix}"

    def version(self) -> str:
        return "1.0.0"

    def parameters(self) -> List[StrategyParameter]:
        return [
            StrategyParameter(
                "long_threshold", "float", 0.55,
                "P(bull) above which to go long", 0.5, 0.8,
            ),
            StrategyParameter(
                "short_threshold", "float", 0.45,
                "P(bull) below which to go short", 0.2, 0.5,
            ),
            StrategyParameter(
                "min_confidence", "float", 0.1,
                "Minimum confidence to trade", 0.0, 0.5,
            ),
        ]

    def describe(self) -> Dict[str, str]:
        status = (
            "Models loaded from deployment directory."
            if self._models_available
            else "⚠️ MODELS NOT AVAILABLE. Run Full-RGNB.ipynb Section 15 to "
                 "generate the deployment/ directory with trained .pkl models."
        )
        return {
            "summary": (
                "Uses a 7-model ensemble (Random Forest, XGBoost, LightGBM, "
                "Logistic Regression, MLP, Meta-RF, Stacking) trained on 772 "
                "engineered features to predict bullish/bearish probability."
            ),
            "technical": (
                "A blender model combines base model probabilities into a "
                f"final P(bullish). Threshold-based signal generation with "
                f"configurable confidence filter. Status: {status}"
            ),
            "entry_long": f"Ensemble P(bullish) >= {self.long_threshold}",
            "entry_short": f"Ensemble P(bullish) <= {self.short_threshold}",
            "exit_long": "Signal flips to SHORT or FLAT",
            "exit_short": "Signal flips to LONG or FLAT",
            "risk_management": (
                f"Confidence filter: only trade when "
                f"|P - 0.5| * 2 >= {self.min_confidence}"
            ),
        }

    def required_features(self) -> List[str]:
        return ["*"]  # Needs full 772-feature matrix

    def _load_engine(self):
        if self._engine is None:
            if not self._models_available:
                raise ValueError(
                    "ML Ensemble models not available. The deployment/ directory "
                    f"was not found at '{self.deploy_dir}'. Run the research "
                    "notebook (Full-RGNB.ipynb, Section 15) to generate trained "
                    "model artifacts before using this strategy."
                )
            from deployment.inference import TradingInference
            self._engine = TradingInference(self.deploy_dir)

            # Get authoritative feature names from the trained model itself
            # (more reliable than config which may list a superset)
            ref_model = self._engine.models.get("rf") or next(iter(self._engine.models.values()))
            if hasattr(ref_model, "feature_names_in_"):
                self._feature_names: List[str] = list(ref_model.feature_names_in_)
            else:
                # Fallback to config
                deploy_path = Path(self.deploy_dir)
                configs = sorted(deploy_path.glob("config_*.json"))
                if configs:
                    with open(configs[-1]) as f:
                        cfg = json.load(f)
                    self._feature_names = cfg.get("feature_names", [])
                else:
                    self._feature_names = []
            logger.info("EnsembleML: model expects %d features", len(self._feature_names))

    def _align_features(self, df: pd.DataFrame) -> pd.DataFrame:
        """Align DataFrame columns to match the exact feature set the models expect.

        - Keeps only columns in self._feature_names
        - Fills missing columns with 0.0
        - Reorders to the training-time column order
        """
        if not self._feature_names:
            return df

        expected = self._feature_names
        available = set(df.columns)
        matched = [c for c in expected if c in available]
        filled = [c for c in expected if c not in available]

        logger.info(
            "Feature alignment: %d/%d matched, %d filled with zeros: %s",
            len(matched), len(expected), len(filled), filled,
        )

        # Store for reporting
        self._last_alignment = {
            "total": len(expected),
            "matched": len(matched),
            "filled_count": len(filled),
            "filled_names": filled,
        }

        aligned = df.reindex(columns=expected, fill_value=0.0)
        return aligned

    def fit(self, train_df: pd.DataFrame) -> None:
        # Pre-trained models — just ensure engine is loaded
        self._load_engine()

    def generate_signals(self, df: pd.DataFrame) -> List[Signal]:
        self._load_engine()

        # Align feature columns once for the whole DataFrame
        df_aligned = self._align_features(df)

        signals = []
        for i in range(len(df_aligned)):
            row = df_aligned.iloc[[i]]
            try:
                result = self._engine.predict(row)
            except Exception as exc:
                logger.debug("Prediction failed row %d: %s", i, exc)
                continue

            if result["confidence"] < self.min_confidence:
                continue

            signals.append(Signal(
                timestamp=df.index[i],
                direction=result["signal"],
                strength=result["confidence"],
                reason=(
                    f"Ensemble P(bull)={result['probability']:.3f}, "
                    f"signal={result['signal_label']}"
                ),
                metadata=result.get("components", {}),
            ))

        return signals

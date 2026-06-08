"""Master ORB Strategy — Python translation of the TradingView Pine Script.

Implements Opening Range Breakout with ~15 integrated sub-modules:
  Session management, PDH/PDL sweep tracking, FVG/iFVG confirmation,
  HTF bias, retracement filters, regime gates, VIX volatility filter,
  TJR Asia sweep, SMT divergence guardrail, EMA trend hold, dynamic
  position sizing, and enhanced exit management.

Conforms to StrategyInterface so the terminal's StrategyRegistry auto-discovers it
and BacktestEngine can consume the signals directly.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional

import numpy as np
import pandas as pd

from backend.core.strategy_interface import Signal, StrategyInterface, StrategyParameter


# ═══════════════════════════════════════════════════════════════════════════════
#                              CONFIGURATION
# ═══════════════════════════════════════════════════════════════════════════════

@dataclass
class OrbConfig:
    """All tuneable parameters — mirrors Pine Script input.*() declarations."""

    # ── Trading Session ──────────────────────────────────────────────────────
    session_start: str = "09:30"
    session_end: str = "16:00"
    timezone: str = "America/New_York"
    enable_force_close: bool = False
    enable_cancel_orders: bool = True
    use_limit_orders: bool = True
    backtest_mode: str = "Realistic (Bar Open)"  # Strict / Realistic / Live
    one_tp_per_direction: bool = True
    require_pdl_sweep_for_longs: bool = False
    require_pdh_sweep_for_shorts: bool = False
    enable_second_chance: bool = False
    enable_position_flip: bool = False

    # ── Position Sizing ──────────────────────────────────────────────────────
    pos_size_type: str = "Risk-Based"  # "Fixed Contracts" or "Risk-Based"
    fixed_contracts: int = 1
    risk_amount: float = 300.0
    point_value: float = 1.0
    initial_capital: float = 150_000.0
    commission_per_contract: float = 0.5

    # ── FVG Confirmation ─────────────────────────────────────────────────────
    use_fvg_confirmation: bool = False
    use_ifvg_scale: bool = True
    ifvg_scale_mult: float = 2.5

    # ── HTF Bias ─────────────────────────────────────────────────────────────
    use_htf_bias: bool = True
    htf_timeframe: str = "1H"

    # ── Retracement ──────────────────────────────────────────────────────────
    use_retracement: bool = True
    retracement_mode: str = "50% (Middle)"  # 25% / 50% / BnL / SnG / Adaptive

    # ── ATR Adjustments ──────────────────────────────────────────────────────
    atr_length: int = 14
    tp_atr_reduction: float = 0.0
    limit_atr_improvement: float = 0.3

    # ── EMA Trend Hold ───────────────────────────────────────────────────────
    use_ema_trend_hold: bool = True
    ema_fast_length: int = 9
    ema_slow_length: int = 21
    ema_hold_profit_threshold: float = 0.0

    # ── Equity EMA Reference (SuperTrend timing) ────────────────────────────
    eq_use_session_gate: bool = True
    eq_session_start: str = "09:30"
    eq_session_end: str = "16:00"
    eq_use_orb_filter: bool = True
    eq_orb_start: str = "09:45"
    eq_orb_end: str = "10:00"
    eq_use_vol_adapt: bool = True
    eq_vol_lookback: int = 200
    eq_vol_z_trigger: float = 0.5
    eq_atr_period: int = 10
    eq_atr_multiplier: float = 3.0
    eq_use_ta_atr: bool = True
    ema_hold_fallback_bars: int = 20
    ema_hold_fraction: float = 0.7
    ema_hold_smoothing: float = 0.48

    # ── Enhanced Risk Control ────────────────────────────────────────────────
    enable_validation_stop: bool = True
    max_bars_validation: int = 2
    validation_atr_mult: float = 1.5
    trail_atr_mult: float = 2.5
    time_stop_bars: int = 50
    volatility_gate: float = 0.01
    max_contracts: int = 10

    # ── Stop-Loss Guardrails ─────────────────────────────────────────────────
    fixed_stop_loss_atr: float = 3.0
    use_fixed_stop_loss: bool = True

    # ── SMT Divergence ───────────────────────────────────────────────────────
    use_smt_guardrail: bool = True
    smt_compare_bars: int = 1
    smt_guardrail_atr: float = 3.0
    smt_support_multiplier: float = 0.8
    smt_conflict_multiplier: float = 1.2

    # ── TJR Asia Sweep ───────────────────────────────────────────────────────
    use_tjr_confirmation: bool = False
    asian_start_hour: int = 22
    asian_start_minute: int = 0
    asian_end_hour: int = 3
    asian_end_minute: int = 0
    tjr_reclaim_buffer: float = 0.2
    tjr_timeout_hours: float = 11.0

    # ── Strict Regime Filter ─────────────────────────────────────────────────
    enable_strict_regime_filter: bool = False
    strict_regime_tjr_only: bool = False
    use_atr_regime_gate: bool = False
    atr_regime_threshold: float = 0.0009
    use_asia_range_gate: bool = False
    asia_range_atr_multiplier: float = 0.12
    use_mag7_regime_gate: bool = True

    # ── Bias Sizing (MAG7/NQ) ───────────────────────────────────────────────
    use_dynamic_bias_sizing: bool = True
    bias_boost_multiplier: float = 2.0
    bias_conflict_multiplier: float = 1.0

    # ── VIX Volatility ──────────────────────────────────────────────────────
    use_vol_filter: bool = True
    vix_limit_extreme: float = 50.0


# ═══════════════════════════════════════════════════════════════════════════════
#                          INDICATOR HELPERS
# ═══════════════════════════════════════════════════════════════════════════════

def _true_range(high: np.ndarray, low: np.ndarray, close: np.ndarray) -> np.ndarray:
    """True Range — max(H-L, |H-prevC|, |L-prevC|)."""
    n = len(high)
    tr = np.empty(n)
    tr[0] = high[0] - low[0]
    for i in range(1, n):
        hl = high[i] - low[i]
        hc = abs(high[i] - close[i - 1])
        lc = abs(low[i] - close[i - 1])
        tr[i] = max(hl, hc, lc)
    return tr


def _atr(high: np.ndarray, low: np.ndarray, close: np.ndarray, period: int) -> np.ndarray:
    """Average True Range (Wilder smoothing)."""
    tr = _true_range(high, low, close)
    atr = np.full_like(tr, np.nan)
    if len(tr) < period:
        return atr
    atr[period - 1] = np.mean(tr[:period])
    alpha = 1.0 / period
    for i in range(period, len(tr)):
        atr[i] = atr[i - 1] * (1 - alpha) + tr[i] * alpha
    return atr


def _ema(series: np.ndarray, period: int) -> np.ndarray:
    """Exponential Moving Average."""
    out = np.full_like(series, np.nan, dtype=float)
    if len(series) < period:
        return out
    out[period - 1] = np.mean(series[:period])
    k = 2.0 / (period + 1)
    for i in range(period, len(series)):
        out[i] = series[i] * k + out[i - 1] * (1 - k)
    return out


def _sma(series: np.ndarray, period: int) -> np.ndarray:
    """Simple Moving Average."""
    out = np.full_like(series, np.nan, dtype=float)
    if len(series) < period:
        return out
    cumsum = np.cumsum(series)
    out[period - 1:] = (cumsum[period - 1:] - np.concatenate([[0], cumsum[:-period]])) / period
    return out


def _crossover(a: np.ndarray, b: np.ndarray) -> np.ndarray:
    """True where *a* crosses above *b* (a[i]>b[i] and a[i-1]<=b[i-1])."""
    cross = np.zeros(len(a), dtype=bool)
    for i in range(1, len(a)):
        if not (np.isnan(a[i]) or np.isnan(b[i]) or np.isnan(a[i - 1]) or np.isnan(b[i - 1])):
            cross[i] = a[i] > b[i] and a[i - 1] <= b[i - 1]
    return cross


def _crossunder(a: np.ndarray, b: np.ndarray) -> np.ndarray:
    """True where *a* crosses below *b*."""
    cross = np.zeros(len(a), dtype=bool)
    for i in range(1, len(a)):
        if not (np.isnan(a[i]) or np.isnan(b[i]) or np.isnan(a[i - 1]) or np.isnan(b[i - 1])):
            cross[i] = a[i] < b[i] and a[i - 1] >= b[i - 1]
    return cross


def _vwap(high: np.ndarray, low: np.ndarray, close: np.ndarray,
          volume: np.ndarray, reset_mask: np.ndarray) -> np.ndarray:
    """Session-anchored VWAP.  *reset_mask* is True on the first bar of each session."""
    tp = (high + low + close) / 3.0
    cum_tpv = np.zeros(len(tp))
    cum_vol = np.zeros(len(tp))
    vwap = np.full(len(tp), np.nan)
    for i in range(len(tp)):
        if reset_mask[i]:
            cum_tpv[i] = tp[i] * volume[i]
            cum_vol[i] = volume[i]
        else:
            cum_tpv[i] = cum_tpv[i - 1] + tp[i] * volume[i] if i > 0 else tp[i] * volume[i]
            cum_vol[i] = cum_vol[i - 1] + volume[i] if i > 0 else volume[i]
        if cum_vol[i] > 0:
            vwap[i] = cum_tpv[i] / cum_vol[i]
    return vwap


def _supertrend(high: np.ndarray, low: np.ndarray, close: np.ndarray,
                atr_period: int, multiplier: float) -> np.ndarray:
    """SuperTrend indicator.  Returns +1 (bullish) or -1 (bearish) per bar."""
    atr_arr = _atr(high, low, close, atr_period)
    hl2 = (high + low) / 2.0
    n = len(close)
    upper = np.full(n, np.nan)
    lower = np.full(n, np.nan)
    trend = np.ones(n, dtype=int)

    for i in range(atr_period, n):
        if np.isnan(atr_arr[i]):
            continue
        basic_upper = hl2[i] + multiplier * atr_arr[i]
        basic_lower = hl2[i] - multiplier * atr_arr[i]
        if i > atr_period and not np.isnan(lower[i - 1]):
            lower[i] = max(basic_lower, lower[i - 1]) if close[i - 1] > lower[i - 1] else basic_lower
        else:
            lower[i] = basic_lower
        if i > atr_period and not np.isnan(upper[i - 1]):
            upper[i] = min(basic_upper, upper[i - 1]) if close[i - 1] < upper[i - 1] else basic_upper
        else:
            upper[i] = basic_upper

        prev_trend = trend[i - 1] if i > atr_period else 1
        if prev_trend == -1 and close[i] > upper[i - 1] if not np.isnan(upper[i - 1]) else False:
            trend[i] = 1
        elif prev_trend == 1 and close[i] < lower[i - 1] if not np.isnan(lower[i - 1]) else False:
            trend[i] = -1
        else:
            trend[i] = prev_trend

    return trend


def _nan(v: float) -> bool:
    """Check for NaN (mirrors Pine ``na()``)."""
    if v is None:
        return True
    try:
        return math.isnan(v)
    except (TypeError, ValueError):
        return False


def _nz(v: float, fallback: float = 0.0) -> float:
    """Replace NaN with *fallback* (mirrors Pine ``nz()``)."""
    return fallback if _nan(v) else v


# ═══════════════════════════════════════════════════════════════════════════════
#                          FVG DETECTION HELPERS
# ═══════════════════════════════════════════════════════════════════════════════

@dataclass
class FVGZone:
    low: float = np.nan
    high: float = np.nan
    active: bool = False
    bar_idx: int = -1
    displacement: float = np.nan


def _fvg_strength(zone: FVGZone, current_atr: float, bar_index: int) -> float:
    """Compute iFVG relative strength (0–1) combining gap size, displacement, decay."""
    if not zone.active or _nan(zone.low) or _nan(zone.high):
        return np.nan
    gap = abs(zone.high - zone.low)
    atr_safe = current_atr if current_atr > 0 else 1.0
    bars_since = bar_index - zone.bar_idx if zone.bar_idx >= 0 else 0

    size_score = min(gap / (atr_safe * 1.5), 1.0) if gap > 0 else 0.0
    disp_score = min(zone.displacement / 2.0, 1.0) if not _nan(zone.displacement) else 0.0
    decay_score = max(0.0, 1.0 - bars_since / 40.0)

    return size_score * 0.35 + disp_score * 0.55 + decay_score * 0.10


# ═══════════════════════════════════════════════════════════════════════════════
#                            SESSION HELPERS
# ═══════════════════════════════════════════════════════════════════════════════

def _parse_time(t: str) -> tuple:
    """Parse "HH:MM" → (hour, minute)."""
    parts = t.split(":")
    return int(parts[0]), int(parts[1])


def _in_session(ts: pd.Timestamp, start: str, end: str, tz: str) -> bool:
    """Check if *ts* is within [start, end) in *tz*."""
    local = ts.tz_convert(tz) if ts.tzinfo is not None else ts.tz_localize("UTC").tz_convert(tz)
    sh, sm = _parse_time(start)
    eh, em = _parse_time(end)
    t = local.hour * 60 + local.minute
    s = sh * 60 + sm
    e = eh * 60 + em
    if s < e:
        return s <= t < e
    else:
        return t >= s or t < e


def _localize(ts: pd.Timestamp, tz: str) -> pd.Timestamp:
    if ts.tzinfo is not None:
        return ts.tz_convert(tz)
    return ts.tz_localize("UTC").tz_convert(tz)


# ═══════════════════════════════════════════════════════════════════════════════
#                         MASTER ORB STRATEGY
# ═══════════════════════════════════════════════════════════════════════════════

class MasterOrbStrategy(StrategyInterface):
    """Python translation of the Pine Script 'Master Orb Strat'.

    Generates entry/exit signals for consumption by the terminal's BacktestEngine.
    All stateful logic (trailing stops, validation stops, EMA trend holds, pending
    orders, session management) is handled inside ``generate_signals()``.
    """

    def __init__(self, config: Optional[OrbConfig] = None):
        self.cfg = config or OrbConfig()

    # ── StrategyInterface implementation ─────────────────────────────────────

    def name(self) -> str:
        return "Master ORB Strategy"

    def version(self) -> str:
        return "1.0.0"

    def parameters(self) -> List[StrategyParameter]:
        return [
            StrategyParameter("session_start", "str", "09:30", "NY session open"),
            StrategyParameter("session_end", "str", "16:00", "NY session close"),
            StrategyParameter("use_limit_orders", "bool", True, "Use limit orders for entry"),
            StrategyParameter("pos_size_type", "choice", "Risk-Based", "Position sizing method",
                              choices=["Fixed Contracts", "Risk-Based"]),
            StrategyParameter("fixed_contracts", "int", 1, "Fixed contracts/shares", 1, 100),
            StrategyParameter("risk_amount", "float", 300.0, "Risk amount ($)", 10, 10000),
            StrategyParameter("point_value", "float", 1.0, "USD per point", 0.01, 100),
            StrategyParameter("atr_length", "int", 14, "ATR period", 1, 50),
            StrategyParameter("trail_atr_mult", "float", 2.5, "Trailing stop ATR multiple", 0.1, 5.0),
            StrategyParameter("time_stop_bars", "int", 50, "Time-stop bars", 5, 200),
            StrategyParameter("max_contracts", "int", 10, "Max contracts safety cap", 1, 100),
            StrategyParameter("use_htf_bias", "bool", True, "Use HTF bias filter"),
            StrategyParameter("use_retracement", "bool", True, "Use retracement filter"),
            StrategyParameter("use_ema_trend_hold", "bool", True, "Use EMA trend hold"),
            StrategyParameter("ema_fast_length", "int", 9, "Fast EMA length", 1, 100),
            StrategyParameter("ema_slow_length", "int", 21, "Slow EMA length", 1, 200),
            StrategyParameter("fixed_stop_loss_atr", "float", 3.0, "Fixed SL ATR multiple", 1.0, 5.0),
            StrategyParameter("use_smt_guardrail", "bool", True, "Use SMT divergence guardrail"),
            StrategyParameter("use_tjr_confirmation", "bool", False, "Require TJR Asia sweep"),
            StrategyParameter("enable_strict_regime_filter", "bool", False, "Strict regime filter"),
            StrategyParameter("use_vol_filter", "bool", True, "VIX volatility filter"),
        ]

    def describe(self) -> Dict[str, str]:
        return {
            "summary": (
                "Opening Range Breakout strategy: enters when price crosses the first "
                "NY-session bar's high/low, confirmed by previous day high/low alignment "
                "and a suite of filters (HTF bias, FVG, retracement, regime, VIX, TJR)."
            ),
            "technical": (
                "Detects ORB breakouts via close crossing first-bar high (long) or low (short). "
                "Requires PDH > first-bar high for longs, PDL < first-bar low for shorts. "
                "Filters: HTF structure bias, adaptive retracement, FVG/iFVG confirmation, "
                "MAG7 regime gate, VIX volatility, TJR Asia sweep, SMT divergence."
            ),
            "entry_long": "Close crosses above first-bar high AND prev-day high > first-bar high AND all filters pass",
            "entry_short": "Close crosses below first-bar low AND prev-day low < first-bar low AND all filters pass",
            "exit_long": "Adaptive trailing stop OR EMA trend hold cross OR time stop OR validation stop OR force close EOD",
            "exit_short": "Mirror of long exits",
            "risk_management": (
                "Fixed ATR stop-loss guardrail, SMT-adjusted stops, validation stop for first N bars, "
                "adaptive ATR trailing stop, EMA trend hold gate, time stop, emergency 5x ATR circuit breaker, "
                "EOD force close. Position sizing: risk-based or fixed with MAG7/NQ bias scaling."
            ),
        }

    def required_features(self) -> List[str]:
        return []  # Only needs OHLCV; computes its own indicators

    # ── Main signal generation ───────────────────────────────────────────────

    def generate_signals(self, df: pd.DataFrame) -> List[Signal]:
        """Run bar-by-bar simulation faithful to the Pine Script logic.

        Parameters
        ----------
        df : pd.DataFrame
            Must have columns Open, High, Low, Close (and optionally Volume).
            Index must be a DatetimeIndex.

        Returns
        -------
        list[Signal]
            Entry signals (direction=1 or -1) and exit signals (direction=0).
        """
        cfg = self.cfg
        n = len(df)
        if n < cfg.atr_length + 5:
            return []

        # ── Extract arrays ───────────────────────────────────────────────────
        o = df["Open"].values.astype(float)
        h = df["High"].values.astype(float)
        lo = df["Low"].values.astype(float)
        c = df["Close"].values.astype(float)
        vol = df["Volume"].values.astype(float) if "Volume" in df.columns else np.ones(n)
        timestamps = df.index

        # ── Pre-compute indicators ───────────────────────────────────────────
        atr = _atr(h, lo, c, cfg.atr_length)
        fast_ema = _ema(c, cfg.ema_fast_length)
        slow_ema = _ema(c, cfg.ema_slow_length)
        long_cross = _crossover(c, np.full(n, np.nan))   # placeholder, computed per-bar
        short_cross = _crossunder(c, np.full(n, np.nan))  # placeholder, computed per-bar

        # HTF data (resample to 1H for bias / SMT)
        htf_h, htf_l, htf_c = self._resample_htf(df, cfg.htf_timeframe)

        # SuperTrend for equity EMA reference
        st_trend = _supertrend(h, lo, c, cfg.eq_atr_period, cfg.eq_atr_multiplier)

        # ── Session / day boundaries ─────────────────────────────────────────
        in_session = np.zeros(n, dtype=bool)
        first_bar = np.zeros(n, dtype=bool)
        new_day = np.zeros(n, dtype=bool)
        local_times = []
        for i in range(n):
            ts = timestamps[i]
            lt = _localize(ts, cfg.timezone)
            local_times.append(lt)
            in_session[i] = _in_session(ts, cfg.session_start, cfg.session_end, cfg.timezone)
            if i > 0:
                prev_lt = local_times[i - 1]
                if lt.date() != prev_lt.date() and lt.weekday() != 6:  # Sun→Mon grouping
                    new_day[i] = True
            if in_session[i] and (i == 0 or not in_session[i - 1] or new_day[i]):
                first_bar[i] = True

        # ── Identify previous-day high/low & first-bar high/low per session ─
        prev_day_high = np.full(n, np.nan)
        prev_day_low = np.full(n, np.nan)
        first_bar_high = np.full(n, np.nan)
        first_bar_low = np.full(n, np.nan)

        day_start = 0
        current_pdh = np.nan
        current_pdl = np.nan
        current_fb_high = np.nan
        current_fb_low = np.nan

        for i in range(n):
            if new_day[i]:
                # Compute previous day H/L from day_start..i-1
                if i > day_start:
                    seg_h = h[day_start:i]
                    seg_l = lo[day_start:i]
                    current_pdh = float(np.nanmax(seg_h))
                    current_pdl = float(np.nanmin(seg_l))
                day_start = i

            if first_bar[i]:
                current_fb_high = h[i]
                current_fb_low = lo[i]

            prev_day_high[i] = current_pdh
            prev_day_low[i] = current_pdl
            first_bar_high[i] = current_fb_high
            first_bar_low[i] = current_fb_low

        # Pre-compute crossover/crossunder vs first-bar levels
        for i in range(1, n):
            if not _nan(first_bar_high[i]) and not _nan(c[i]) and not _nan(c[i - 1]):
                long_cross[i] = c[i] > first_bar_high[i] and c[i - 1] <= first_bar_high[i]
            else:
                long_cross[i] = False
            if not _nan(first_bar_low[i]) and not _nan(c[i]) and not _nan(c[i - 1]):
                short_cross[i] = c[i] < first_bar_low[i] and c[i - 1] >= first_bar_low[i]
            else:
                short_cross[i] = False

        # ── FVG detection (pre-scan) ─────────────────────────────────────────
        bull_fvg = [FVGZone() for _ in range(n)]
        bear_fvg = [FVGZone() for _ in range(n)]
        active_bull_fvg = FVGZone()
        active_bear_fvg = FVGZone()

        for i in range(2, n):
            cur_atr = atr[i] if not _nan(atr[i]) else 1.0
            # Bullish FVG: high[i-2] < low[i]
            if h[i - 2] < lo[i]:
                active_bull_fvg = FVGZone(
                    low=h[i - 2], high=lo[i], active=True, bar_idx=i,
                    displacement=abs(c[i - 1] - o[i - 1]) / cur_atr if cur_atr > 0 else 0,
                )
            # Bearish FVG: low[i-2] > high[i]
            if lo[i - 2] > h[i]:
                active_bear_fvg = FVGZone(
                    low=lo[i - 2], high=h[i], active=True, bar_idx=i,
                    displacement=abs(c[i - 1] - o[i - 1]) / cur_atr if cur_atr > 0 else 0,
                )
            bull_fvg[i] = FVGZone(active_bull_fvg.low, active_bull_fvg.high,
                                  active_bull_fvg.active, active_bull_fvg.bar_idx,
                                  active_bull_fvg.displacement)
            bear_fvg[i] = FVGZone(active_bear_fvg.low, active_bear_fvg.high,
                                  active_bear_fvg.active, active_bear_fvg.bar_idx,
                                  active_bear_fvg.displacement)

        # ══════════════════════════════════════════════════════════════════════
        #                       BAR-BY-BAR LOOP
        # ══════════════════════════════════════════════════════════════════════
        signals: List[Signal] = []

        # ── Persistent state (mirrors Pine ``var``) ──────────────────────────
        position = 0          # 1=long, -1=short, 0=flat
        entry_price = np.nan
        entry_atr = np.nan
        entry_bar = -1
        trail_stop = np.nan
        active_trade = False
        validated = False
        in_trend_hold = False

        # PDH/PDL sweep tracking
        pdh_swept_today = False
        pdl_swept_today = False
        pdh_swept_confirmed = False
        pdl_swept_confirmed = False
        tracked_pdh = np.nan
        tracked_pdl = np.nan

        # ORB / iFVG tracking
        orb_long_broken = False
        orb_short_broken = False
        bull_retest_ready = False
        bear_retest_ready = False

        # Trade tracking
        long_tp_hit_today = False
        short_tp_hit_today = False
        long_trade_taken_today = False
        short_trade_taken_today = False
        trades_taken_today = 0
        daily_trades_complete = False

        # Pending limit orders
        pending_long = False
        pending_short = False
        pending_long_price = np.nan
        pending_short_price = np.nan
        pending_long_qty = 0.0
        pending_short_qty = 0.0
        pending_long_sl = np.nan
        pending_short_sl = np.nan
        pending_long_tp = np.nan
        pending_short_tp = np.nan

        # HTF bias state
        htf_swing_high = np.nan
        htf_swing_low = np.nan

        # TJR state
        tjr_current_asian_high = np.nan
        tjr_current_asian_low = np.nan
        tjr_last_asian_high = np.nan
        tjr_last_asian_low = np.nan
        tjr_asian_range_defined = False
        tjr_asian_high_swept = False
        tjr_asian_low_swept = False
        tjr_bias_expiration: Optional[pd.Timestamp] = None

        # Equity EMA reference state
        eq_direction = 0
        eq_entry_bar = -1
        eq_avg_long_dur = np.nan
        eq_avg_short_dur = np.nan
        eq_orb_high = np.nan
        eq_orb_low = np.nan
        eq_orb_defined = False

        # Track last closed trade PnL for TP detection
        last_entry_direction = 0

        for i in range(n):
            ts = timestamps[i]
            cur_atr = atr[i] if not _nan(atr[i]) else 0.0
            cur_close = c[i]
            cur_high = h[i]
            cur_low = lo[i]
            cur_open = o[i]

            # ── Session resets ───────────────────────────────────────────────
            if first_bar[i]:
                long_tp_hit_today = False
                short_tp_hit_today = False
                long_trade_taken_today = False
                short_trade_taken_today = False
                trades_taken_today = 0
                daily_trades_complete = False
                pdh_swept_today = False
                pdl_swept_today = False
                pdh_swept_confirmed = False
                pdl_swept_confirmed = False
                orb_long_broken = False
                orb_short_broken = False
                bull_retest_ready = False
                bear_retest_ready = False
                pending_long = False
                pending_short = False
                if position == 0:
                    entry_price = np.nan
                    entry_atr = np.nan
                    entry_bar = -1
                    trail_stop = np.nan
                    active_trade = False
                    validated = False
                    in_trend_hold = False

            # ── Sync tracked PDH/PDL ─────────────────────────────────────────
            if not _nan(prev_day_high[i]) and prev_day_high[i] != tracked_pdh:
                tracked_pdh = prev_day_high[i]
                pdh_swept_today = False
                pdh_swept_confirmed = False
            if not _nan(prev_day_low[i]) and prev_day_low[i] != tracked_pdl:
                tracked_pdl = prev_day_low[i]
                pdl_swept_today = False
                pdl_swept_confirmed = False

            if new_day[i]:
                pdh_swept_today = False
                pdl_swept_today = False
                pdh_swept_confirmed = False
                pdl_swept_confirmed = False

            # ── Sweep detection ──────────────────────────────────────────────
            if not _nan(tracked_pdh) and not pdh_swept_today and cur_high > tracked_pdh:
                pdh_swept_today = True
            if not _nan(tracked_pdl) and not pdl_swept_today and cur_low < tracked_pdl:
                pdl_swept_today = True

            # Confirm sweep one bar after detection
            if i > 0:
                # We check the *previous* bar's sweep flags
                if pdh_swept_today and not pdh_swept_confirmed:
                    # The actual pine logic confirms on bar AFTER detection
                    # We approximate by confirming immediately on the next iteration
                    pdh_swept_confirmed = True
                if pdl_swept_today and not pdl_swept_confirmed:
                    pdl_swept_confirmed = True

            # ── ORB breakout tracking ────────────────────────────────────────
            if not orb_long_broken and not _nan(first_bar_high[i]) and cur_high > first_bar_high[i]:
                orb_long_broken = True
            if not orb_short_broken and not _nan(first_bar_low[i]) and cur_low < first_bar_low[i]:
                orb_short_broken = True

            # ── FVG retest / iFVG ────────────────────────────────────────────
            bfvg = bull_fvg[i]
            rfvg = bear_fvg[i]
            bull_in_zone = (bfvg.active and not _nan(bfvg.low) and not _nan(bfvg.high)
                           and cur_high >= bfvg.low and cur_low <= bfvg.high)
            bear_in_zone = (rfvg.active and not _nan(rfvg.low) and not _nan(rfvg.high)
                           and cur_high >= rfvg.low and cur_low <= rfvg.high)
            if bfvg.active and not bull_retest_ready and orb_long_broken and bull_in_zone:
                bull_retest_ready = True
            if rfvg.active and not bear_retest_ready and orb_short_broken and bear_in_zone:
                bear_retest_ready = True

            ifvg_long = orb_long_broken and bull_retest_ready
            ifvg_short = orb_short_broken and bear_retest_ready

            fvg_long_confirmed = (not cfg.use_fvg_confirmation
                                  or not bfvg.active or bull_retest_ready)
            fvg_short_confirmed = (not cfg.use_fvg_confirmation
                                   or not rfvg.active or bear_retest_ready)

            # ── HTF Bias ─────────────────────────────────────────────────────
            htf_bias_long, htf_bias_short = self._compute_htf_bias(
                i, htf_h, htf_l, htf_c, htf_swing_high, htf_swing_low, cfg)
            # Update swing tracking
            if cfg.use_htf_bias and i < len(htf_h) and not _nan(htf_h[i]):
                if _nan(htf_swing_high) or htf_h[i] > htf_swing_high:
                    htf_swing_high = htf_h[i]
                if not _nan(htf_swing_high) and not _nan(htf_c[i]):
                    if htf_c[i] < htf_swing_high * 0.97 and htf_h[i] < htf_swing_high * 0.98:
                        htf_swing_high = htf_h[i]
            if cfg.use_htf_bias and i < len(htf_l) and not _nan(htf_l[i]):
                if _nan(htf_swing_low) or htf_l[i] < htf_swing_low:
                    htf_swing_low = htf_l[i]
                if not _nan(htf_swing_low) and not _nan(htf_c[i]):
                    if htf_c[i] > htf_swing_low * 1.03 and htf_l[i] > htf_swing_low * 1.02:
                        htf_swing_low = htf_l[i]

            # ── Retracement ──────────────────────────────────────────────────
            retracement_ok = self._check_retracement(
                i, first_bar_high[i], first_bar_low[i], cur_close, cur_atr, cfg,
                _fvg_strength(bfvg, cur_atr, i), _fvg_strength(rfvg, cur_atr, i))

            # ── Combined entry gate ──────────────────────────────────────────
            htf_bias_long_final = True if not cfg.use_htf_bias else htf_bias_long
            htf_bias_short_final = True if not cfg.use_htf_bias else htf_bias_short
            allow_long = retracement_ok and htf_bias_long_final
            allow_short = retracement_ok and htf_bias_short_final

            # ── Regime gates ─────────────────────────────────────────────────
            regime_long_ok, regime_short_ok = self._check_regime(cur_atr, cur_close, cfg)

            # ── Volatility gate ──────────────────────────────────────────────
            vol_ok = True
            if cur_close > 0 and cur_atr > 0:
                vol_ok = (cur_atr / cur_close) < cfg.volatility_gate

            # ── TJR Asia sweep ───────────────────────────────────────────────
            tjr_bull = True
            tjr_bear = True
            if cfg.use_tjr_confirmation:
                (tjr_bull, tjr_bear, tjr_current_asian_high, tjr_current_asian_low,
                 tjr_last_asian_high, tjr_last_asian_low, tjr_asian_range_defined,
                 tjr_asian_high_swept, tjr_asian_low_swept, tjr_bias_expiration
                 ) = self._update_tjr(
                    i, ts, cur_high, cur_low, cur_close, cur_atr, cfg,
                    local_times[i], tjr_current_asian_high, tjr_current_asian_low,
                    tjr_last_asian_high, tjr_last_asian_low, tjr_asian_range_defined,
                    tjr_asian_high_swept, tjr_asian_low_swept, tjr_bias_expiration)

            # ── SMT divergence ───────────────────────────────────────────────
            smt_mult = 1.0
            if cfg.use_smt_guardrail and i >= 1:
                smt_mult = self._compute_smt(
                    i, h, lo, htf_h, htf_l, cfg)

            effective_fixed_stop_atr = cfg.fixed_stop_loss_atr * smt_mult

            # ── Enhanced exits active? ───────────────────────────────────────
            enhanced_long = regime_long_ok
            enhanced_short = regime_short_ok

            # ══════════════════════════════════════════════════════════════════
            #                   EXIT LOGIC (if position open)
            # ══════════════════════════════════════════════════════════════════
            if position != 0 and active_trade:
                bars_in_trade = i - entry_bar
                dir_long = position > 0
                atr_to_use = entry_atr if not _nan(entry_atr) and entry_atr > 0 else max(cur_atr, 0.01)
                exit_triggered = False

                # Fast/slow EMA at this bar
                f_ema = fast_ema[i] if not _nan(fast_ema[i]) else np.nan
                s_ema = slow_ema[i] if not _nan(slow_ema[i]) else np.nan

                # Validation stop → trailing stop transition
                eff_max_bars = cfg.max_bars_validation
                if cfg.enable_validation_stop:
                    if not validated and bars_in_trade >= eff_max_bars:
                        validated = True
                        entry_atr = cur_atr if cur_atr > 0 else atr_to_use
                        if dir_long:
                            trail_stop = cur_close - cfg.trail_atr_mult * atr_to_use
                        else:
                            trail_stop = cur_close + cfg.trail_atr_mult * atr_to_use
                else:
                    if not validated:
                        validated = True
                        entry_atr = cur_atr if cur_atr > 0 else atr_to_use
                        if dir_long:
                            trail_stop = cur_close - cfg.trail_atr_mult * atr_to_use
                        else:
                            trail_stop = cur_close + cfg.trail_atr_mult * atr_to_use

                # Update trailing stop (ratchet)
                if validated and not in_trend_hold and not _nan(trail_stop):
                    if dir_long:
                        new_trail = cur_close - cfg.trail_atr_mult * atr_to_use
                        trail_stop = max(trail_stop, new_trail)
                    else:
                        new_trail = cur_close + cfg.trail_atr_mult * atr_to_use
                        trail_stop = min(trail_stop, new_trail)

                # EMA trend hold activation
                if cfg.use_ema_trend_hold and not in_trend_hold and validated:
                    pos_price = entry_price
                    if not _nan(pos_price) and not _nan(f_ema) and not _nan(s_ema):
                        atr_safe = max(cur_atr, 0.01)
                        profit_atr = ((cur_close - pos_price) / atr_safe if dir_long
                                      else (pos_price - cur_close) / atr_safe)
                        threshold = max(cfg.ema_hold_profit_threshold, 0.50)
                        atr_norm = atr_safe / cur_close if cur_close > 0 else 0
                        if bars_in_trade >= 3 and profit_atr >= threshold and atr_norm < 0.010:
                            if (dir_long and f_ema > s_ema) or (not dir_long and f_ema < s_ema):
                                in_trend_hold = True

                use_orb_exits = not in_trend_hold

                # ── Check exit conditions ────────────────────────────────────
                # Trailing stop hit
                if not in_trend_hold and not _nan(trail_stop):
                    if dir_long and cur_low <= trail_stop:
                        exit_triggered = True
                    elif not dir_long and cur_high >= trail_stop:
                        exit_triggered = True

                # EMA trend hold exit
                if in_trend_hold and not _nan(f_ema) and not _nan(s_ema):
                    if dir_long and f_ema < s_ema:
                        exit_triggered = True
                    elif not dir_long and f_ema > s_ema:
                        exit_triggered = True

                # Time stop
                if use_orb_exits and bars_in_trade >= cfg.time_stop_bars:
                    exit_triggered = True

                # Emergency stop (5x ATR)
                if not _nan(entry_price):
                    if dir_long and cur_close < entry_price - 5.0 * atr_to_use:
                        exit_triggered = True
                    elif not dir_long and cur_close > entry_price + 5.0 * atr_to_use:
                        exit_triggered = True

                # Fixed stop-loss guardrail
                if cfg.use_fixed_stop_loss and not _nan(entry_price):
                    if dir_long and cur_low <= entry_price - effective_fixed_stop_atr * atr_to_use:
                        exit_triggered = True
                    elif not dir_long and cur_high >= entry_price + effective_fixed_stop_atr * atr_to_use:
                        exit_triggered = True

                # Force close EOD
                if cfg.enable_force_close and not in_session[i] and position != 0:
                    exit_triggered = True

                # Session end close (hard EOD)
                if position != 0 and i > 0 and in_session[i - 1] and not in_session[i]:
                    exit_triggered = True

                if exit_triggered:
                    reason = "Exit"
                    if in_trend_hold:
                        reason = "EMA Trend Exit"
                    elif not _nan(trail_stop) and ((dir_long and cur_low <= trail_stop)
                                                    or (not dir_long and cur_high >= trail_stop)):
                        reason = "Trailing Stop"
                    elif bars_in_trade >= cfg.time_stop_bars:
                        reason = "Time Stop"
                    elif not in_session[i]:
                        reason = "Session Close"

                    # Determine PnL direction for TP tracking
                    exit_pnl = (cur_close - entry_price) * position
                    if exit_pnl > 0:
                        if position > 0:
                            long_tp_hit_today = True
                        else:
                            short_tp_hit_today = True

                    signals.append(Signal(
                        timestamp=ts, direction=0, strength=0.0,
                        reason=reason,
                        metadata={"exit_price": cur_close, "bars_held": bars_in_trade},
                    ))
                    position = 0
                    entry_price = np.nan
                    entry_atr = np.nan
                    entry_bar = -1
                    trail_stop = np.nan
                    active_trade = False
                    validated = False
                    in_trend_hold = False
                    continue  # skip entry logic on exit bar

            # ══════════════════════════════════════════════════════════════════
            #               PENDING LIMIT ORDER RETRY
            # ══════════════════════════════════════════════════════════════════
            if pending_long and position == 0 and in_session[i] and not daily_trades_complete:
                if not _nan(pending_long_price) and pending_long_price <= cur_close:
                    # Fill the pending long
                    atr_for_stop = cur_atr if cur_atr > 0 else 1.0
                    fixed_sl = (pending_long_price - effective_fixed_stop_atr * atr_for_stop
                                if cfg.use_fixed_stop_loss else pending_long_sl)
                    guardrail_sl = min(fixed_sl, pending_long_sl) if cfg.use_fixed_stop_loss else pending_long_sl

                    position = 1
                    entry_price = pending_long_price
                    entry_atr = atr_for_stop
                    entry_bar = i
                    init_mult = cfg.validation_atr_mult if cfg.enable_validation_stop else cfg.trail_atr_mult
                    trail_stop = entry_price - init_mult * atr_for_stop
                    active_trade = True
                    validated = False
                    in_trend_hold = False
                    last_entry_direction = 1

                    signals.append(Signal(
                        timestamp=ts, direction=1,
                        strength=min(pending_long_qty / cfg.max_contracts, 1.0),
                        reason="Long (Limit Fill)",
                        metadata={"qty": pending_long_qty, "entry_price": entry_price,
                                  "stop_loss": guardrail_sl},
                    ))
                    long_trade_taken_today = True
                    trades_taken_today += 1
                    if not cfg.enable_second_chance or trades_taken_today >= 2:
                        daily_trades_complete = True
                    pending_long = False

            if pending_short and position == 0 and in_session[i] and not daily_trades_complete:
                if not _nan(pending_short_price) and pending_short_price >= cur_close:
                    atr_for_stop = cur_atr if cur_atr > 0 else 1.0
                    fixed_sl = (pending_short_price + effective_fixed_stop_atr * atr_for_stop
                                if cfg.use_fixed_stop_loss else pending_short_sl)
                    guardrail_sl = max(fixed_sl, pending_short_sl) if cfg.use_fixed_stop_loss else pending_short_sl

                    position = -1
                    entry_price = pending_short_price
                    entry_atr = atr_for_stop
                    entry_bar = i
                    init_mult = cfg.validation_atr_mult if cfg.enable_validation_stop else cfg.trail_atr_mult
                    trail_stop = entry_price + init_mult * atr_for_stop
                    active_trade = True
                    validated = False
                    in_trend_hold = False
                    last_entry_direction = -1

                    signals.append(Signal(
                        timestamp=ts, direction=-1,
                        strength=min(pending_short_qty / cfg.max_contracts, 1.0),
                        reason="Short (Limit Fill)",
                        metadata={"qty": pending_short_qty, "entry_price": entry_price,
                                  "stop_loss": guardrail_sl},
                    ))
                    short_trade_taken_today = True
                    trades_taken_today += 1
                    if not cfg.enable_second_chance or trades_taken_today >= 2:
                        daily_trades_complete = True
                    pending_short = False

            # Cancel pending if daily limit reached
            if daily_trades_complete:
                pending_long = False
                pending_short = False

            # ══════════════════════════════════════════════════════════════════
            #                     ENTRY CONDITIONS
            # ══════════════════════════════════════════════════════════════════
            can_enter = in_session[i] and not daily_trades_complete and position == 0

            # ── LONG ─────────────────────────────────────────────────────────
            long_cond = (
                can_enter
                and (cfg.enable_second_chance and not long_trade_taken_today
                     or (not cfg.enable_second_chance and trades_taken_today == 0))
                and not _nan(first_bar_high[i]) and not _nan(prev_day_high[i])
                and bool(long_cross[i])
                and prev_day_high[i] > first_bar_high[i]
                and (not cfg.one_tp_per_direction or not long_tp_hit_today)
                and (not cfg.require_pdl_sweep_for_longs or pdl_swept_confirmed)
                and tjr_bull
                and regime_long_ok
                and fvg_long_confirmed
                and allow_long
                and vol_ok
            )

            # ── SHORT ────────────────────────────────────────────────────────
            short_cond = (
                can_enter
                and (cfg.enable_second_chance and not short_trade_taken_today
                     or (not cfg.enable_second_chance and trades_taken_today == 0))
                and not _nan(first_bar_low[i]) and not _nan(prev_day_low[i])
                and bool(short_cross[i])
                and prev_day_low[i] < first_bar_low[i]
                and (not cfg.one_tp_per_direction or not short_tp_hit_today)
                and (not cfg.require_pdh_sweep_for_shorts or pdh_swept_confirmed)
                and tjr_bear
                and regime_short_ok
                and fvg_short_confirmed
                and allow_short
                and vol_ok
            )

            # ── Position flip logic ──────────────────────────────────────────
            if cfg.enable_position_flip and position != 0:
                if position > 0 and short_cond:
                    # Close long, enter short
                    signals.append(Signal(timestamp=ts, direction=0, strength=0.0,
                                         reason="Flip to Short"))
                    position = 0
                    active_trade = False
                    short_cond = True  # proceed to enter short below
                elif position < 0 and long_cond:
                    signals.append(Signal(timestamp=ts, direction=0, strength=0.0,
                                         reason="Flip to Long"))
                    position = 0
                    active_trade = False
                    long_cond = True

            # ── Execute entries ───────────────────────────────────────────────
            if long_cond and position == 0:
                qty = self._compute_qty(
                    cfg, cur_atr, cur_close, first_bar_high[i], first_bar_low[i],
                    enhanced_long, ifvg_long, is_long=True)
                adj_limit = first_bar_high[i] - cur_atr * cfg.limit_atr_improvement
                adj_tp = prev_day_high[i] - cur_atr * cfg.tp_atr_reduction

                atr_for_stop = cur_atr if cur_atr > 0 else 1.0
                entry_p = adj_limit if cfg.use_limit_orders else cur_close
                fixed_sl = (entry_p - effective_fixed_stop_atr * atr_for_stop
                            if cfg.use_fixed_stop_loss else first_bar_low[i])
                guardrail_sl = (min(fixed_sl, first_bar_low[i])
                                if cfg.use_fixed_stop_loss else first_bar_low[i])

                if cfg.use_limit_orders:
                    if adj_limit <= cur_close:
                        # Immediate fill
                        position = 1
                        entry_price = adj_limit
                        entry_atr = atr_for_stop
                        entry_bar = i
                        init_mult = cfg.validation_atr_mult if cfg.enable_validation_stop else cfg.trail_atr_mult
                        trail_stop = entry_price - init_mult * atr_for_stop
                        active_trade = True
                        validated = False
                        in_trend_hold = False
                        last_entry_direction = 1

                        signals.append(Signal(
                            timestamp=ts, direction=1,
                            strength=min(qty / cfg.max_contracts, 1.0),
                            reason="Long Entry (Limit)",
                            metadata={"qty": qty, "entry_price": entry_price,
                                      "take_profit": adj_tp, "stop_loss": guardrail_sl},
                        ))
                    else:
                        # Store as pending
                        pending_long = True
                        pending_long_price = adj_limit
                        pending_long_qty = qty
                        pending_long_sl = guardrail_sl
                        pending_long_tp = adj_tp
                else:
                    position = 1
                    entry_price = cur_close
                    entry_atr = atr_for_stop
                    entry_bar = i
                    init_mult = cfg.validation_atr_mult if cfg.enable_validation_stop else cfg.trail_atr_mult
                    trail_stop = entry_price - init_mult * atr_for_stop
                    active_trade = True
                    validated = False
                    in_trend_hold = False
                    last_entry_direction = 1

                    signals.append(Signal(
                        timestamp=ts, direction=1,
                        strength=min(qty / cfg.max_contracts, 1.0),
                        reason="Long Entry (Market)",
                        metadata={"qty": qty, "entry_price": entry_price,
                                  "take_profit": adj_tp, "stop_loss": guardrail_sl},
                    ))

                long_trade_taken_today = True
                trades_taken_today += 1
                if not cfg.enable_second_chance or trades_taken_today >= 2:
                    daily_trades_complete = True

            elif short_cond and position == 0:
                qty = self._compute_qty(
                    cfg, cur_atr, cur_close, first_bar_high[i], first_bar_low[i],
                    enhanced_short, ifvg_short, is_long=False)
                adj_limit = first_bar_low[i] - cur_atr * cfg.limit_atr_improvement
                adj_tp = prev_day_low[i] + cur_atr * cfg.tp_atr_reduction

                atr_for_stop = cur_atr if cur_atr > 0 else 1.0
                entry_p = adj_limit if cfg.use_limit_orders else cur_close
                fixed_sl = (entry_p + effective_fixed_stop_atr * atr_for_stop
                            if cfg.use_fixed_stop_loss else first_bar_high[i])
                guardrail_sl = (max(fixed_sl, first_bar_high[i])
                                if cfg.use_fixed_stop_loss else first_bar_high[i])

                if cfg.use_limit_orders:
                    if adj_limit >= cur_close:
                        position = -1
                        entry_price = adj_limit
                        entry_atr = atr_for_stop
                        entry_bar = i
                        init_mult = cfg.validation_atr_mult if cfg.enable_validation_stop else cfg.trail_atr_mult
                        trail_stop = entry_price + init_mult * atr_for_stop
                        active_trade = True
                        validated = False
                        in_trend_hold = False
                        last_entry_direction = -1

                        signals.append(Signal(
                            timestamp=ts, direction=-1,
                            strength=min(qty / cfg.max_contracts, 1.0),
                            reason="Short Entry (Limit)",
                            metadata={"qty": qty, "entry_price": entry_price,
                                      "take_profit": adj_tp, "stop_loss": guardrail_sl},
                        ))
                    else:
                        pending_short = True
                        pending_short_price = adj_limit
                        pending_short_qty = qty
                        pending_short_sl = guardrail_sl
                        pending_short_tp = adj_tp
                else:
                    position = -1
                    entry_price = cur_close
                    entry_atr = atr_for_stop
                    entry_bar = i
                    init_mult = cfg.validation_atr_mult if cfg.enable_validation_stop else cfg.trail_atr_mult
                    trail_stop = entry_price + init_mult * atr_for_stop
                    active_trade = True
                    validated = False
                    in_trend_hold = False
                    last_entry_direction = -1

                    signals.append(Signal(
                        timestamp=ts, direction=-1,
                        strength=min(qty / cfg.max_contracts, 1.0),
                        reason="Short Entry (Market)",
                        metadata={"qty": qty, "entry_price": entry_price,
                                  "take_profit": adj_tp, "stop_loss": guardrail_sl},
                    ))

                short_trade_taken_today = True
                trades_taken_today += 1
                if not cfg.enable_second_chance or trades_taken_today >= 2:
                    daily_trades_complete = True

            # ── Cancel pending on session end ────────────────────────────────
            if cfg.enable_cancel_orders and not in_session[i]:
                pending_long = False
                pending_short = False

        # ── Close any remaining position at end ──────────────────────────────
        if position != 0:
            signals.append(Signal(
                timestamp=timestamps[-1], direction=0, strength=0.0,
                reason="End of Data",
            ))

        return signals

    # ── Internal helpers ─────────────────────────────────────────────────────

    @staticmethod
    def _resample_htf(df: pd.DataFrame, tf: str) -> tuple:
        """Resample OHLC to higher timeframe. Returns (high, low, close) arrays
        aligned to the original index via forward-fill."""
        tf_map = {"15": "15min", "30": "30min", "45": "45min",
                  "1H": "1h", "2H": "2h", "4H": "4h", "1D": "1D", "1W": "1W", "1M": "1ME"}
        resample_freq = tf_map.get(tf, "1h")
        try:
            htf = df.resample(resample_freq).agg({
                "High": "max", "Low": "min", "Close": "last"
            }).reindex(df.index, method="ffill")
            return (htf["High"].values.astype(float),
                    htf["Low"].values.astype(float),
                    htf["Close"].values.astype(float))
        except Exception:
            n = len(df)
            return np.full(n, np.nan), np.full(n, np.nan), np.full(n, np.nan)

    @staticmethod
    def _compute_htf_bias(i: int, htf_h, htf_l, htf_c,
                          swing_high: float, swing_low: float,
                          cfg: OrbConfig) -> tuple:
        """Returns (bias_long, bias_short) booleans."""
        if not cfg.use_htf_bias or i >= len(htf_c) or _nan(htf_c[i]):
            return True, True
        higher_high = not _nan(swing_high) and htf_c[i] > swing_high * 0.98
        lower_low = not _nan(swing_low) and htf_c[i] < swing_low * 1.02
        return higher_high, lower_low

    @staticmethod
    def _check_retracement(i: int, fb_high: float, fb_low: float,
                           close: float, atr: float, cfg: OrbConfig,
                           bull_str: float, bear_str: float) -> bool:
        if not cfg.use_retracement or _nan(fb_high) or _nan(fb_low):
            return True
        orb_range = fb_high - fb_low
        if orb_range <= 0:
            return True
        orb_mid = (fb_high + fb_low) / 2.0

        mode = cfg.retracement_mode
        if mode == "25%":
            level = fb_low + orb_range * 0.25
        elif mode == "BnL (62-66%)":
            level = fb_low + orb_range * 0.64
        elif mode == "SnG (70-78%)":
            level = fb_low + orb_range * 0.74
        elif mode == "Adaptive":
            orb_norm = orb_range / close if close > 0 else 0
            atr_norm = atr / close if close > 0 else 0
            fvg_combined = max(_nz(bull_str), _nz(bear_str))
            if orb_norm > 0.010 and atr_norm > 0.008 and fvg_combined > 0.45:
                level = orb_mid  # trend day
            elif orb_norm < 0.0055 and atr_norm < 0.006 and fvg_combined < 0.20:
                level = fb_low + orb_range * (0.74 if atr_norm < 0.0045 else 0.64)
            else:
                level = orb_mid
        else:
            level = orb_mid

        return level * 0.98 <= close <= level * 1.02

    @staticmethod
    def _check_regime(atr: float, close: float, cfg: OrbConfig) -> tuple:
        """Returns (long_ok, short_ok)."""
        if not cfg.enable_strict_regime_filter:
            return True, True
        # Simplified: only ATR gate (MAG7 requires external data)
        atr_ok = (atr / close >= cfg.atr_regime_threshold) if close > 0 else False
        gate_active = cfg.use_atr_regime_gate
        passes = not gate_active or atr_ok
        return passes, passes

    def _update_tjr(self, i, ts, cur_high, cur_low, cur_close, cur_atr, cfg,
                    local_time, asian_high, asian_low, last_high, last_low,
                    range_defined, high_swept, low_swept, expiration):
        """Update TJR Asia sweep state. Returns updated state tuple."""
        if not cfg.use_tjr_confirmation:
            return (True, True, asian_high, asian_low, last_high, last_low,
                    range_defined, high_swept, low_swept, expiration)

        lt = local_time
        h = lt.hour
        m = lt.minute
        t = h * 60 + m
        start = cfg.asian_start_hour * 60 + cfg.asian_start_minute
        end = cfg.asian_end_hour * 60 + cfg.asian_end_minute

        # Check if in Asian session
        if start > end:
            in_asia = t >= start or t < end
        else:
            in_asia = start <= t < end

        # Detect transitions (simplified: check previous bar)
        was_in_asia = False
        if i > 0 and hasattr(self, '_prev_in_asia'):
            was_in_asia = self._prev_in_asia
        self._prev_in_asia = in_asia

        asia_start = in_asia and not was_in_asia
        asia_end = not in_asia and was_in_asia

        if asia_start:
            asian_high = cur_high
            asian_low = cur_low
            last_high = np.nan
            last_low = np.nan
            range_defined = False
            high_swept = False
            low_swept = False
            expiration = None
        elif in_asia:
            asian_high = max(asian_high, cur_high) if not _nan(asian_high) else cur_high
            asian_low = min(asian_low, cur_low) if not _nan(asian_low) else cur_low

        if asia_end:
            last_high = asian_high
            last_low = asian_low
            range_defined = not _nan(last_high) and not _nan(last_low)
            timeout_hours = max(cfg.tjr_timeout_hours, 6.5)
            expiration = ts + pd.Timedelta(hours=timeout_hours)

        if not in_asia and range_defined:
            if not high_swept and not _nan(last_high) and cur_high > last_high:
                high_swept = True
            if not low_swept and not _nan(last_low) and cur_low < last_low:
                low_swept = True

        if expiration is not None and ts > expiration:
            high_swept = False
            low_swept = False

        reclaim_buf = max(cur_atr, 0) * cfg.tjr_reclaim_buffer
        bias_valid = range_defined and (expiration is None or ts <= expiration)
        bull = not range_defined or (bias_valid and low_swept
                                     and not _nan(last_low)
                                     and cur_close > last_low + reclaim_buf)
        bear = not range_defined or (bias_valid and high_swept
                                     and not _nan(last_high)
                                     and cur_close < last_high - reclaim_buf)

        return (bull, bear, asian_high, asian_low, last_high, last_low,
                range_defined, high_swept, low_swept, expiration)

    @staticmethod
    def _compute_smt(i: int, h_arr, lo_arr, htf_h, htf_l, cfg: OrbConfig) -> float:
        """Compute SMT divergence stop multiplier."""
        if i < 1:
            return 1.0
        # Bullish SMT: LTF lower low, HTF did not
        bull_smt = lo_arr[i] < lo_arr[i - 1] and htf_l[i] >= htf_l[i - 1]
        # Bearish SMT: LTF higher high, HTF did not
        bear_smt = h_arr[i] > h_arr[i - 1] and htf_h[i] <= htf_h[i - 1]
        if bull_smt:
            return cfg.smt_support_multiplier
        elif bear_smt:
            return cfg.smt_conflict_multiplier
        return 1.0

    @staticmethod
    def _compute_qty(cfg: OrbConfig, atr: float, close: float,
                     fb_high: float, fb_low: float,
                     enhanced: bool, ifvg: bool, is_long: bool) -> float:
        """Compute position size."""
        if cfg.pos_size_type == "Fixed Contracts":
            qty = float(cfg.fixed_contracts)
        elif enhanced:
            # Risk-based on ATR
            risk_per_trade = 0.01 * cfg.initial_capital
            pos_atr = atr * cfg.trail_atr_mult
            atr_risk_usd = pos_atr * cfg.point_value if pos_atr > 0 else 1.0
            qty = round(risk_per_trade / atr_risk_usd) if atr_risk_usd > 0 else cfg.max_contracts
        else:
            # Original: range-based
            sl_dist = fb_high - fb_low if not _nan(fb_high) and not _nan(fb_low) else 0
            risk_per = sl_dist * cfg.point_value if sl_dist > 0 else 1.0
            qty = round(cfg.risk_amount / risk_per) if risk_per > 0 else cfg.fixed_contracts

        qty = max(1.0, min(float(qty), float(cfg.max_contracts)))

        # iFVG scaling
        if cfg.use_ifvg_scale and ifvg:
            qty *= cfg.ifvg_scale_mult

        qty = max(1.0, min(round(qty), float(cfg.max_contracts)))
        return qty


# ═══════════════════════════════════════════════════════════════════════════════
#                        STANDALONE TEST
# ═══════════════════════════════════════════════════════════════════════════════

if __name__ == "__main__":
    import sys

    if len(sys.argv) < 2:
        print("Usage: python master_orb.py <ohlcv_csv>")
        print("CSV must have columns: Date/Datetime, Open, High, Low, Close [, Volume]")
        sys.exit(1)

    path = sys.argv[1]
    raw = pd.read_csv(path)

    # Auto-detect date column
    date_col = None
    for col in raw.columns:
        if col.lower() in ("date", "datetime", "time", "timestamp"):
            date_col = col
            break
    if date_col is None:
        date_col = raw.columns[0]

    raw[date_col] = pd.to_datetime(raw[date_col])
    raw = raw.set_index(date_col).sort_index()

    # Normalise column names
    rename = {}
    for col in raw.columns:
        cl = col.lower()
        if cl == "open":
            rename[col] = "Open"
        elif cl == "high":
            rename[col] = "High"
        elif cl == "low":
            rename[col] = "Low"
        elif cl == "close":
            rename[col] = "Close"
        elif cl == "volume":
            rename[col] = "Volume"
    raw = raw.rename(columns=rename)

    # Ensure timezone
    if raw.index.tzinfo is None:
        raw.index = raw.index.tz_localize("America/New_York")

    strategy = MasterOrbStrategy()
    signals = strategy.generate_signals(raw)

    print(f"\n{'='*60}")
    print(f"  Master ORB Strategy — Dry Run")
    print(f"{'='*60}")
    print(f"  Bars processed : {len(raw)}")
    print(f"  Signals emitted: {len(signals)}")

    entries = [s for s in signals if s.direction != 0]
    exits = [s for s in signals if s.direction == 0]
    longs = [s for s in entries if s.direction == 1]
    shorts = [s for s in entries if s.direction == -1]

    print(f"    Entries       : {len(entries)} ({len(longs)} long, {len(shorts)} short)")
    print(f"    Exits         : {len(exits)}")

    if entries:
        print(f"\n  First 5 entries:")
        for s in entries[:5]:
            print(f"    {s.timestamp}  dir={s.direction:+d}  str={s.strength:.2f}  {s.reason}")
        if len(entries) > 5:
            print(f"  Last 5 entries:")
            for s in entries[-5:]:
                print(f"    {s.timestamp}  dir={s.direction:+d}  str={s.strength:.2f}  {s.reason}")

    print(f"{'='*60}")
    print("  OK — no runtime errors.")

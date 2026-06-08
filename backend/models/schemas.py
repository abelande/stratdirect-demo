"""Pydantic request/response models for all API endpoints."""

from datetime import datetime
from enum import Enum
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field, field_validator


# ---------- Enums ----------

class ModuleName(str, Enum):
    strategy = "strategy"
    backtest = "backtest"
    walkforward = "walkforward"
    execution = "execution"
    notifications = "notifications"
    settings = "settings"
    audit = "audit"
    comparison = "comparison"


class ModuleStatus(str, Enum):
    pending = "pending"
    running = "running"
    success = "success"
    error = "error"


class BacktestMode(str, Enum):
    single = "single"
    portfolio = "portfolio"


# ---------- Strategy ----------

class StrategyParamSchema(BaseModel):
    name: str
    type: str
    default: Any
    description: str
    min_val: Optional[float] = None
    max_val: Optional[float] = None
    choices: Optional[List[str]] = None


class StrategyInfo(BaseModel):
    id: str
    name: str
    version: str
    parameters: List[StrategyParamSchema]
    required_features: List[str]


class StrategyExplanation(BaseModel):
    id: str
    name: str
    summary: str
    technical: str
    entry_long: str
    entry_short: str
    exit_long: str
    exit_short: str
    risk_management: str


class StrategyParamUpdate(BaseModel):
    params: Dict[str, Any]


# ---------- Backtesting ----------

class DataSource(str, Enum):
    csv = "csv"
    live = "live"


class BacktestRequest(BaseModel):
    strategy_id: str
    tickers: List[str]
    start_date: str  # ISO date
    end_date: str
    mode: BacktestMode = BacktestMode.single
    initial_capital: float = 100_000.0
    data_source: DataSource = DataSource.csv
    timeframe: Optional[str] = None  # yfinance interval e.g. "1h", "1d"

    @field_validator("initial_capital")
    @classmethod
    def capital_positive(cls, v: float) -> float:
        if v <= 0:
            raise ValueError("initial_capital must be > 0")
        return v


class TradeRecord(BaseModel):
    entry_time: str
    exit_time: str
    direction: int
    entry_price: float
    exit_price: float
    pnl: float
    pnl_pct: float


class BacktestMetrics(BaseModel):
    total_pnl: float
    sharpe_ratio: float
    max_drawdown: float
    win_rate: float
    profit_factor: float
    total_trades: int
    avg_trade_duration_bars: float


class BacktestResult(BaseModel):
    run_id: str
    strategy_id: str
    tickers: List[str]
    start_date: str
    end_date: str
    metrics: BacktestMetrics
    trades: List[TradeRecord]
    equity_curve: List[Dict[str, Any]]  # [{timestamp, equity}]
    buy_hold_curve: List[Dict[str, Any]]  # [{timestamp, value}]


class PortfolioBacktestRequest(BaseModel):
    strategy_ids: List[str]
    tickers: List[str]
    weights: Optional[Dict[str, float]] = None  # strategy_id -> weight
    start_date: str
    end_date: str
    initial_capital: float = 100_000.0


# ---------- Walk-Forward ----------

class WalkForwardRequest(BaseModel):
    strategy_id: str
    tickers: List[str]
    train_size: int = 252
    test_size: int = 63
    step: Optional[int] = None  # defaults to test_size
    expanding: bool = False
    start_date: Optional[str] = None
    end_date: Optional[str] = None
    data_source: DataSource = DataSource.csv
    timeframe: Optional[str] = None  # yfinance interval for live data

    @field_validator("train_size", "test_size")
    @classmethod
    def sizes_positive(cls, v: int) -> int:
        if v <= 0:
            raise ValueError("train_size and test_size must be > 0")
        return v


class WalkForwardFold(BaseModel):
    fold_number: int
    train_start: str
    train_end: str
    test_start: str
    test_end: str
    sharpe: float
    total_pnl: float
    win_rate: float
    total_trades: int


class WalkForwardResult(BaseModel):
    run_id: str
    strategy_id: str
    folds: List[WalkForwardFold]
    aggregate_sharpe: float
    aggregate_pnl: float
    aggregate_win_rate: float


# ---------- Execution ----------

class BrokerType(str, Enum):
    robinhood = "robinhood"
    projectx = "projectx"


class BrokerConnectRequest(BaseModel):
    username: str = ""
    password: str = ""
    mfa_code: Optional[str] = None
    broker_type: BrokerType = BrokerType.robinhood
    # Explicit paper mode — when True, always use PaperBrokerService
    paper_mode: Optional[bool] = None
    # ProjectX-specific fields
    api_key: Optional[str] = None
    prefer_simulated: bool = True
    account_id: Optional[int] = None  # specific ProjectX account ID to connect to


class ExecutionMode(str, Enum):
    paper = "paper"
    livesim = "livesim"
    live = "live"


class ExecutionStartRequest(BaseModel):
    strategy_id: str
    ticker: str
    interval_seconds: int = 900  # 15-min bars
    paper_mode: bool = True
    execution_mode: ExecutionMode = ExecutionMode.paper
    timeframe: Optional[str] = None  # for livesim: yfinance interval
    broker_type: Optional[BrokerType] = None  # override broker for this run

    @field_validator("interval_seconds")
    @classmethod
    def interval_positive(cls, v: int) -> int:
        if v <= 0:
            raise ValueError("interval_seconds must be > 0")
        return v


class ExecutionStatus(BaseModel):
    is_connected: bool
    is_trading: bool
    paper_mode: bool
    execution_mode: Optional[str] = None
    account_value: Optional[float] = None
    broker_type: Optional[str] = None
    risk_guardian: Optional[Dict[str, Any]] = None


class LiveSignal(BaseModel):
    timestamp: str
    ticker: str
    probability: Optional[float] = None
    signal: int  # 1, -1, 0
    signal_label: str  # LONG, SHORT, FLAT
    confidence: float
    reason: str
    components: Optional[Dict[str, float]] = None


class Position(BaseModel):
    ticker: str
    quantity: float
    avg_price: float
    current_price: Optional[float] = None
    unrealized_pnl: Optional[float] = None


class Order(BaseModel):
    id: str
    ticker: str
    side: str
    quantity: float
    price: Optional[float] = None
    status: str
    timestamp: str
    error: Optional[str] = None


class SignalHistory(BaseModel):
    signals: List[LiveSignal]
    total: int


# ---------- Notifications ----------

class Notification(BaseModel):
    id: str
    type: str  # trade, signal, error, warning, info
    message: str
    module: Optional[str] = None
    timestamp: str
    dismissed: bool = False


class NotificationConfig(BaseModel):
    trade_alerts: bool = True
    signal_alerts: bool = True
    error_alerts: bool = True
    drift_alerts: bool = True
    system_alerts: bool = True
    email_enabled: bool = False
    email_address: str = ""
    quiet_hours_start: str = ""   # e.g. "22:00"
    quiet_hours_end: str = ""     # e.g. "07:00"


# ---------- Settings ----------

class PipelineConfigSchema(BaseModel):
    trend: bool = True
    volatility_basic: bool = True
    volatility_adv: bool = True
    volatility_shape: bool = True
    structure_basic: bool = True
    structure_adv: bool = True
    seasonality: bool = True
    regimes: bool = True
    hmm: bool = True
    clustering: bool = True
    clustering_adv: bool = True
    chaos: bool = True
    fractals: bool = True
    normalize: bool = True
    normalization_method: str = "zscore"


class LabelConfigSchema(BaseModel):
    method: str = "triple_barrier"
    horizon_seconds: int = 86400
    horizon_bars: int = 20
    pt_sl: List[float] = Field(default=[1.0, 1.0])
    min_ret: float = 0.001


class GeneralSettings(BaseModel):
    default_ticker: str = "ES_15min"
    default_interval_seconds: int = 900
    default_initial_capital: float = 100_000.0
    theme: str = "dark"
    timezone: str = "America/New_York"
    auto_connect_broker: bool = False
    default_broker: str = "robinhood"


class AllSettings(BaseModel):
    pipeline: PipelineConfigSchema = PipelineConfigSchema()
    labels: LabelConfigSchema = LabelConfigSchema()
    notification: NotificationConfig = NotificationConfig()
    general: GeneralSettings = GeneralSettings()


# ---------- Checkpoints ----------

class CheckpointInfo(BaseModel):
    module: str
    last_success_at: Optional[str] = None
    last_run_at: Optional[str] = None
    last_status: Optional[str] = None
    last_run_id: Optional[str] = None


class PipelineStatus(BaseModel):
    modules: Dict[str, CheckpointInfo]
    is_pipeline_running: bool = False


# ---------- Pipeline ----------

class PipelineGoRequest(BaseModel):
    strategy_id: str
    tickers: List[str]
    start_date: str
    end_date: str
    data_source: DataSource = DataSource.csv
    timeframe: Optional[str] = None  # yfinance interval for live data
    backtest_config: Optional[BacktestRequest] = None
    walkforward_config: Optional[WalkForwardRequest] = None
    execution_config: Optional[ExecutionStartRequest] = None


# ---------- Audit ----------

class FrozenConfig(BaseModel):
    """Immutable snapshot of all configuration at audit time."""
    config_hash: str
    pipeline: PipelineConfigSchema
    labels: LabelConfigSchema
    strategy_id: str
    strategy_params: Dict[str, Any] = {}
    cv_settings: Dict[str, Any] = {}
    cost_assumptions: Dict[str, float] = Field(
        default={"slippage_bps": 5.0, "commission_per_trade": 1.0}
    )
    frozen_at: str  # ISO timestamp


class AuditRequest(BaseModel):
    strategy_id: str
    tickers: List[str]
    start_date: str
    end_date: str
    config_snapshot: Optional[Dict[str, Any]] = None


class AuditGateResult(BaseModel):
    gate_number: int
    gate_name: str
    verdict: str  # "pass", "fail", "skip"
    evidence: Dict[str, Any] = {}
    duration_seconds: float = 0.0
    timestamp: str


class AuditResult(BaseModel):
    run_id: str
    strategy_id: str
    frozen_config: FrozenConfig
    gate_results: List[AuditGateResult]
    overall_verdict: str  # "promote", "revise", "kill"
    started_at: str
    completed_at: Optional[str] = None


# ---------- Comparison ----------

class HypotheticalComparisonRequest(BaseModel):
    backtest_run_id: str
    comparison_tickers: List[str]
    start_date: str
    end_date: str
    initial_capital: float = 100_000.0


class LivePortfolioComparisonRequest(BaseModel):
    backtest_run_id: str
    use_broker: bool = True  # if True, pull from connected broker


class ComparisonResult(BaseModel):
    backtest_run_id: str
    comparison_mode: str  # "hypothetical" or "live_portfolio"
    backtest_metrics: Dict[str, Any]
    comparison_metrics: Dict[str, Any]
    delta: Dict[str, Any]  # difference between the two
    equity_curves: Dict[str, List[Dict[str, Any]]]  # keyed by source
    generated_at: str


# ---------- Portfolio Comparison ----------

class PortfolioHolding(BaseModel):
    ticker: str
    date_bought: str  # ISO date
    date_held_to: str  # ISO date
    time_bought: Optional[str] = None  # HH:MM
    time_held_to: Optional[str] = None  # HH:MM
    use_time: bool = False
    shares: Optional[float] = None
    market_value: Optional[float] = None


class PortfolioComparisonRequest(BaseModel):
    holdings: List[PortfolioHolding]
    include_simulations: bool = False

    @field_validator("holdings")
    @classmethod
    def at_least_one_holding(cls, v: List[PortfolioHolding]) -> List[PortfolioHolding]:
        if not v:
            raise ValueError("At least one holding is required")
        return v


class VsSavedComparisonRequest(BaseModel):
    run_id: str
    run_type: str = "backtest"  # "backtest" or "walkforward"
    holdings: List[PortfolioHolding]
    include_simulations: bool = False

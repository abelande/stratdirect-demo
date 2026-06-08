// TypeScript interfaces matching backend Pydantic schemas

export type ModuleName = 'strategy' | 'backtest' | 'walkforward' | 'execution' | 'comparison' | 'notifications' | 'settings';
export type ModuleStatus = 'pending' | 'running' | 'success' | 'error';

// Strategy
export interface StrategyParam {
  name: string;
  type: string;
  default: unknown;
  description: string;
  min_val?: number;
  max_val?: number;
  choices?: string[];
}

export interface StrategyInfo {
  id: string;
  name: string;
  version: string;
  parameters: StrategyParam[];
  required_features: string[];
}

export interface StrategyExplanation {
  id: string;
  name: string;
  summary: string;
  technical: string;
  entry_long: string;
  entry_short: string;
  exit_long: string;
  exit_short: string;
  risk_management: string;
}

// Backtest
export interface BacktestMetrics {
  total_pnl: number;
  sharpe_ratio: number;
  max_drawdown: number;
  win_rate: number;
  profit_factor: number;
  total_trades: number;
  avg_trade_duration_bars: number;
}

export interface TradeRecord {
  entry_time: string;
  exit_time: string;
  direction: number;
  entry_price: number;
  exit_price: number;
  pnl: number;
  pnl_pct: number;
}

export interface BacktestResult {
  run_id: string;
  strategy_id: string;
  tickers: string[];
  start_date: string;
  end_date: string;
  metrics: BacktestMetrics;
  trades: TradeRecord[];
  equity_curve: { timestamp: string; equity: number }[];
  buy_hold_curve: { timestamp: string; value: number }[];
}

// Walk-Forward
export interface WalkForwardFold {
  fold_number: number;
  train_start: string;
  train_end: string;
  test_start: string;
  test_end: string;
  train_bars: number;
  test_bars: number;
  sharpe: number;
  total_pnl: number;
  win_rate: number;
  total_trades: number;
  max_drawdown: number;
}

export interface WalkForwardResult {
  run_id: string;
  strategy_id: string;
  tickers: string[];
  train_size: number;
  test_size: number;
  step: number;
  expanding: boolean;
  folds: WalkForwardFold[];
  aggregate_sharpe: number;
  aggregate_pnl: number;
  aggregate_win_rate: number;
  aggregate_trades: number;
  aggregate_max_drawdown: number;
  oos_equity_curve: { timestamp: string; equity: number }[];
}

// Execution
export interface LiveSignal {
  timestamp: string;
  ticker: string;
  probability?: number;
  signal: number;
  signal_label: string;
  confidence: number;
  reason: string;
  components?: Record<string, number>;
}

export interface Position {
  ticker: string;
  quantity: number;
  avg_price: number;
  current_price?: number;
  unrealized_pnl?: number;
}

export interface Order {
  id: string;
  ticker: string;
  side: string;
  quantity: number;
  price?: number;
  status: string;
  timestamp: string;
  error?: string;
}

export type BrokerType = 'robinhood' | 'projectx';

export interface RiskGuardianStatus {
  locked_out: boolean;
  lockout_reason: string;
  daily_pnl: number;
  daily_trade_count: number;
  max_trades_per_day: number;
  open_positions: number;
  max_open_positions: number;
  consecutive_losses: number;
  balance_high_water: number;
}

export interface ExecutionStatus {
  is_connected: boolean;
  is_trading: boolean;
  paper_mode: boolean;
  account_value?: number | null;
  broker_type?: BrokerType;
  risk_guardian?: RiskGuardianStatus | null;
}

// Checkpoints
export interface CheckpointInfo {
  module: string;
  last_success_at: string | null;
  last_run_at: string | null;
  last_status: string | null;
  last_run_id: string | null;
}

export interface PipelineStatus {
  modules: Record<string, CheckpointInfo>;
  is_pipeline_running: boolean;
}

// Notifications
export interface Notification {
  id: string;
  type: string;
  message: string;
  module?: string;
  timestamp: string;
  dismissed: boolean;
}

// WebSocket messages
export type WSMessage =
  | { type: 'module_status'; data: { module: ModuleName; status: ModuleStatus; run_id: string; error?: string } }
  | { type: 'signal_update'; data: LiveSignal }
  | { type: 'trade_executed'; data: Order }
  | { type: 'position_update'; data: Position[] }
  | { type: 'execution_status'; data: ExecutionStatus }
  | { type: 'execution_error'; data: { message: string; timestamp: string } }
  | { type: 'notification'; data: Notification }
  | { type: 'pipeline_started'; data: { strategy_id: string } }
  | { type: 'pipeline_success'; data: { strategy_id: string; tickers: string[]; modules_completed: string[]; duration_seconds: number } }
  | { type: 'pipeline_completed'; data: { results: string } }
  | { type: 'pipeline_error'; data: { error: string; duration_seconds?: number } }
  | { type: 'error'; data: { module: ModuleName; message: string } };

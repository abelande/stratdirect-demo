import api from './client';

export interface PortfolioHolding {
  ticker: string;
  date_bought: string;
  date_held_to: string;
  time_bought?: string;
  time_held_to?: string;
  use_time: boolean;
  shares?: number;
  market_value?: number;
}

export interface PortfolioComparisonRequest {
  holdings: PortfolioHolding[];
  include_simulations: boolean;
}

export interface VsSavedComparisonRequest {
  run_id: string;
  run_type: string;
  holdings: PortfolioHolding[];
  include_simulations: boolean;
}

export interface TickerResult {
  equity_curve: { timestamp: string; equity: number; pnl: number }[];
  entry_price: number;
  exit_price: number;
  shares: number;
  metrics: {
    total_return: number;
    annualized_return: number;
    max_drawdown: number;
    sharpe_ratio: number;
    total_pnl: number;
  };
  error?: string;
}

export interface MonteCarloResult {
  bands: Record<string, number[]>;
  sample_paths: number[][];
  n_simulations: number;
  n_days: number;
  mu: number;
  sigma: number;
}

export interface EVDistributionResult {
  histogram: { bin_start: number; bin_end: number; count: number }[];
  ev: number;
  ci_90: [number, number];
  ci_95: [number, number];
  median: number;
}

export interface PortfolioComparisonResult {
  per_ticker: Record<string, TickerResult>;
  combined: {
    equity_curve: { timestamp: string; pnl: number; equity: number }[];
    metrics: {
      total_return: number;
      max_drawdown: number;
      sharpe_ratio: number;
      total_pnl: number;
    };
  };
  monte_carlo?: MonteCarloResult;
  ev_distribution?: EVDistributionResult;
  generated_at: string;
}

export interface VsSavedResult {
  saved_run: {
    run_id: string;
    run_type: string;
    equity_curve: { timestamp: string; equity: number }[];
    metrics: Record<string, unknown>;
  };
  portfolio: PortfolioComparisonResult;
  delta: {
    return_delta: number;
    alpha: number;
    saved_total_return: number;
    portfolio_total_return: number;
  };
  generated_at: string;
}

export async function comparePortfolio(req: PortfolioComparisonRequest): Promise<PortfolioComparisonResult> {
  const { data } = await api.post('/comparison/portfolio', req);
  return data;
}

export async function compareVsSaved(req: VsSavedComparisonRequest): Promise<VsSavedResult> {
  const { data } = await api.post('/comparison/vs-saved', req);
  return data;
}

export async function getComparisonHistory(): Promise<{ run_id: string; status: string; started_at: string }[]> {
  const { data } = await api.get('/comparison/history');
  return data;
}

export async function getSavedRuns(): Promise<{ backtest: { run_id: string; status: string }[]; walkforward: { run_id: string; status: string }[] }> {
  const [bt, wf] = await Promise.all([
    api.get('/backtest/history'),
    api.get('/walkforward/history'),
  ]);
  return {
    backtest: bt.data.filter((r: { status: string }) => r.status === 'success'),
    walkforward: wf.data.filter((r: { status: string }) => r.status === 'success'),
  };
}

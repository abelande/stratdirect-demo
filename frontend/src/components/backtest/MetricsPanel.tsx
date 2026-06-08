import type { BacktestMetrics } from '../../types';

interface Props {
  metrics: BacktestMetrics;
}

function MetricCard({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <div className="bg-gray-800 rounded-lg p-4">
      <div className="text-xs text-gray-400 uppercase tracking-wider mb-1">{label}</div>
      <div className={`text-xl font-bold ${color || 'text-white'}`}>{value}</div>
    </div>
  );
}

export function MetricsPanel({ metrics }: Props) {
  const pnlColor = metrics.total_pnl >= 0 ? 'text-green-400' : 'text-red-400';
  const wrColor = metrics.win_rate >= 0.5 ? 'text-green-400' : 'text-yellow-400';
  const sharpeColor = metrics.sharpe_ratio >= 1.0 ? 'text-green-400' : metrics.sharpe_ratio >= 0 ? 'text-yellow-400' : 'text-red-400';

  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
      <MetricCard
        label="Total PnL"
        value={`$${metrics.total_pnl.toLocaleString(undefined, { minimumFractionDigits: 2 })}`}
        color={pnlColor}
      />
      <MetricCard
        label="Sharpe Ratio"
        value={metrics.sharpe_ratio.toFixed(3)}
        color={sharpeColor}
      />
      <MetricCard
        label="Max Drawdown"
        value={`${(metrics.max_drawdown * 100).toFixed(2)}%`}
        color="text-red-400"
      />
      <MetricCard
        label="Win Rate"
        value={`${(metrics.win_rate * 100).toFixed(1)}%`}
        color={wrColor}
      />
      <MetricCard
        label="Profit Factor"
        value={metrics.profit_factor >= 999 ? 'Inf' : metrics.profit_factor.toFixed(2)}
      />
      <MetricCard
        label="Total Trades"
        value={metrics.total_trades.toString()}
      />
      <MetricCard
        label="Avg Duration"
        value={`${metrics.avg_trade_duration_bars.toFixed(0)} bars`}
      />
    </div>
  );
}

import type { WalkForwardResult } from '../../types';

interface Props {
  result: WalkForwardResult;
}

function Stat({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <div className="bg-gray-800 rounded-lg p-4">
      <div className="text-xs text-gray-400 uppercase tracking-wider mb-1">{label}</div>
      <div className={`text-xl font-bold ${color || 'text-white'}`}>{value}</div>
    </div>
  );
}

export function WFSummary({ result }: Props) {
  const pnlColor = result.aggregate_pnl >= 0 ? 'text-green-400' : 'text-red-400';
  const sharpeColor = result.aggregate_sharpe >= 1 ? 'text-green-400'
    : result.aggregate_sharpe >= 0 ? 'text-yellow-400' : 'text-red-400';
  const wrColor = result.aggregate_win_rate >= 0.5 ? 'text-green-400' : 'text-yellow-400';

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
      <Stat label="OOS Sharpe" value={result.aggregate_sharpe.toFixed(3)} color={sharpeColor} />
      <Stat
        label="OOS PnL"
        value={`$${result.aggregate_pnl.toLocaleString(undefined, { minimumFractionDigits: 2 })}`}
        color={pnlColor}
      />
      <Stat
        label="OOS Win Rate"
        value={`${(result.aggregate_win_rate * 100).toFixed(1)}%`}
        color={wrColor}
      />
      <Stat label="Total OOS Trades" value={result.aggregate_trades.toString()} />
      <Stat
        label="Max Drawdown"
        value={`${(result.aggregate_max_drawdown * 100).toFixed(2)}%`}
        color="text-red-400"
      />
      <Stat label="Folds" value={result.folds.length.toString()} />
    </div>
  );
}

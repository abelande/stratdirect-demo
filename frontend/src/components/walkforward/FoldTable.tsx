import type { WalkForwardFold } from '../../types';

interface Props {
  folds: WalkForwardFold[];
}

export function FoldTable({ folds }: Props) {
  if (folds.length === 0) {
    return <div className="text-gray-500 text-center py-4">No folds.</div>;
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-gray-400 text-left border-b border-gray-700">
            <th className="px-3 py-2">Fold</th>
            <th className="px-3 py-2">Train Period</th>
            <th className="px-3 py-2">Test Period</th>
            <th className="px-3 py-2 text-right">Sharpe</th>
            <th className="px-3 py-2 text-right">PnL ($)</th>
            <th className="px-3 py-2 text-right">Win Rate</th>
            <th className="px-3 py-2 text-right">Trades</th>
            <th className="px-3 py-2 text-right">Max DD</th>
          </tr>
        </thead>
        <tbody>
          {folds.map((f) => {
            const pnlColor = f.total_pnl >= 0 ? 'text-green-400' : 'text-red-400';
            const sharpeColor = f.sharpe >= 0 ? 'text-green-400' : 'text-red-400';
            return (
              <tr key={f.fold_number} className="border-b border-gray-800 hover:bg-gray-800/50">
                <td className="px-3 py-2 text-gray-300">{f.fold_number}</td>
                <td className="px-3 py-2 text-gray-400 text-xs">
                  {fmtDate(f.train_start)} — {fmtDate(f.train_end)}
                </td>
                <td className="px-3 py-2 text-gray-400 text-xs">
                  {fmtDate(f.test_start)} — {fmtDate(f.test_end)}
                </td>
                <td className={`px-3 py-2 text-right font-mono ${sharpeColor}`}>
                  {f.sharpe.toFixed(3)}
                </td>
                <td className={`px-3 py-2 text-right font-mono ${pnlColor}`}>
                  {f.total_pnl >= 0 ? '+' : ''}{f.total_pnl.toFixed(2)}
                </td>
                <td className="px-3 py-2 text-right text-gray-300">
                  {(f.win_rate * 100).toFixed(1)}%
                </td>
                <td className="px-3 py-2 text-right text-gray-300">{f.total_trades}</td>
                <td className="px-3 py-2 text-right text-red-400">
                  {(f.max_drawdown * 100).toFixed(2)}%
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function fmtDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: '2-digit' });
}

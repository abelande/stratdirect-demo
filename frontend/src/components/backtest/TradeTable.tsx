import type { TradeRecord } from '../../types';

interface Props {
  trades: TradeRecord[];
}

export function TradeTable({ trades }: Props) {
  if (trades.length === 0) {
    return <div className="text-gray-500 text-center py-4">No trades executed.</div>;
  }

  return (
    <div className="overflow-x-auto max-h-80 overflow-y-auto">
      <table className="w-full text-sm">
        <thead className="sticky top-0 bg-gray-900">
          <tr className="text-gray-400 text-left border-b border-gray-700">
            <th className="px-3 py-2">#</th>
            <th className="px-3 py-2">Direction</th>
            <th className="px-3 py-2">Entry Time</th>
            <th className="px-3 py-2">Entry Price</th>
            <th className="px-3 py-2">Exit Time</th>
            <th className="px-3 py-2">Exit Price</th>
            <th className="px-3 py-2 text-right">PnL ($)</th>
            <th className="px-3 py-2 text-right">PnL (%)</th>
          </tr>
        </thead>
        <tbody>
          {trades.map((t, i) => {
            const pnlColor = t.pnl >= 0 ? 'text-green-400' : 'text-red-400';
            return (
              <tr key={i} className="border-b border-gray-800 hover:bg-gray-800/50">
                <td className="px-3 py-2 text-gray-500">{i + 1}</td>
                <td className="px-3 py-2">
                  <span className={t.direction === 1 ? 'text-green-400' : 'text-red-400'}>
                    {t.direction === 1 ? 'LONG' : 'SHORT'}
                  </span>
                </td>
                <td className="px-3 py-2 text-gray-300">{formatTime(t.entry_time)}</td>
                <td className="px-3 py-2 text-gray-300">{t.entry_price.toFixed(2)}</td>
                <td className="px-3 py-2 text-gray-300">{formatTime(t.exit_time)}</td>
                <td className="px-3 py-2 text-gray-300">{t.exit_price.toFixed(2)}</td>
                <td className={`px-3 py-2 text-right font-mono ${pnlColor}`}>
                  {t.pnl >= 0 ? '+' : ''}{t.pnl.toFixed(2)}
                </td>
                <td className={`px-3 py-2 text-right font-mono ${pnlColor}`}>
                  {t.pnl_pct >= 0 ? '+' : ''}{(t.pnl_pct * 100).toFixed(2)}%
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function formatTime(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: '2-digit' }) +
    ' ' + d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
}

import { useExecutionStore } from '../../store/executionStore';

export function PositionTable() {
  const { positions } = useExecutionStore();

  if (positions.length === 0) {
    return <p className="text-gray-500 text-sm">No open positions.</p>;
  }

  const totalPnl = positions.reduce((sum, p) => sum + (p.unrealized_pnl ?? 0), 0);

  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="text-gray-500 text-left">
          <th className="pb-2">Ticker</th>
          <th className="pb-2">Qty</th>
          <th className="pb-2">Avg Price</th>
          <th className="pb-2">Current</th>
          <th className="pb-2 text-right">Unrealized P&L</th>
        </tr>
      </thead>
      <tbody>
        {positions.map((p) => (
          <tr key={p.ticker} className="text-gray-300 border-t border-gray-800">
            <td className="py-1.5 font-medium">{p.ticker}</td>
            <td>{p.quantity}</td>
            <td>${p.avg_price.toFixed(2)}</td>
            <td>{p.current_price ? `$${p.current_price.toFixed(2)}` : '—'}</td>
            <td
              className={`text-right ${
                p.unrealized_pnl !== undefined && p.unrealized_pnl !== null
                  ? p.unrealized_pnl >= 0
                    ? 'text-green-400'
                    : 'text-red-400'
                  : ''
              }`}
            >
              {p.unrealized_pnl !== undefined && p.unrealized_pnl !== null
                ? `$${p.unrealized_pnl.toFixed(2)}`
                : '—'}
            </td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr className="border-t border-gray-700">
          <td colSpan={4} className="py-2 text-gray-400 font-medium">
            Total
          </td>
          <td
            className={`py-2 text-right font-bold ${
              totalPnl >= 0 ? 'text-green-400' : 'text-red-400'
            }`}
          >
            ${totalPnl.toFixed(2)}
          </td>
        </tr>
      </tfoot>
    </table>
  );
}

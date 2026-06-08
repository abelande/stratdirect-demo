import { useExecutionStore } from '../../store/executionStore';

export function OrderHistory() {
  const { orders } = useExecutionStore();

  if (orders.length === 0) {
    return <p className="text-gray-500 text-sm">No orders yet.</p>;
  }

  return (
    <div className="max-h-60 overflow-y-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-gray-500 text-left">
            <th className="pb-2">Time</th>
            <th className="pb-2">Ticker</th>
            <th className="pb-2">Side</th>
            <th className="pb-2">Qty</th>
            <th className="pb-2">Price</th>
            <th className="pb-2">Status</th>
          </tr>
        </thead>
        <tbody>
          {orders.map((o, i) => (
            <tr key={o.id || i} className="text-gray-300 border-t border-gray-800">
              <td className="py-1.5 text-gray-500 text-xs">
                {new Date(o.timestamp).toLocaleTimeString()}
              </td>
              <td className="font-medium">{o.ticker}</td>
              <td
                className={
                  o.side === 'buy' ? 'text-green-400' : 'text-red-400'
                }
              >
                {o.side.toUpperCase()}
              </td>
              <td>{o.quantity}</td>
              <td>{o.price ? `$${o.price.toFixed(2)}` : '—'}</td>
              <td>
                <span
                  className={`text-xs px-1.5 py-0.5 rounded ${
                    o.status === 'filled'
                      ? 'bg-green-900/40 text-green-400'
                      : o.status === 'queued'
                        ? 'bg-yellow-900/40 text-yellow-400'
                        : o.status === 'error' || o.status === 'rejected'
                          ? 'bg-red-900/40 text-red-400'
                          : 'bg-gray-800 text-gray-400'
                  }`}
                >
                  {o.status}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

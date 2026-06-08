import { useState, useEffect, useRef, useCallback } from 'react';
import { Loader2, RefreshCw } from 'lucide-react';
import api from '../../api/client';
import { useExecutionStore } from '../../store/executionStore';

interface LadderLevel {
  price: number;
  is_last: boolean;
  bid_orders: { id: string; size: number }[];
  ask_orders: { id: string; size: number }[];
}

interface DomData {
  ticker: string;
  last_price: number;
  tick_size: number;
  tick_value: number;
  ladder: LadderLevel[];
  position: { ticker: string; quantity: number; avg_price: number; unrealized_pnl: number } | null;
  trades: { price: number; size: number; side: string; timestamp: string; pnl: number }[];
}

interface Props {
  ticker?: string;
  pollMs?: number;
}

export function PriceLadder({ ticker = 'NQ', pollMs = 5000 }: Props) {
  const { isConnected } = useExecutionStore();
  const [dom, setDom] = useState<DomData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lastRef = useRef<number>(0);
  const fetchingRef = useRef(false);

  const fetchDom = useCallback(async () => {
    if (!isConnected || !ticker || fetchingRef.current) return;
    fetchingRef.current = true;
    setLoading(true);
    try {
      const res = await api.get('/execution/dom', { params: { ticker, levels: 20 } });
      setDom(res.data);
      lastRef.current = res.data.last_price;
      setError(null);
    } catch (err: unknown) {
      const detail = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail;
      setError(detail || 'Failed to load DOM');
    } finally {
      fetchingRef.current = false;
      setLoading(false);
    }
  }, [isConnected, ticker]);

  // No auto-fetch — user clicks refresh button to load DOM data

  if (!isConnected) {
    return (
      <div className="text-center py-6 text-gray-500 text-sm font-['Fira_Code']">
        Connect a broker to view the price ladder
      </div>
    );
  }

  if (loading && !dom) {
    return (
      <div className="flex items-center justify-center py-8">
        <Loader2 className="w-5 h-5 animate-spin text-gray-500" />
      </div>
    );
  }

  if (error && !dom) {
    return (
      <div className="text-center py-4 space-y-2">
        <p className="text-xs text-red-400 font-['Fira_Code']">{error}</p>
        <button onClick={fetchDom} className="text-xs text-cyan-400 hover:underline cursor-pointer flex items-center gap-1 mx-auto">
          <RefreshCw className="w-3 h-3" /> Retry
        </button>
      </div>
    );
  }

  if (!dom) {
    return (
      <div className="text-center py-8 space-y-3">
        <p className="text-xs text-gray-500 font-['Fira_Code']">Price ladder not loaded</p>
        <button
          onClick={fetchDom}
          disabled={loading}
          className="text-xs text-cyan-400 hover:underline cursor-pointer flex items-center gap-1.5 mx-auto font-['Fira_Code'] disabled:opacity-40"
        >
          <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
          {loading ? 'Loading...' : 'Load Price Ladder'}
        </button>
      </div>
    );
  }

  const maxOrderSize = Math.max(
    1,
    ...dom.ladder.map((l) =>
      Math.max(
        l.bid_orders.reduce((s, o) => s + o.size, 0),
        l.ask_orders.reduce((s, o) => s + o.size, 0),
      )
    ),
  );

  const posQty = dom.position?.quantity ?? 0;
  const posAvg = dom.position?.avg_price ?? 0;
  const posPnl = dom.position?.unrealized_pnl ?? 0;

  return (
    <div className="space-y-2">
      {/* Header: ticker + last + position + refresh */}
      <div className="flex items-center justify-between text-xs font-['Fira_Code']">
        <div className="flex items-center gap-3">
          <span className="text-white font-bold text-sm">{dom.ticker}</span>
          <span className="text-lg font-bold" style={{ color: '#06B6D4' }}>
            {dom.last_price.toFixed(2)}
          </span>
          <span className="text-gray-500">
            tick={dom.tick_size} val=${dom.tick_value}
          </span>
        </div>
        <div className="flex items-center gap-3">
          {posQty !== 0 && (
            <>
              <span style={{ color: posQty > 0 ? '#22C55E' : '#EF4444' }}>
                {posQty > 0 ? 'LONG' : 'SHORT'} {Math.abs(posQty)}
              </span>
              <span className="text-gray-400">@ {posAvg.toFixed(2)}</span>
              <span style={{ color: posPnl >= 0 ? '#22C55E' : '#EF4444' }}>
                {posPnl >= 0 ? '+' : ''}{posPnl.toFixed(2)}
              </span>
            </>
          )}
          <button
            onClick={fetchDom}
            disabled={loading}
            className="text-gray-500 hover:text-cyan-400 cursor-pointer transition-colors disabled:opacity-40"
            title="Refresh ladder"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Ladder */}
      <div
        className="rounded-lg overflow-hidden"
        style={{ border: '1px solid rgba(255,255,255,0.06)', maxHeight: '400px', overflowY: 'auto' }}
      >
        <table className="w-full text-xs font-['Fira_Code']" style={{ borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ background: 'rgba(255,255,255,0.03)' }}>
              <th className="text-left px-2 py-1.5 text-gray-500 font-normal w-[25%]">BID</th>
              <th className="text-center px-2 py-1.5 text-gray-500 font-normal w-[50%]">PRICE</th>
              <th className="text-right px-2 py-1.5 text-gray-500 font-normal w-[25%]">ASK</th>
            </tr>
          </thead>
          <tbody>
            {dom.ladder.map((lvl, i) => {
              const bidTotal = lvl.bid_orders.reduce((s, o) => s + o.size, 0);
              const askTotal = lvl.ask_orders.reduce((s, o) => s + o.size, 0);
              const isAboveLast = lvl.price > dom.last_price;
              const isPosition = posAvg > 0 && Math.abs(lvl.price - posAvg) < dom.tick_size * 0.5;

              return (
                <tr
                  key={i}
                  style={{
                    background: lvl.is_last
                      ? 'rgba(6, 182, 212, 0.1)'
                      : isPosition
                        ? 'rgba(139, 92, 246, 0.08)'
                        : i % 2 === 0
                          ? 'rgba(255,255,255,0.01)'
                          : 'transparent',
                    borderBottom: '1px solid rgba(255,255,255,0.03)',
                  }}
                >
                  {/* Bid side */}
                  <td className="px-2 py-1 relative">
                    {bidTotal > 0 && (
                      <>
                        <div
                          className="absolute inset-y-0 right-0"
                          style={{
                            width: `${(bidTotal / maxOrderSize) * 100}%`,
                            background: 'rgba(34, 197, 94, 0.15)',
                          }}
                        />
                        <span className="relative text-green-400 font-medium">{bidTotal}</span>
                      </>
                    )}
                  </td>

                  {/* Price */}
                  <td className="text-center px-2 py-1">
                    <span
                      className="font-medium"
                      style={{
                        color: lvl.is_last
                          ? '#06B6D4'
                          : isPosition
                            ? '#A78BFA'
                            : isAboveLast
                              ? 'rgba(239, 68, 68, 0.7)'
                              : 'rgba(34, 197, 94, 0.7)',
                      }}
                    >
                      {lvl.price.toFixed(2)}
                    </span>
                    {lvl.is_last && (
                      <span className="ml-1.5 text-[9px] px-1 py-0.5 rounded" style={{ background: 'rgba(6, 182, 212, 0.2)', color: '#06B6D4' }}>
                        LAST
                      </span>
                    )}
                    {isPosition && (
                      <span className="ml-1.5 text-[9px] px-1 py-0.5 rounded" style={{ background: 'rgba(139, 92, 246, 0.2)', color: '#A78BFA' }}>
                        POS
                      </span>
                    )}
                  </td>

                  {/* Ask side */}
                  <td className="px-2 py-1 text-right relative">
                    {askTotal > 0 && (
                      <>
                        <div
                          className="absolute inset-y-0 left-0"
                          style={{
                            width: `${(askTotal / maxOrderSize) * 100}%`,
                            background: 'rgba(239, 68, 68, 0.15)',
                          }}
                        />
                        <span className="relative text-red-400 font-medium">{askTotal}</span>
                      </>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Recent trades */}
      {dom.trades.length > 0 && (
        <div>
          <h4 className="text-[10px] text-gray-500 uppercase mb-1 font-['Fira_Code']">Recent Fills</h4>
          <div className="space-y-0.5 max-h-[120px] overflow-y-auto">
            {dom.trades.slice(-8).reverse().map((t, i) => (
              <div
                key={i}
                className="flex items-center justify-between text-[11px] font-['Fira_Code'] px-2 py-1 rounded"
                style={{ background: 'rgba(255,255,255,0.02)' }}
              >
                <span style={{ color: t.side === 'buy' ? '#22C55E' : '#EF4444' }}>
                  {t.side.toUpperCase()} x{t.size}
                </span>
                <span className="text-white">{t.price.toFixed(2)}</span>
                <span style={{ color: t.pnl >= 0 ? '#22C55E' : '#EF4444' }}>
                  {t.pnl !== 0 ? `${t.pnl >= 0 ? '+' : ''}${t.pnl.toFixed(2)}` : '—'}
                </span>
                <span className="text-gray-600">
                  {t.timestamp ? new Date(t.timestamp).toLocaleTimeString() : ''}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

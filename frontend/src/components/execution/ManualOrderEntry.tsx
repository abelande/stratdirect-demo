import { useState, useCallback } from 'react';
import { ArrowUpCircle, ArrowDownCircle, Loader2, X } from 'lucide-react';
import api from '../../api/client';
import { useExecutionStore } from '../../store/executionStore';

type OrderType = 'market' | 'limit' | 'stop';
type Side = 'buy' | 'sell';

interface Props {
  defaultTicker?: string;
}

export function ManualOrderEntry({ defaultTicker = 'NQ' }: Props) {
  const { isConnected } = useExecutionStore();
  const [ticker, setTicker] = useState(defaultTicker);
  const [quantity, setQuantity] = useState(1);
  const [orderType, setOrderType] = useState<OrderType>('market');
  const [limitPrice, setLimitPrice] = useState<string>('');
  const [stopPrice, setStopPrice] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [lastResult, setLastResult] = useState<{ status: string; error?: string; side?: string; ticker?: string; price?: number } | null>(null);

  const placeOrder = useCallback(async (side: Side) => {
    if (!isConnected || submitting) return;
    setSubmitting(true);
    setLastResult(null);
    try {
      const payload: Record<string, unknown> = {
        ticker,
        side,
        quantity,
        order_type: orderType,
      };
      if (orderType === 'limit' && limitPrice) payload.limit_price = parseFloat(limitPrice);
      if (orderType === 'stop' && stopPrice) payload.stop_price = parseFloat(stopPrice);

      const res = await api.post('/execution/manual-order', payload);
      setLastResult(res.data);
    } catch (err: unknown) {
      const detail = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail;
      setLastResult({ status: 'error', error: detail || 'Order failed' });
    } finally {
      setSubmitting(false);
    }
  }, [isConnected, submitting, ticker, quantity, orderType, limitPrice, stopPrice]);

  const flattenPosition = useCallback(async () => {
    if (!isConnected) return;
    setSubmitting(true);
    try {
      const res = await api.post(`/execution/close-position?ticker=${encodeURIComponent(ticker)}`);
      setLastResult(res.data);
    } catch (err: unknown) {
      const detail = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail;
      setLastResult({ status: 'error', error: detail || 'Flatten failed' });
    } finally {
      setSubmitting(false);
    }
  }, [isConnected, ticker]);

  if (!isConnected) {
    return (
      <div className="text-center py-4 text-gray-500 text-sm font-['Fira_Code']">
        Connect a broker to place manual orders
      </div>
    );
  }

  const orderTypes: { value: OrderType; label: string }[] = [
    { value: 'market', label: 'MKT' },
    { value: 'limit', label: 'LMT' },
    { value: 'stop', label: 'STP' },
  ];

  return (
    <div className="space-y-3">
      {/* Row 1: Ticker + Quantity + Order Type */}
      <div className="flex gap-2">
        <div className="flex-1">
          <label className="block text-[10px] text-gray-500 mb-1 font-['Fira_Code'] uppercase">Contract</label>
          <input
            type="text"
            value={ticker}
            onChange={(e) => setTicker(e.target.value.toUpperCase())}
            className="w-full rounded-lg px-3 py-2 text-white text-sm font-['Fira_Code'] focus:outline-none"
            style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)' }}
          />
        </div>
        <div style={{ width: '80px' }}>
          <label className="block text-[10px] text-gray-500 mb-1 font-['Fira_Code'] uppercase">Qty</label>
          <div className="flex items-center gap-1">
            <button
              onClick={() => setQuantity(Math.max(1, quantity - 1))}
              className="px-1.5 py-2 rounded text-gray-400 hover:text-white cursor-pointer text-sm"
              style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)' }}
            >
              -
            </button>
            <input
              type="number"
              value={quantity}
              min={1}
              onChange={(e) => setQuantity(Math.max(1, parseInt(e.target.value) || 1))}
              className="w-full rounded-lg px-2 py-2 text-white text-sm font-['Fira_Code'] focus:outline-none text-center"
              style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)' }}
            />
            <button
              onClick={() => setQuantity(quantity + 1)}
              className="px-1.5 py-2 rounded text-gray-400 hover:text-white cursor-pointer text-sm"
              style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)' }}
            >
              +
            </button>
          </div>
        </div>
        <div style={{ width: '120px' }}>
          <label className="block text-[10px] text-gray-500 mb-1 font-['Fira_Code'] uppercase">Type</label>
          <div className="flex gap-0.5">
            {orderTypes.map((ot) => (
              <button
                key={ot.value}
                onClick={() => setOrderType(ot.value)}
                className="flex-1 py-2 rounded text-[11px] font-['Fira_Code'] cursor-pointer transition-all"
                style={{
                  background: orderType === ot.value ? 'rgba(6, 182, 212, 0.15)' : 'rgba(255,255,255,0.03)',
                  border: orderType === ot.value ? '1px solid rgba(6, 182, 212, 0.4)' : '1px solid rgba(255,255,255,0.06)',
                  color: orderType === ot.value ? '#06B6D4' : '#6B7280',
                }}
              >
                {ot.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Row 2: Price inputs (conditional) */}
      {orderType === 'limit' && (
        <div>
          <label className="block text-[10px] text-gray-500 mb-1 font-['Fira_Code'] uppercase">Limit Price</label>
          <input
            type="number"
            step="0.25"
            value={limitPrice}
            onChange={(e) => setLimitPrice(e.target.value)}
            placeholder="0.00"
            className="w-full rounded-lg px-3 py-2 text-white text-sm font-['Fira_Code'] focus:outline-none"
            style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(6, 182, 212, 0.2)' }}
          />
        </div>
      )}
      {orderType === 'stop' && (
        <div>
          <label className="block text-[10px] text-gray-500 mb-1 font-['Fira_Code'] uppercase">Stop Price</label>
          <input
            type="number"
            step="0.25"
            value={stopPrice}
            onChange={(e) => setStopPrice(e.target.value)}
            placeholder="0.00"
            className="w-full rounded-lg px-3 py-2 text-white text-sm font-['Fira_Code'] focus:outline-none"
            style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(239, 68, 68, 0.2)' }}
          />
        </div>
      )}

      {/* Row 3: Buy / Sell / Flatten */}
      <div className="flex gap-2">
        <button
          onClick={() => placeOrder('buy')}
          disabled={submitting}
          className="flex-1 py-3 rounded-lg font-medium text-sm cursor-pointer transition-all flex items-center justify-center gap-2 font-['Fira_Code'] disabled:opacity-40"
          style={{
            background: 'rgba(34, 197, 94, 0.12)',
            border: '1px solid rgba(34, 197, 94, 0.4)',
            color: '#22C55E',
            boxShadow: '0 0 15px rgba(34, 197, 94, 0.1)',
          }}
          onMouseEnter={(e) => { e.currentTarget.style.background = 'rgba(34, 197, 94, 0.2)'; e.currentTarget.style.boxShadow = '0 0 25px rgba(34, 197, 94, 0.2)'; }}
          onMouseLeave={(e) => { e.currentTarget.style.background = 'rgba(34, 197, 94, 0.12)'; e.currentTarget.style.boxShadow = '0 0 15px rgba(34, 197, 94, 0.1)'; }}
        >
          {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowUpCircle className="w-4 h-4" />}
          BUY {quantity}
        </button>
        <button
          onClick={() => placeOrder('sell')}
          disabled={submitting}
          className="flex-1 py-3 rounded-lg font-medium text-sm cursor-pointer transition-all flex items-center justify-center gap-2 font-['Fira_Code'] disabled:opacity-40"
          style={{
            background: 'rgba(239, 68, 68, 0.12)',
            border: '1px solid rgba(239, 68, 68, 0.4)',
            color: '#EF4444',
            boxShadow: '0 0 15px rgba(239, 68, 68, 0.1)',
          }}
          onMouseEnter={(e) => { e.currentTarget.style.background = 'rgba(239, 68, 68, 0.2)'; e.currentTarget.style.boxShadow = '0 0 25px rgba(239, 68, 68, 0.2)'; }}
          onMouseLeave={(e) => { e.currentTarget.style.background = 'rgba(239, 68, 68, 0.12)'; e.currentTarget.style.boxShadow = '0 0 15px rgba(239, 68, 68, 0.1)'; }}
        >
          {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowDownCircle className="w-4 h-4" />}
          SELL {quantity}
        </button>
        <button
          onClick={flattenPosition}
          disabled={submitting}
          className="px-4 py-3 rounded-lg font-medium text-sm cursor-pointer transition-all flex items-center justify-center gap-2 font-['Fira_Code'] disabled:opacity-40"
          style={{
            background: 'rgba(245, 158, 11, 0.1)',
            border: '1px solid rgba(245, 158, 11, 0.3)',
            color: '#F59E0B',
          }}
          title="Flatten position"
        >
          <X className="w-4 h-4" />
          FLAT
        </button>
      </div>

      {/* Result feedback */}
      {lastResult && (
        <div
          className="p-2.5 rounded-lg text-xs font-['Fira_Code']"
          style={{
            background: lastResult.status === 'error' || lastResult.status === 'rejected'
              ? 'rgba(239, 68, 68, 0.08)' : 'rgba(34, 197, 94, 0.08)',
            border: lastResult.status === 'error' || lastResult.status === 'rejected'
              ? '1px solid rgba(239, 68, 68, 0.2)' : '1px solid rgba(34, 197, 94, 0.2)',
            color: lastResult.status === 'error' || lastResult.status === 'rejected'
              ? '#FCA5A5' : '#86EFAC',
          }}
        >
          {lastResult.status === 'error' || lastResult.status === 'rejected'
            ? `${lastResult.error || 'Order rejected'}`
            : `${(lastResult.side || '').toUpperCase()} ${lastResult.ticker} → ${lastResult.status}${lastResult.price ? ` @ $${lastResult.price}` : ''}`
          }
        </div>
      )}
    </div>
  );
}

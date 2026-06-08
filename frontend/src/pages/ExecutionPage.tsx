import { useEffect, useState, useCallback, useRef } from 'react';
import { motion } from 'framer-motion';
import {
  AlertTriangle, Zap, X, Shield, Link2, RefreshCw,
  ArrowUpCircle, ArrowDownCircle, Loader2, Minus, Plus,
  Play, Square, Activity,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import api from '../api/client';
import { useExecutionStore } from '../store/executionStore';
import { LiveSignalPanel } from '../components/execution/LiveSignalPanel';
import { PositionTable } from '../components/execution/PositionTable';
import { OrderHistory } from '../components/execution/OrderHistory';
import { KillSwitch } from '../components/execution/KillSwitch';
import { ManualOrderEntry } from '../components/execution/ManualOrderEntry';
import { PriceLadder } from '../components/execution/PriceLadder';
import type { BrokerType } from '../types';

/* ── Account summary shape from backend ── */
interface AccountSummary {
  connected: boolean;
  broker_type: string;
  account_name: string;
  simulated: boolean;
  balance: number;
  mll: number;
  rpnl: number;
  upnl: number;
  open_positions: number;
  daily_trades: number;
}

type OrderType = 'market' | 'limit' | 'stop';
type Side = 'buy' | 'sell';

const ORDER_TYPES: { value: OrderType; label: string }[] = [
  { value: 'market', label: 'MKT' },
  { value: 'limit', label: 'LMT' },
  { value: 'stop', label: 'STP' },
];

/* ── Helpers ── */
const pnlColor = (v: number | null | undefined) => ((v ?? 0) >= 0 ? '#22C55E' : '#EF4444');
const fmtDollar = (v: number | null | undefined) => {
  const n = typeof v === 'number' && !isNaN(v) ? v : 0;
  return `$${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

/* ================================================================
   ExecutionPage
   ================================================================ */
export function ExecutionPage() {
  const { lastError, riskGuardian, brokerType, isConnected } = useExecutionStore();
  const [accountSummary, setAccountSummary] = useState<AccountSummary | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(false);

  /* ── Bootstrap: fetch status + orders once ── */
  useEffect(() => {
    api.get('/execution/status').then((res) => {
      useExecutionStore.getState().updateExecutionStatus(res.data);
    }).catch(() => {});
    api.get('/execution/orders').then((res) => {
      useExecutionStore.getState().setOrders(res.data);
    }).catch(() => {});
  }, []);

  /* ── Fetch account summary ── */
  const fetchingRef = useRef(false);
  const fetchSummary = useCallback(() => {
    if (fetchingRef.current) return;
    fetchingRef.current = true;
    setSummaryLoading(true);
    api.get('/execution/account-summary')
      .then((r) => setAccountSummary(r.data))
      .catch(() => {})
      .finally(() => { fetchingRef.current = false; setSummaryLoading(false); });
  }, []);

  /* Fetch once on connect, then poll every 10s while connected */
  const didFetchRef = useRef(false);
  useEffect(() => {
    if (isConnected && !didFetchRef.current) {
      didFetchRef.current = true;
      fetchSummary();
    }
    if (!isConnected) {
      didFetchRef.current = false;
      setAccountSummary(null);
    }
  }, [isConnected]);

  useEffect(() => {
    if (!isConnected) return;
    const id = setInterval(fetchSummary, 10_000);
    return () => clearInterval(id);
  }, [isConnected, fetchSummary]);

  /* ── Determine badge ── */
  const brokerLabel = accountSummary?.broker_type === 'projectx' ? 'TopStepX'
    : brokerType === 'projectx' ? 'TopStepX' : 'Robinhood';
  const isSimulated = accountSummary ? accountSummary.simulated : true;
  const accountName = accountSummary?.account_name || null;

  /* ==============================
     NOT CONNECTED  --  clean CTA
     ============================== */
  if (!isConnected) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[70vh] animate-[fadeIn_0.4s_ease-out]">
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.5 }}
          className="text-center max-w-md"
        >
          <div
            className="mx-auto mb-6 w-20 h-20 rounded-2xl flex items-center justify-center"
            style={{
              background: 'rgba(6, 182, 212, 0.08)',
              border: '1px solid rgba(6, 182, 212, 0.2)',
              boxShadow: '0 0 40px rgba(6, 182, 212, 0.1)',
            }}
          >
            <Link2 className="w-9 h-9" style={{ color: '#06B6D4' }} />
          </div>
          <h2 className="text-2xl font-bold font-['Fira_Code'] text-white mb-2">
            No Broker Connected
          </h2>
          <p className="text-gray-400 text-sm font-['Fira_Code'] mb-6 leading-relaxed">
            Connect a brokerage account through the Account Hub to start trading.
          </p>
          <Link
            to="/account-hub"
            className="inline-flex items-center gap-2 px-6 py-3 rounded-full font-medium text-sm font-['Fira_Code'] transition-all"
            style={{
              background: 'linear-gradient(135deg, #06B6D4, #22C55E)',
              color: '#fff',
              boxShadow: '0 0 25px rgba(6, 182, 212, 0.3)',
            }}
          >
            <Zap className="w-4 h-4" />
            Go to Account Hub
          </Link>
        </motion.div>
      </div>
    );
  }

  /* ==============================
     CONNECTED LAYOUT
     ============================== */
  return (
    <div className="space-y-4 animate-[fadeIn_0.4s_ease-out]">
      {/* ── Header ── */}
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="flex items-center justify-between">
        <div>
          <h2 className="text-3xl font-bold font-['Fira_Code'] text-gradient-green">Execution Terminal</h2>
          <p className="text-gray-400 text-sm mt-1 font-['Fira_Code']">Real-time trading execution engine</p>
        </div>
        <button
          onClick={fetchSummary}
          disabled={summaryLoading}
          className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-['Fira_Code'] cursor-pointer transition-all disabled:opacity-40"
          style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', color: '#9CA3AF' }}
        >
          <RefreshCw className={`w-3.5 h-3.5 ${summaryLoading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </motion.div>

      {/* ── Account Stats Bar ── */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, delay: 0.05 }}
        className="rounded-xl px-5 py-3 flex items-center justify-between flex-wrap gap-y-2"
        style={{
          background: 'rgba(255,255,255,0.03)',
          border: '1px solid rgba(255,255,255,0.06)',
        }}
      >
        {/* Left: broker + account name + badge */}
        <div className="flex items-center gap-3">
          <div className="w-2 h-2 rounded-full" style={{ background: '#22C55E', boxShadow: '0 0 8px #22C55E' }} />
          <span className="text-sm font-medium font-['Fira_Code'] text-white">{brokerLabel}</span>
          {accountName && (
            <span className="text-xs font-['Fira_Code'] text-gray-400">{accountName}</span>
          )}
          <span
            className="text-[10px] font-['Fira_Code'] px-2 py-0.5 rounded-full uppercase tracking-wider"
            style={{
              background: isSimulated ? 'rgba(245, 158, 11, 0.12)' : 'rgba(239, 68, 68, 0.12)',
              border: isSimulated ? '1px solid rgba(245, 158, 11, 0.3)' : '1px solid rgba(239, 68, 68, 0.3)',
              color: isSimulated ? '#F59E0B' : '#EF4444',
            }}
          >
            {isSimulated ? 'Simulated' : 'Live'}
          </span>
        </div>

        {/* Right: stats */}
        <div className="flex items-center gap-6 text-xs font-['Fira_Code']">
          <StatCell label="Balance" value={accountSummary ? fmtDollar(accountSummary.balance) : '--'} color="#FFFFFF" />
          <StatCell label="MLL" value={accountSummary ? fmtDollar(accountSummary.mll) : '--'} color="#F59E0B" />
          <StatCell label="RPnL" value={accountSummary ? fmtDollar(accountSummary.rpnl) : '--'} color={accountSummary ? pnlColor(accountSummary.rpnl) : '#64748B'} />
          <StatCell label="UPnL" value={accountSummary ? fmtDollar(accountSummary.upnl) : '--'} color={accountSummary ? pnlColor(accountSummary.upnl) : '#64748B'} />
        </div>
      </motion.div>

      {/* ── Error Banner ── */}
      {lastError && (
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-xl px-4 py-3 text-sm flex items-center justify-between"
          style={{
            background: 'rgba(239, 68, 68, 0.08)',
            border: '1px solid rgba(239, 68, 68, 0.2)',
            color: '#FCA5A5',
          }}
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4" style={{ color: '#EF4444' }} />
            <span className="font-['Fira_Code']">{lastError}</span>
          </div>
          <button
            onClick={() => useExecutionStore.getState().setError(null)}
            className="text-gray-400 hover:text-white text-xs ml-4 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </motion.div>
      )}

      {/* ── Risk Guardian (ProjectX) ── */}
      {riskGuardian && brokerType === 'projectx' && (
        <motion.div
          className="rounded-xl p-4"
          style={{
            background: 'rgba(245, 158, 11, 0.04)',
            border: '1px solid rgba(245, 158, 11, 0.15)',
          }}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
        >
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-[10px] font-medium uppercase font-['Fira_Code'] tracking-wider flex items-center gap-2" style={{ color: '#F59E0B' }}>
              <Shield className="w-3.5 h-3.5" />
              Risk Guardian
            </h3>
            {riskGuardian.locked_out && (
              <button
                onClick={() => {
                  api.post('/execution/risk/reset').then(() => {
                    api.get('/execution/risk').then((r) => {
                      useExecutionStore.getState().updateExecutionStatus({ risk_guardian: r.data });
                    }).catch(() => {});
                  }).catch(() => {});
                }}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[10px] font-['Fira_Code'] cursor-pointer transition-all hover:brightness-125"
                style={{
                  background: 'rgba(239, 68, 68, 0.1)',
                  border: '1px solid rgba(239, 68, 68, 0.3)',
                  color: '#EF4444',
                }}
              >
                <RefreshCw className="w-3 h-3" />
                Reset Lockout
              </button>
            )}
          </div>
          <div className="grid grid-cols-4 gap-4 text-xs font-['Fira_Code']">
            <div>
              <span className="text-gray-500 block text-[10px]">Daily P&L</span>
              <span style={{ color: pnlColor(riskGuardian.daily_pnl) }}>{fmtDollar(riskGuardian.daily_pnl)}</span>
            </div>
            <div>
              <span className="text-gray-500 block text-[10px]">Trades</span>
              <span className="text-white">{riskGuardian.daily_trade_count ?? 0} / {riskGuardian.max_trades_per_day ?? 0}</span>
            </div>
            <div>
              <span className="text-gray-500 block text-[10px]">Open Pos</span>
              <span className="text-white">{riskGuardian.open_positions ?? 0} / {riskGuardian.max_open_positions ?? 0}</span>
            </div>
            <div>
              <span className="text-gray-500 block text-[10px]">Status</span>
              <span style={{ color: riskGuardian.locked_out ? '#EF4444' : '#22C55E' }}>
                {riskGuardian.locked_out ? 'LOCKED' : 'Active'}
              </span>
              {riskGuardian.locked_out && riskGuardian.lockout_reason && (
                <span className="text-[9px] text-gray-500 block mt-0.5 truncate" title={riskGuardian.lockout_reason}>
                  {riskGuardian.lockout_reason}
                </span>
              )}
            </div>
          </div>
        </motion.div>
      )}

      {/* ── Strategy Deployment ── */}
      <StrategyDeployPanel />

      {/* ════════════════════════════════════════════
          MAIN CONTENT: DOM left (60%) + Panels right (40%)
          ════════════════════════════════════════════ */}
      <div className="flex gap-4" style={{ minHeight: '600px' }}>

        {/* ── LEFT: DOM-style order entry ── */}
        <motion.div
          className="rounded-xl p-4 flex flex-col"
          style={{
            width: '60%',
            flexShrink: 0,
            background: 'rgba(255,255,255,0.02)',
            border: '1px solid rgba(255,255,255,0.06)',
          }}
          initial={{ opacity: 0, x: -15 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.4, delay: 0.1 }}
        >
          <DOMOrderPanel />
        </motion.div>

        {/* ── RIGHT: stacked panels ── */}
        <div className="flex-1 flex flex-col gap-4 min-w-0">
          {/* Positions */}
          <motion.div
            className="rounded-xl p-4 flex-1 overflow-auto"
            style={{
              background: 'rgba(255,255,255,0.02)',
              border: '1px solid rgba(255,255,255,0.06)',
            }}
            initial={{ opacity: 0, x: 15 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.35, delay: 0.15 }}
          >
            <h3 className="text-[10px] font-medium uppercase mb-3 font-['Fira_Code'] tracking-wider" style={{ color: '#22C55E' }}>
              Open Positions
            </h3>
            <PositionTable />
          </motion.div>

          {/* Orders */}
          <motion.div
            className="rounded-xl p-4 flex-1 overflow-auto"
            style={{
              background: 'rgba(255,255,255,0.02)',
              border: '1px solid rgba(255,255,255,0.06)',
            }}
            initial={{ opacity: 0, x: 15 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.35, delay: 0.2 }}
          >
            <h3 className="text-[10px] font-medium uppercase mb-3 font-['Fira_Code'] tracking-wider" style={{ color: '#8B5CF6' }}>
              Recent Orders
            </h3>
            <OrderHistory />
          </motion.div>

          {/* Kill Switch */}
          <motion.div
            initial={{ opacity: 0, x: 15 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.35, delay: 0.25 }}
          >
            <KillSwitch />
          </motion.div>
        </div>
      </div>

      {/* ── Live Signal (full width below) ── */}
      <motion.div
        className="rounded-xl p-4"
        style={{
          background: 'rgba(255,255,255,0.02)',
          border: '1px solid rgba(255,255,255,0.06)',
        }}
        initial={{ opacity: 0, y: 15 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.3 }}
      >
        <h3 className="text-[10px] font-medium uppercase mb-3 font-['Fira_Code'] tracking-wider" style={{ color: '#06B6D4' }}>
          Live Signal
        </h3>
        <LiveSignalPanel />
      </motion.div>
    </div>
  );
}

/* ================================================================
   Stat Cell (for the account bar)
   ================================================================ */
function StatCell({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <div className="flex flex-col items-end">
      <span className="text-[10px] text-gray-500 uppercase tracking-wider">{label}</span>
      <span className="font-medium" style={{ color }}>{value}</span>
    </div>
  );
}

/* ================================================================
   DOM Order Panel  --  combines ticker/qty/type controls,
   PriceLadder, and Buy/Sell/Flat buttons
   ================================================================ */
function DOMOrderPanel() {
  const { isConnected } = useExecutionStore();
  const [ticker, setTicker] = useState('NQ');
  const [quantity, setQuantity] = useState(1);
  const [orderType, setOrderType] = useState<OrderType>('market');
  const [limitPrice, setLimitPrice] = useState('');
  const [stopPrice, setStopPrice] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [lastResult, setLastResult] = useState<{ status: string; error?: string; side?: string; ticker?: string; price?: number } | null>(null);

  const placeOrder = useCallback(async (side: Side) => {
    if (!isConnected || submitting) return;
    setSubmitting(true);
    setLastResult(null);
    try {
      const payload: Record<string, unknown> = { ticker, side, quantity, order_type: orderType };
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

  return (
    <div className="flex flex-col h-full gap-3">
      {/* ── Top controls row ── */}
      <div className="flex items-end gap-2">
        {/* Ticker */}
        <div className="flex-1">
          <label className="block text-[10px] text-gray-500 mb-1 font-['Fira_Code'] uppercase tracking-wider">Contract</label>
          <input
            type="text"
            value={ticker}
            onChange={(e) => setTicker(e.target.value.toUpperCase())}
            className="w-full rounded-lg px-3 py-2 text-white text-sm font-['Fira_Code'] focus:outline-none"
            style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)' }}
          />
        </div>

        {/* Qty stepper */}
        <div style={{ width: '100px' }}>
          <label className="block text-[10px] text-gray-500 mb-1 font-['Fira_Code'] uppercase tracking-wider">Qty</label>
          <div className="flex items-center">
            <button
              onClick={() => setQuantity(Math.max(1, quantity - 1))}
              className="px-2 py-2 rounded-l-lg text-gray-400 hover:text-white cursor-pointer transition-colors"
              style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', borderRight: 'none' }}
            >
              <Minus className="w-3 h-3" />
            </button>
            <input
              type="number"
              value={quantity}
              min={1}
              onChange={(e) => setQuantity(Math.max(1, parseInt(e.target.value) || 1))}
              className="w-full py-2 text-white text-sm font-['Fira_Code'] focus:outline-none text-center"
              style={{ background: 'rgba(255,255,255,0.04)', borderTop: '1px solid rgba(255,255,255,0.08)', borderBottom: '1px solid rgba(255,255,255,0.08)' }}
            />
            <button
              onClick={() => setQuantity(quantity + 1)}
              className="px-2 py-2 rounded-r-lg text-gray-400 hover:text-white cursor-pointer transition-colors"
              style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', borderLeft: 'none' }}
            >
              <Plus className="w-3 h-3" />
            </button>
          </div>
        </div>

        {/* Order type toggle */}
        <div>
          <label className="block text-[10px] text-gray-500 mb-1 font-['Fira_Code'] uppercase tracking-wider">Type</label>
          <div className="flex">
            {ORDER_TYPES.map((ot, i) => (
              <button
                key={ot.value}
                onClick={() => setOrderType(ot.value)}
                className={`px-3 py-2 text-[11px] font-['Fira_Code'] cursor-pointer transition-all ${
                  i === 0 ? 'rounded-l-lg' : i === ORDER_TYPES.length - 1 ? 'rounded-r-lg' : ''
                }`}
                style={{
                  background: orderType === ot.value ? 'rgba(6, 182, 212, 0.15)' : 'rgba(255,255,255,0.03)',
                  border: orderType === ot.value ? '1px solid rgba(6, 182, 212, 0.4)' : '1px solid rgba(255,255,255,0.06)',
                  color: orderType === ot.value ? '#06B6D4' : '#6B7280',
                  marginLeft: i > 0 ? '-1px' : undefined,
                }}
              >
                {ot.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* ── Conditional price input ── */}
      {orderType === 'limit' && (
        <div>
          <label className="block text-[10px] text-gray-500 mb-1 font-['Fira_Code'] uppercase tracking-wider">Limit Price</label>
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
          <label className="block text-[10px] text-gray-500 mb-1 font-['Fira_Code'] uppercase tracking-wider">Stop Price</label>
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

      {/* ── Price Ladder (fills remaining space) ── */}
      <div className="flex-1 min-h-0 overflow-hidden">
        <PriceLadder ticker={ticker} />
      </div>

      {/* ── Buy / Sell / Flat buttons ── */}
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
        >
          {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowDownCircle className="w-4 h-4" />}
          SELL {quantity}
        </button>
        <button
          onClick={flattenPosition}
          disabled={submitting}
          className="px-5 py-3 rounded-lg font-medium text-sm cursor-pointer transition-all flex items-center justify-center gap-2 font-['Fira_Code'] disabled:opacity-40"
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

      {/* ── Order result feedback ── */}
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

/* ================================================================
   Strategy Deployment Panel  --  deploy a strategy for automated
   signal generation + order execution on the connected broker
   ================================================================ */
function StrategyDeployPanel() {
  const { isConnected } = useExecutionStore();
  const [strategies, setStrategies] = useState<{ id: string; name: string }[]>([]);
  const [strategyId, setStrategyId] = useState('');
  const [ticker, setTicker] = useState('ES');
  const [interval, setInterval_] = useState(60);
  const [execMode, setExecMode] = useState<'paper' | 'livesim' | 'live'>('paper');
  const [timeframe, setTimeframe] = useState('1h');
  const [isDeployed, setIsDeployed] = useState(false);
  const [deployStatus, setDeployStatus] = useState('');
  const [deploying, setDeploying] = useState(false);

  // Load strategies
  useEffect(() => {
    api.get('/strategies').then((r) => {
      if (Array.isArray(r.data)) setStrategies(r.data.map((s: Record<string, string>) => ({ id: s.id, name: s.name || s.id })));
    }).catch(() => {});
  }, []);

  // Check if already trading on mount
  useEffect(() => {
    api.get('/execution/status').then((r) => {
      if (r.data?.is_trading) {
        setIsDeployed(true);
        setDeployStatus('Strategy is running');
      }
    }).catch(() => {});
  }, []);

  const deploy = useCallback(async () => {
    if (!strategyId) { setDeployStatus('Select a strategy'); return; }
    if (!ticker.trim()) { setDeployStatus('Enter a ticker'); return; }
    setDeploying(true);
    setDeployStatus('Deploying...');
    try {
      const payload: Record<string, unknown> = {
        strategy_id: strategyId,
        ticker: ticker.trim(),
        interval_seconds: interval,
        execution_mode: execMode,
        paper_mode: execMode === 'paper',
        timeframe,
      };
      const res = await api.post('/execution/start', payload);
      if (res.data?.status === 'started') {
        setIsDeployed(true);
        setDeployStatus(`Deployed: ${ticker} every ${interval}s (${execMode})`);
      } else {
        setDeployStatus(res.data?.message || 'Deploy failed');
      }
    } catch (err: unknown) {
      const detail = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail;
      setDeployStatus(detail || 'Deploy failed');
    } finally {
      setDeploying(false);
    }
  }, [strategyId, ticker, interval, execMode, timeframe]);

  const stopDeploy = useCallback(async () => {
    setDeploying(true);
    try {
      await api.post('/execution/stop');
      setIsDeployed(false);
      setDeployStatus('Strategy stopped');
    } catch {
      setDeployStatus('Stop failed');
    } finally {
      setDeploying(false);
    }
  }, []);

  if (!isConnected) return null;

  const inputStyle = { background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)' };

  return (
    <motion.div
      className="rounded-xl p-4"
      style={{
        background: isDeployed ? 'rgba(34, 197, 94, 0.04)' : 'rgba(139, 92, 246, 0.04)',
        border: isDeployed ? '1px solid rgba(34, 197, 94, 0.15)' : '1px solid rgba(139, 92, 246, 0.15)',
      }}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.12 }}
    >
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-[10px] font-medium uppercase font-['Fira_Code'] tracking-wider flex items-center gap-2" style={{ color: isDeployed ? '#22C55E' : '#8B5CF6' }}>
          <Activity className="w-3.5 h-3.5" />
          Strategy Deployment
          {isDeployed && <span className="inline-flex items-center gap-1 ml-2 text-[9px] px-2 py-0.5 rounded-full" style={{ background: 'rgba(34, 197, 94, 0.12)', border: '1px solid rgba(34, 197, 94, 0.3)', color: '#22C55E' }}>
            <span className="w-1.5 h-1.5 rounded-full animate-pulse" style={{ background: '#22C55E' }} />
            LIVE
          </span>}
        </h3>
        {deployStatus && (
          <span className="text-[10px] font-['Fira_Code']" style={{ color: deployStatus.includes('fail') || deployStatus.includes('Select') || deployStatus.includes('Enter') ? '#EF4444' : '#9CA3AF' }}>
            {deployStatus}
          </span>
        )}
      </div>

      <div className="flex items-end gap-3 flex-wrap">
        {/* Strategy selector */}
        <div className="flex-1" style={{ minWidth: '160px' }}>
          <label className="block text-[10px] text-gray-500 mb-1 font-['Fira_Code'] uppercase tracking-wider">Strategy</label>
          <select
            value={strategyId}
            onChange={(e) => setStrategyId(e.target.value)}
            disabled={isDeployed}
            className="w-full rounded-lg px-3 py-2 text-white text-sm font-['Fira_Code'] focus:outline-none disabled:opacity-40"
            style={inputStyle}
          >
            <option value="">Select strategy...</option>
            {strategies.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </div>

        {/* Ticker */}
        <div style={{ width: '100px' }}>
          <label className="block text-[10px] text-gray-500 mb-1 font-['Fira_Code'] uppercase tracking-wider">Ticker</label>
          <input
            type="text"
            value={ticker}
            onChange={(e) => setTicker(e.target.value.toUpperCase())}
            disabled={isDeployed}
            className="w-full rounded-lg px-3 py-2 text-white text-sm font-['Fira_Code'] focus:outline-none disabled:opacity-40"
            style={inputStyle}
          />
        </div>

        {/* Interval */}
        <div style={{ width: '100px' }}>
          <label className="block text-[10px] text-gray-500 mb-1 font-['Fira_Code'] uppercase tracking-wider">Interval (s)</label>
          <input
            type="number"
            value={interval}
            min={5}
            onChange={(e) => setInterval_(Math.max(5, parseInt(e.target.value) || 60))}
            disabled={isDeployed}
            className="w-full rounded-lg px-3 py-2 text-white text-sm font-['Fira_Code'] focus:outline-none disabled:opacity-40"
            style={inputStyle}
          />
        </div>

        {/* Mode */}
        <div style={{ width: '110px' }}>
          <label className="block text-[10px] text-gray-500 mb-1 font-['Fira_Code'] uppercase tracking-wider">Mode</label>
          <select
            value={execMode}
            onChange={(e) => setExecMode(e.target.value as 'paper' | 'livesim' | 'live')}
            disabled={isDeployed}
            className="w-full rounded-lg px-3 py-2 text-white text-sm font-['Fira_Code'] focus:outline-none disabled:opacity-40"
            style={inputStyle}
          >
            <option value="paper">Paper</option>
            <option value="livesim">Live Sim</option>
            <option value="live">Live</option>
          </select>
        </div>

        {/* Timeframe */}
        <div style={{ width: '80px' }}>
          <label className="block text-[10px] text-gray-500 mb-1 font-['Fira_Code'] uppercase tracking-wider">TF</label>
          <select
            value={timeframe}
            onChange={(e) => setTimeframe(e.target.value)}
            disabled={isDeployed}
            className="w-full rounded-lg px-3 py-2 text-white text-sm font-['Fira_Code'] focus:outline-none disabled:opacity-40"
            style={inputStyle}
          >
            <option value="1m">1m</option>
            <option value="5m">5m</option>
            <option value="15m">15m</option>
            <option value="1h">1h</option>
            <option value="1d">1d</option>
          </select>
        </div>

        {/* Deploy / Stop button */}
        {!isDeployed ? (
          <button
            onClick={deploy}
            disabled={deploying}
            className="flex items-center gap-2 px-5 py-2 rounded-lg font-medium text-sm cursor-pointer transition-all font-['Fira_Code'] disabled:opacity-40"
            style={{
              background: 'rgba(139, 92, 246, 0.12)',
              border: '1px solid rgba(139, 92, 246, 0.4)',
              color: '#8B5CF6',
              boxShadow: '0 0 15px rgba(139, 92, 246, 0.1)',
            }}
          >
            {deploying ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
            Deploy
          </button>
        ) : (
          <button
            onClick={stopDeploy}
            disabled={deploying}
            className="flex items-center gap-2 px-5 py-2 rounded-lg font-medium text-sm cursor-pointer transition-all font-['Fira_Code'] disabled:opacity-40"
            style={{
              background: 'rgba(239, 68, 68, 0.12)',
              border: '1px solid rgba(239, 68, 68, 0.4)',
              color: '#EF4444',
              boxShadow: '0 0 15px rgba(239, 68, 68, 0.1)',
            }}
          >
            {deploying ? <Loader2 className="w-4 h-4 animate-spin" /> : <Square className="w-4 h-4" />}
            Stop
          </button>
        )}
      </div>
    </motion.div>
  );
}

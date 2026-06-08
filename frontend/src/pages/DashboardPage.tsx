import { useEffect, useState, useRef, useCallback } from 'react';
import { TrendingUp, TrendingDown, Activity, DollarSign, Zap, Clock, Target, ArrowUpRight } from 'lucide-react';
import { motion } from 'framer-motion';
import api from '../api/client';
import { usePipelineStore } from '../store/pipelineStore';
import { useExecutionStore } from '../store/executionStore';
import { AlertFeed } from '../components/common/AlertFeed';
import { ErrorBanner } from '../components/common/ErrorBanner';

/* ─── 3D Tilt Card ──────────────────────────────────────────────── */
function TiltCard({
  children,
  className = '',
  glowColor = 'rgba(34, 197, 94, 0.15)',
}: {
  children: React.ReactNode;
  className?: string;
  glowColor?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);

  const handleMouseMove = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width - 0.5;
    const y = (e.clientY - rect.top) / rect.height - 0.5;
    el.style.transform = `perspective(800px) rotateX(${y * -6}deg) rotateY(${x * 6}deg) translateY(-2px)`;
    el.style.boxShadow = `0 8px 30px ${glowColor}, 0 0 40px ${glowColor}`;
  }, [glowColor]);

  const handleMouseLeave = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    el.style.transform = 'perspective(800px) rotateX(0deg) rotateY(0deg) translateY(0px)';
    el.style.boxShadow = '';
  }, []);

  return (
    <div
      ref={ref}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      className={`rounded-xl p-6 transition-all duration-300 ease-out cursor-default ${className}`}
      style={{
        background: 'linear-gradient(135deg, #0F172A, #000000)',
        border: '1px solid rgba(255, 255, 255, 0.08)',
        transformStyle: 'preserve-3d',
      }}
    >
      {children}
    </div>
  );
}

/* ─── Animated Counter ──────────────────────────────────────────── */
function AnimatedNumber({ value, prefix = '', suffix = '' }: { value: number; prefix?: string; suffix?: string }) {
  const [display, setDisplay] = useState(0);

  useEffect(() => {
    const duration = 800;
    const start = performance.now();
    const startVal = display;

    function tick(now: number) {
      const elapsed = now - start;
      const progress = Math.min(elapsed / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(startVal + (value - startVal) * eased);
      if (progress < 1) requestAnimationFrame(tick);
    }

    requestAnimationFrame(tick);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  return (
    <span>
      {prefix}{display.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}{suffix}
    </span>
  );
}

/* ─── Win Rate Ring ─────────────────────────────────────────────── */
function WinRateRing({ rate }: { rate: number }) {
  const circumference = 2 * Math.PI * 36;
  const offset = circumference - (rate / 100) * circumference;

  return (
    <svg width="88" height="88" className="transform -rotate-90">
      <defs>
        <linearGradient id="ring-gradient" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#22C55E" />
          <stop offset="100%" stopColor="#06B6D4" />
        </linearGradient>
      </defs>
      <circle cx="44" cy="44" r="36" fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="6" />
      <circle
        cx="44" cy="44" r="36" fill="none"
        stroke="url(#ring-gradient)"
        strokeWidth="6"
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={offset}
        style={{
          transition: 'stroke-dashoffset 1s ease-out',
          filter: 'drop-shadow(0 0 6px rgba(34, 197, 94, 0.5))',
        }}
      />
    </svg>
  );
}

/* ─── Main Dashboard ────────────────────────────────────────────── */
const stagger = {
  hidden: {},
  show: {
    transition: {
      staggerChildren: 0.08,
    },
  },
};

const fadeUp = {
  hidden: { opacity: 0, y: 20 },
  show: { opacity: 1, y: 0, transition: { duration: 0.5 } },
};

export function DashboardPage() {
  const { modules, loadCheckpoints } = usePipelineStore();
  const { positions, orders } = useExecutionStore();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.get('/checkpoints').then((res) => {
      loadCheckpoints(res.data.modules);
    }).catch(() => {
      setError('Failed to load pipeline status. Is the backend running?');
    }).finally(() => setLoading(false));
  }, [loadCheckpoints]);

  if (loading) {
    return (
      <div className="space-y-6">
        <h1 className="text-3xl font-bold text-white font-['Fira_Code']">Command Center</h1>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1,2,3,4].map(i => <div key={i} className="skeleton h-36 rounded-xl" />)}
        </div>
        <div className="skeleton h-64 rounded-xl" />
      </div>
    );
  }

  const portfolioValue = positions.reduce((sum, p) => sum + (p.quantity * (p.current_price || 0)), 0);
  const totalPnL = positions.reduce((sum, p) => sum + (p.unrealized_pnl || 0), 0);
  const activeStrategies = Object.values(modules).filter(m => m.status === 'success' || m.status === 'running').length;
  const totalModules = Object.values(modules).length;
  const winRate = totalModules > 0 ? Math.round((activeStrategies / totalModules) * 100) : 0;
  const recentTrades = orders.slice(0, 5);

  return (
    <div
      className="space-y-6 relative"
      style={{
        background: 'radial-gradient(ellipse at 20% 0%, rgba(34, 197, 94, 0.04) 0%, transparent 50%), radial-gradient(ellipse at 80% 100%, rgba(6, 182, 212, 0.03) 0%, transparent 50%)',
        backgroundSize: '200% 200%',
        animation: 'gradient-mesh 20s ease infinite',
      }}
    >
      <motion.div initial="hidden" animate="show" variants={stagger} className="space-y-6">
        {/* Header */}
        <motion.div variants={fadeUp} className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold font-['Fira_Code'] text-gradient-green">
              Command Center
            </h1>
            <p className="text-gray-500 text-sm mt-1">Real-time overview of your trading operations</p>
          </div>
          <div className="flex items-center gap-2 text-xs text-gray-600 glass rounded-lg px-3 py-2">
            <Clock className="w-3.5 h-3.5" />
            <span className="font-['Fira_Code']">{new Date().toLocaleString()}</span>
          </div>
        </motion.div>

        <ErrorBanner message={error} onDismiss={() => setError(null)} />

        {/* Widget Cards — 3D Tilt */}
        <motion.div variants={fadeUp} className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Portfolio Value */}
          <TiltCard glowColor="rgba(34, 197, 94, 0.15)">
            <div className="flex items-start justify-between mb-4">
              <div
                className="p-2.5 rounded-lg"
                style={{
                  background: 'rgba(34, 197, 94, 0.1)',
                  boxShadow: '0 0 20px rgba(34, 197, 94, 0.15)',
                }}
              >
                <DollarSign className="w-5 h-5 text-[#22C55E]" />
              </div>
              <span className="text-[10px] text-gray-500 uppercase tracking-[0.15em] font-['Fira_Code']">Portfolio</span>
            </div>
            <div className="space-y-1">
              <h3 className="text-2xl font-bold font-['Fira_Code'] text-gradient-green">
                <AnimatedNumber value={portfolioValue} prefix="$" />
              </h3>
              <p className="text-xs text-gray-500">Total Value</p>
            </div>
          </TiltCard>

          {/* Daily P&L */}
          <TiltCard glowColor={totalPnL >= 0 ? 'rgba(34, 197, 94, 0.15)' : 'rgba(239, 68, 68, 0.15)'}>
            <div className="flex items-start justify-between mb-4">
              <div
                className="p-2.5 rounded-lg"
                style={{
                  background: totalPnL >= 0 ? 'rgba(34, 197, 94, 0.1)' : 'rgba(239, 68, 68, 0.1)',
                  boxShadow: totalPnL >= 0
                    ? '0 0 20px rgba(34, 197, 94, 0.15)'
                    : '0 0 20px rgba(239, 68, 68, 0.15)',
                }}
              >
                {totalPnL >= 0
                  ? <TrendingUp className="w-5 h-5 text-[#22C55E]" />
                  : <TrendingDown className="w-5 h-5 text-[#EF4444]" />
                }
              </div>
              <span className="text-[10px] text-gray-500 uppercase tracking-[0.15em] font-['Fira_Code']">Daily P&L</span>
            </div>
            <div className="space-y-1">
              <h3
                className="text-2xl font-bold font-['Fira_Code']"
                style={{
                  color: totalPnL >= 0 ? '#22C55E' : '#EF4444',
                  textShadow: totalPnL >= 0
                    ? '0 0 20px rgba(34, 197, 94, 0.4)'
                    : '0 0 20px rgba(239, 68, 68, 0.4)',
                }}
              >
                {totalPnL >= 0 ? '+' : ''}<AnimatedNumber value={totalPnL} prefix="$" />
              </h3>
              <p className="text-xs text-gray-500">Unrealized</p>
            </div>
          </TiltCard>

          {/* Active Strategies */}
          <TiltCard glowColor="rgba(6, 182, 212, 0.15)">
            <div className="flex items-start justify-between mb-4">
              <div
                className="p-2.5 rounded-lg"
                style={{
                  background: 'rgba(6, 182, 212, 0.1)',
                  boxShadow: '0 0 20px rgba(6, 182, 212, 0.15)',
                }}
              >
                <Activity className="w-5 h-5 text-[#06B6D4]" />
              </div>
              <span className="text-[10px] text-gray-500 uppercase tracking-[0.15em] font-['Fira_Code']">Strategies</span>
            </div>
            <div className="space-y-2">
              <h3 className="text-2xl font-bold text-white font-['Fira_Code']">{activeStrategies}</h3>
              <div className="flex gap-1.5">
                {Object.values(modules).map((m, i) => (
                  <div
                    key={i}
                    className="w-2 h-2 rounded-full"
                    style={{
                      background: m.status === 'success' || m.status === 'running' ? '#06B6D4' : 'rgba(255,255,255,0.1)',
                      boxShadow: m.status === 'success' || m.status === 'running' ? '0 0 8px rgba(6, 182, 212, 0.6)' : 'none',
                      animation: m.status === 'running' ? 'pulse-glow 2s ease-in-out infinite' : 'none',
                      color: '#06B6D4',
                    }}
                  />
                ))}
              </div>
            </div>
          </TiltCard>

          {/* Win Rate */}
          <TiltCard glowColor="rgba(139, 92, 246, 0.15)">
            <div className="flex items-start justify-between mb-2">
              <div
                className="p-2.5 rounded-lg"
                style={{
                  background: 'rgba(139, 92, 246, 0.1)',
                  boxShadow: '0 0 20px rgba(139, 92, 246, 0.15)',
                }}
              >
                <Target className="w-5 h-5 text-[#8B5CF6]" />
              </div>
              <span className="text-[10px] text-gray-500 uppercase tracking-[0.15em] font-['Fira_Code']">Win Rate</span>
            </div>
            <div className="flex items-center gap-3">
              <WinRateRing rate={winRate} />
              <div>
                <h3 className="text-2xl font-bold text-white font-['Fira_Code']">{winRate}%</h3>
                <p className="text-xs text-gray-500">Pipeline</p>
              </div>
            </div>
          </TiltCard>
        </motion.div>

        {/* Quick Actions */}
        <motion.div variants={fadeUp} className="flex gap-3 flex-wrap">
          {[
            { label: 'Run Backtest', icon: Zap, color: '#22C55E' },
            { label: 'New Strategy', icon: ArrowUpRight, color: '#06B6D4' },
            { label: 'View Analytics', icon: TrendingUp, color: '#8B5CF6' },
          ].map((action) => (
            <button
              key={action.label}
              className="glass flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm text-gray-300 hover:text-white transition-all duration-200 cursor-pointer group"
              style={{
                borderColor: 'rgba(255,255,255,0.06)',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.boxShadow = `0 0 20px ${action.color}33`;
                e.currentTarget.style.borderColor = `${action.color}40`;
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.boxShadow = '';
                e.currentTarget.style.borderColor = 'rgba(255,255,255,0.06)';
              }}
            >
              <action.icon className="w-4 h-4" style={{ color: action.color }} />
              <span>{action.label}</span>
            </button>
          ))}
        </motion.div>

        {/* Recent Trades Table */}
        <motion.div
          variants={fadeUp}
          className="rounded-xl p-6"
          style={{
            background: 'rgba(0, 0, 0, 0.4)',
            border: '1px solid rgba(255, 255, 255, 0.05)',
            backdropFilter: 'blur(8px)',
          }}
        >
          <h2 className="text-lg font-bold text-white mb-4 font-['Fira_Code'] flex items-center gap-2">
            Recent Trades
            <div
              className="w-2 h-2 rounded-full"
              style={{
                background: '#22C55E',
                boxShadow: '0 0 8px rgba(34, 197, 94, 0.6)',
                animation: 'pulse-glow 2s ease-in-out infinite',
                color: '#22C55E',
              }}
            />
          </h2>
          {recentTrades.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-gray-500 text-[10px] uppercase tracking-[0.15em] font-['Fira_Code']" style={{ borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
                    <th className="text-left py-3 font-medium">Symbol</th>
                    <th className="text-left py-3 font-medium">Side</th>
                    <th className="text-right py-3 font-medium">Quantity</th>
                    <th className="text-right py-3 font-medium">Price</th>
                    <th className="text-left py-3 font-medium">Time</th>
                  </tr>
                </thead>
                <tbody>
                  {recentTrades.map((trade, idx) => (
                    <tr
                      key={idx}
                      className="transition-colors hover:bg-white/[0.02]"
                      style={{ borderBottom: '1px solid rgba(255,255,255,0.03)' }}
                    >
                      <td className="py-3 font-['Fira_Code'] text-white">{trade.ticker}</td>
                      <td className="py-3">
                        <span
                          className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold uppercase"
                          style={{
                            background: trade.side === 'buy' ? 'rgba(34, 197, 94, 0.15)' : 'rgba(239, 68, 68, 0.15)',
                            color: trade.side === 'buy' ? '#22C55E' : '#EF4444',
                            boxShadow: trade.side === 'buy'
                              ? '0 0 8px rgba(34, 197, 94, 0.1)'
                              : '0 0 8px rgba(239, 68, 68, 0.1)',
                          }}
                        >
                          {trade.side.toUpperCase()}
                        </span>
                      </td>
                      <td className="py-3 text-right font-['Fira_Code'] text-gray-300">{trade.quantity}</td>
                      <td className="py-3 text-right font-['Fira_Code'] text-gray-300">${(trade.price || 0).toFixed(2)}</td>
                      <td className="py-3 text-gray-500 text-xs">{new Date(trade.timestamp).toLocaleTimeString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="text-center py-12 text-gray-600">
              <Zap className="w-8 h-8 mx-auto mb-3 opacity-30" />
              <p className="text-sm">No recent trades</p>
              <p className="text-xs text-gray-700 mt-1">Trades will appear here when strategies execute</p>
            </div>
          )}
        </motion.div>

        {/* Alert Feed */}
        <motion.div variants={fadeUp}>
          <AlertFeed />
        </motion.div>
      </motion.div>
    </div>
  );
}

import { useState, useEffect, useCallback } from 'react';
import { motion } from 'framer-motion';
import {
  Activity, Bell, AlertCircle, Loader2,
  Wallet, TrendingUp, Plug,
  RefreshCw, Save, Key, Trash2, CheckCircle2,
} from 'lucide-react';
import { useNotificationStore } from '../store/notificationStore';
import api from '../api/client';

/* ── Types ── */
interface AccountCategory {
  category: 'paper' | 'livesim' | 'live';
  label: string;
  account_name: string;
  simulated: boolean;
  connected: boolean;
  balance: number | null;
}

interface AccountsResponse {
  categories: AccountCategory[];
  active_account_id: number | null;
  configured: {
    paper: string;
    livesim: number | null;
    live: number | null;
  };
}

interface BrokerStatus {
  robinhood: { configured: boolean; username_hint: string };
  projectx: { configured: boolean; username_hint: string };
}

/* ── Style constants ── */
const CATEGORY_META = {
  paper: { color: '#22C55E', description: 'TradingView webhook paper account', label: 'Paper (TradingView)' },
  livesim: { color: '#F59E0B', description: 'TopStepX PRAC-V2 practice account', label: 'Sim (PRAC-V2)' },
  live: { color: '#EF4444', description: 'TopStepX EXPRESS-V2 funded account', label: 'Live (EXPRESS-V2)' },
} as const;

const fadeUp = {
  hidden: { opacity: 0, y: 20 },
  visible: (i: number) => ({
    opacity: 1,
    y: 0,
    transition: { delay: i * 0.1, duration: 0.5, ease: [0.22, 1, 0.36, 1] },
  }),
};

export function AccountHubPage() {
  const [categories, setCategories] = useState<AccountCategory[]>([]);
  const [loadingCategories, setLoadingCategories] = useState(false);
  const [connecting, setConnecting] = useState<string | null>(null);
  const [connectError, setConnectError] = useState<Record<string, string>>({});

  const [brokerStatus, setBrokerStatus] = useState<BrokerStatus>({
    robinhood: { configured: false, username_hint: '' },
    projectx: { configured: false, username_hint: '' },
  });
  const [configuring, setConfiguring] = useState<'robinhood' | 'projectx' | null>(null);
  const [credForm, setCredForm] = useState({ username: '', password: '', mfa_code: '', api_key: '' });
  const [savingCreds, setSavingCreds] = useState(false);

  const [activityData, setActivityData] = useState({ orders: 0, positions: 0, trades: 0 });
  const notifications = useNotificationStore((s) => s.notifications).slice(0, 5);

  /* ── Fetch account categories from backend ── */
  const fetchCategories = useCallback(async () => {
    setLoadingCategories(true);
    try {
      const res = await api.get<AccountsResponse>('/execution/accounts');
      setCategories(res.data.categories ?? []);
    } catch {
      // Backend may not be running — show empty defaults
      setCategories([
        { category: 'paper', label: 'Paper (TradingView)', account_name: 'TradingView-Paper', simulated: true, connected: false, balance: null },
        { category: 'livesim', label: 'Sim (PRAC-V2)', account_name: 'PRAC-V2', simulated: true, connected: false, balance: null },
        { category: 'live', label: 'Live (EXPRESS-V2)', account_name: 'EXPRESS-V2', simulated: false, connected: false, balance: null },
      ]);
    } finally {
      setLoadingCategories(false);
    }
  }, []);

  /* ── Fetch broker credential status ── */
  const refreshBrokerStatus = useCallback(async () => {
    try {
      const res = await api.get('/settings/broker/status');
      const data = res.data;
      if (data.brokers) {
        setBrokerStatus({
          robinhood: data.brokers.robinhood ?? { configured: false, username_hint: '' },
          projectx: data.brokers.projectx ?? { configured: false, username_hint: '' },
        });
      }
    } catch { /* ignore */ }
  }, []);

  useEffect(() => {
    fetchCategories();
    refreshBrokerStatus();
  }, [fetchCategories, refreshBrokerStatus]);

  /* ── Poll activity monitor ── */
  useEffect(() => {
    const fetchActivity = async () => {
      try {
        const [posRes, ordRes] = await Promise.all([
          api.get('/execution/positions').catch(() => ({ data: [] })),
          api.get('/execution/orders').catch(() => ({ data: [] })),
        ]);
        setActivityData({
          positions: posRes.data.length,
          orders: ordRes.data.filter((o: { status: string }) => o.status === 'open' || o.status === 'pending').length,
          trades: ordRes.data.length,
        });
      } catch { /* ignore */ }
    };
    fetchActivity();
    const id = setInterval(fetchActivity, 10000);
    return () => clearInterval(id);
  }, []);

  /* ── Connect to a category ── */
  const connectCategory = useCallback(async (category: 'paper' | 'livesim' | 'live') => {
    if (connecting) return;
    setConnecting(category);
    setConnectError((prev) => ({ ...prev, [category]: '' }));

    try {
      let payload: Record<string, unknown>;
      if (category === 'paper') {
        payload = { broker_type: 'tradingview', paper_mode: true };
      } else if (category === 'livesim') {
        if (!brokerStatus.projectx.configured) {
          setConnectError((prev) => ({ ...prev, [category]: 'Configure ProjectX credentials first.' }));
          setConnecting(null);
          return;
        }
        payload = { broker_type: 'projectx', paper_mode: false, prefer_simulated: true };
      } else {
        if (!brokerStatus.projectx.configured) {
          setConnectError((prev) => ({ ...prev, [category]: 'Configure ProjectX credentials first.' }));
          setConnecting(null);
          return;
        }
        payload = { broker_type: 'projectx', paper_mode: false, prefer_simulated: false };
      }

      const res = await api.post('/execution/connect', payload);
      if (res.data.status === 'error') {
        setConnectError((prev) => ({ ...prev, [category]: res.data.message || 'Connection failed' }));
      }
      await fetchCategories();
    } catch (err: unknown) {
      const detail = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail;
      setConnectError((prev) => ({ ...prev, [category]: detail || 'Connection failed' }));
    } finally {
      setConnecting(null);
    }
  }, [connecting, brokerStatus, fetchCategories]);

  /* ── Save credentials ── */
  const saveBrokerCreds = useCallback(async () => {
    if (!configuring) return;
    setSavingCreds(true);
    try {
      await api.put('/settings/broker', {
        broker_type: configuring,
        username: credForm.username,
        password: configuring === 'robinhood' ? credForm.password : '',
        mfa_code: configuring === 'robinhood' ? credForm.mfa_code : '',
        api_key: configuring === 'projectx' ? credForm.api_key : '',
      });
      await refreshBrokerStatus();
      setConfiguring(null);
      setCredForm({ username: '', password: '', mfa_code: '', api_key: '' });
    } catch { /* ignore */ }
    setSavingCreds(false);
  }, [configuring, credForm, refreshBrokerStatus]);

  const clearBrokerCreds = useCallback(async (brokerType: 'robinhood' | 'projectx') => {
    try {
      await api.delete(`/settings/broker/${brokerType}`);
      setBrokerStatus((prev) => ({
        ...prev,
        [brokerType]: { configured: false, username_hint: '' },
      }));
    } catch { /* ignore */ }
  }, []);

  return (
    <div className="h-[calc(100vh-6rem)] space-y-4 animate-[fadeIn_0.4s_ease-out]">
      {/* ── Header ── */}
      <motion.div variants={fadeUp} initial="hidden" animate="visible" custom={0}>
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold font-['Fira_Code'] text-gradient-green">Account Hub</h1>
            <p className="text-gray-400 text-sm mt-1">Mission control for your trading accounts</p>
          </div>
          <button
            onClick={fetchCategories}
            disabled={loadingCategories}
            className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-['Fira_Code'] cursor-pointer transition-all disabled:opacity-40"
            style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', color: '#9CA3AF' }}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingCategories ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </motion.div>

      {/* ── Three Account Category Cards ── */}
      <motion.div variants={fadeUp} initial="hidden" animate="visible" custom={1}>
        <div className="grid grid-cols-3 gap-4">
          {(categories.length > 0
            ? categories
            : [
                { category: 'paper' as const, label: 'Paper (TradingView)', account_name: 'TradingView-Paper', simulated: true, connected: false, balance: null },
                { category: 'livesim' as const, label: 'Sim (PRAC-V2)', account_name: 'PRAC-V2', simulated: true, connected: false, balance: null },
                { category: 'live' as const, label: 'Live (EXPRESS-V2)', account_name: 'EXPRESS-V2', simulated: false, connected: false, balance: null },
              ]
          ).map((cat) => {
            const meta = CATEGORY_META[cat.category];
            const isConnecting = connecting === cat.category;
            const error = connectError[cat.category];

            return (
              <motion.div
                key={cat.category}
                className="glass rounded-xl p-5 flex flex-col gap-4"
                style={{ borderLeft: `3px solid ${meta.color}40` }}
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: cat.category === 'paper' ? 0 : cat.category === 'livesim' ? 0.1 : 0.2 }}
              >
                {/* Card header */}
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Wallet className="w-4 h-4 text-gray-400" />
                    <span className="text-sm font-bold font-['Fira_Code'] text-white">{meta.label}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <div
                      className="w-2 h-2 rounded-full"
                      style={{
                        background: cat.connected ? '#22C55E' : '#374151',
                        boxShadow: cat.connected ? '0 0 6px #22C55E' : 'none',
                      }}
                    />
                    <span className="text-[10px] font-['Fira_Code']" style={{ color: cat.connected ? '#22C55E' : '#6B7280' }}>
                      {cat.connected ? 'ONLINE' : 'OFFLINE'}
                    </span>
                  </div>
                </div>

                {/* Account name */}
                <div
                  className="px-3 py-2 rounded-lg"
                  style={{ background: `${meta.color}08`, border: `1px solid ${meta.color}20` }}
                >
                  <p className="text-[10px] text-gray-500 font-['Fira_Code'] uppercase tracking-wider mb-0.5">Account</p>
                  <p className="text-sm font-bold font-['Fira_Code']" style={{ color: meta.color }}>
                    {cat.account_name}
                  </p>
                  <p className="text-[10px] text-gray-600 mt-0.5">{meta.description}</p>
                </div>

                {/* Balance */}
                {cat.connected && cat.balance !== null && (
                  <div className="px-3 py-2 rounded-lg" style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.06)' }}>
                    <div className="flex items-center gap-1.5 mb-1">
                      <TrendingUp className="w-3.5 h-3.5 text-gray-400" />
                      <span className="text-[10px] text-gray-400 uppercase tracking-wider font-['Fira_Code']">Balance</span>
                    </div>
                    <span className="text-xl font-bold text-white font-['Fira_Code']">
                      ${cat.balance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </span>
                  </div>
                )}

                {/* Mode badge */}
                <div className="flex items-center gap-2">
                  <span
                    className="text-[10px] font-['Fira_Code'] px-2 py-0.5 rounded-full uppercase tracking-wider"
                    style={{
                      background: cat.simulated ? 'rgba(245, 158, 11, 0.1)' : 'rgba(239, 68, 68, 0.1)',
                      border: cat.simulated ? '1px solid rgba(245, 158, 11, 0.3)' : '1px solid rgba(239, 68, 68, 0.3)',
                      color: cat.simulated ? '#F59E0B' : '#EF4444',
                    }}
                  >
                    {cat.simulated ? 'Simulated' : 'Live'}
                  </span>
                  {cat.category !== 'paper' && (
                    <span className="text-[10px] text-gray-500 font-['Fira_Code']">via ProjectX API</span>
                  )}
                </div>

                {/* Error */}
                {error && (
                  <div
                    className="flex items-start gap-2 p-3 rounded-lg text-xs"
                    style={{ background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.25)', color: '#FCA5A5' }}
                  >
                    <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" style={{ color: '#EF4444' }} />
                    <span className="font-['Fira_Code']">{error}</span>
                  </div>
                )}

                {/* Connect button */}
                <button
                  onClick={() => connectCategory(cat.category)}
                  disabled={!!connecting || cat.connected}
                  className="w-full py-2.5 rounded-lg font-medium text-sm cursor-pointer transition-all flex items-center justify-center gap-2 font-['Fira_Code'] disabled:opacity-40"
                  style={{
                    background: cat.connected ? `${meta.color}10` : `${meta.color}15`,
                    border: `1px solid ${meta.color}${cat.connected ? '30' : '50'}`,
                    color: meta.color,
                  }}
                >
                  {isConnecting ? (
                    <><Loader2 className="w-4 h-4 animate-spin" /> Connecting...</>
                  ) : cat.connected ? (
                    <><CheckCircle2 className="w-4 h-4" /> Connected</>
                  ) : (
                    <><Plug className="w-4 h-4" /> Connect</>
                  )}
                </button>
              </motion.div>
            );
          })}
        </div>
      </motion.div>

      {/* ── ProjectX Credential Configuration ── */}
      <motion.div variants={fadeUp} initial="hidden" animate="visible" custom={2}>
        <div className="glass rounded-xl p-5">
          <div className="flex items-center gap-2 mb-4">
            <Key className="w-4 h-4 text-gray-400" />
            <h3 className="text-sm font-bold text-white font-['Fira_Code']">TopStepX / ProjectX Credentials</h3>
            <span
              className="ml-auto text-[10px] px-2 py-0.5 rounded-full font-['Fira_Code']"
              style={{
                background: brokerStatus.projectx.configured ? 'rgba(34,197,94,0.1)' : 'rgba(255,255,255,0.05)',
                border: brokerStatus.projectx.configured ? '1px solid rgba(34,197,94,0.3)' : '1px solid rgba(255,255,255,0.08)',
                color: brokerStatus.projectx.configured ? '#22C55E' : '#6B7280',
              }}
            >
              {brokerStatus.projectx.configured ? `Configured (${brokerStatus.projectx.username_hint})` : 'Not configured'}
            </span>
          </div>

          {configuring === 'projectx' ? (
            <div className="space-y-3">
              <input
                type="text"
                placeholder="Username"
                value={credForm.username}
                onChange={(e) => setCredForm((f) => ({ ...f, username: e.target.value }))}
                className="w-full rounded-lg px-3 py-2 text-white text-sm font-['Fira_Code'] focus:outline-none"
                style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)' }}
              />
              <input
                type="password"
                placeholder="API Key"
                value={credForm.api_key}
                onChange={(e) => setCredForm((f) => ({ ...f, api_key: e.target.value }))}
                className="w-full rounded-lg px-3 py-2 text-white text-sm font-['Fira_Code'] focus:outline-none"
                style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)' }}
              />
              <div className="flex gap-2">
                <button
                  onClick={saveBrokerCreds}
                  disabled={savingCreds || !credForm.username}
                  className="flex-1 px-3 py-2 rounded-lg text-sm cursor-pointer flex items-center justify-center gap-2 font-['Fira_Code'] disabled:opacity-40"
                  style={{ background: 'rgba(34,197,94,0.1)', border: '1px solid rgba(34,197,94,0.3)', color: '#22C55E' }}
                >
                  <Save className="w-3.5 h-3.5" />
                  {savingCreds ? 'Saving...' : 'Save'}
                </button>
                <button
                  onClick={() => { setConfiguring(null); setCredForm({ username: '', password: '', mfa_code: '', api_key: '' }); }}
                  className="px-3 py-2 rounded-lg text-sm cursor-pointer font-['Fira_Code'] text-gray-400 hover:text-white"
                  style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)' }}
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-3">
              <button
                onClick={() => setConfiguring('projectx')}
                className="flex items-center gap-2 px-4 py-2 rounded-lg text-sm cursor-pointer font-['Fira_Code'] transition-all"
                style={{ background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.25)', color: '#EF4444' }}
              >
                <Key className="w-3.5 h-3.5" />
                {brokerStatus.projectx.configured ? 'Reconfigure' : 'Configure'}
              </button>
              {brokerStatus.projectx.configured && (
                <button
                  onClick={() => clearBrokerCreds('projectx')}
                  className="flex items-center gap-1.5 text-xs text-gray-500 hover:text-red-400 transition-colors cursor-pointer font-['Fira_Code']"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Clear credentials
                </button>
              )}
              <p className="text-xs text-gray-600 font-['Fira_Code'] ml-auto">
                Required for Sim (PRAC-V2) and Live (EXPRESS-V2) connections
              </p>
            </div>
          )}
        </div>
      </motion.div>

      {/* ── Activity Monitor + Notifications ── */}
      <div className="grid grid-cols-2 gap-4" style={{ flex: 1 }}>
        <motion.div
          className="glass rounded-xl p-6"
          style={{ borderLeft: '3px solid rgba(6, 182, 212, 0.4)' }}
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.3, duration: 0.5 }}
        >
          <div className="flex items-center gap-2 mb-5">
            <Activity className="w-5 h-5" style={{ color: '#06B6D4' }} />
            <h3 className="text-lg font-bold text-white font-['Fira_Code']">Activity Monitor</h3>
          </div>
          <div className="space-y-2 text-sm">
            {[
              { label: 'Active Orders', value: String(activityData.orders) },
              { label: 'Open Positions', value: String(activityData.positions) },
              { label: "Today's Trades", value: String(activityData.trades) },
            ].map((row) => (
              <div
                key={row.label}
                className="flex items-center justify-between p-3 rounded-lg"
                style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.04)' }}
              >
                <span className="text-gray-400">{row.label}</span>
                <span className="text-white font-['Fira_Code'] font-bold">{row.value}</span>
              </div>
            ))}
          </div>
        </motion.div>

        <motion.div
          className="glass rounded-xl p-6"
          style={{ borderLeft: '3px solid rgba(139, 92, 246, 0.4)' }}
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.4, duration: 0.5 }}
        >
          <div className="flex items-center gap-2 mb-5">
            <Bell className="w-5 h-5" style={{ color: '#8B5CF6' }} />
            <h3 className="text-lg font-bold text-white font-['Fira_Code']">Notifications</h3>
          </div>
          <div className="space-y-2 max-h-[calc(100%-3rem)] overflow-y-auto">
            {notifications.length > 0 ? (
              notifications.map((notif, i) => {
                const borderColor = notif.type === 'error'
                  ? 'rgba(239, 68, 68, 0.5)'
                  : notif.type === 'warning'
                    ? 'rgba(245, 158, 11, 0.5)'
                    : 'rgba(34, 197, 94, 0.5)';
                return (
                  <div
                    key={i}
                    className="p-3 rounded-lg"
                    style={{
                      background: 'rgba(255,255,255,0.02)',
                      border: '1px solid rgba(255,255,255,0.04)',
                      borderLeft: `3px solid ${borderColor}`,
                    }}
                  >
                    <div className="flex items-start gap-2">
                      <div
                        className="status-orb mt-1"
                        style={{ color: borderColor, background: borderColor, width: '8px', height: '8px' }}
                      />
                      <div className="flex-1 min-w-0">
                        <p className="text-xs text-gray-500 font-['Fira_Code']">{new Date(notif.timestamp).toLocaleTimeString()}</p>
                        <p className="text-sm text-white truncate">{notif.message}</p>
                      </div>
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="text-center py-8 text-gray-600 text-sm font-['Fira_Code']">No notifications</div>
            )}
          </div>
        </motion.div>
      </div>
    </div>
  );
}


import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Settings, Sliders, Tag, Bell, Key,
  Database, Save, Check, Globe, Shield,
} from 'lucide-react';
import api from '../api/client';
import { ErrorBanner } from '../components/common/ErrorBanner';

// ---------- Types ----------

interface PipelineConfig {
  trend: boolean;
  volatility_basic: boolean;
  volatility_adv: boolean;
  volatility_shape: boolean;
  structure_basic: boolean;
  structure_adv: boolean;
  seasonality: boolean;
  regimes: boolean;
  hmm: boolean;
  clustering: boolean;
  clustering_adv: boolean;
  chaos: boolean;
  fractals: boolean;
  normalize: boolean;
  normalization_method: string;
}

interface LabelConfig {
  method: string;
  horizon_seconds: number;
  horizon_bars: number;
  pt_sl: number[];
  min_ret: number;
}

interface NotificationConfig {
  trade_alerts: boolean;
  signal_alerts: boolean;
  error_alerts: boolean;
  drift_alerts: boolean;
  system_alerts: boolean;
  email_enabled: boolean;
  email_address: string;
  quiet_hours_start: string;
  quiet_hours_end: string;
}

interface GeneralSettings {
  default_ticker: string;
  default_interval_seconds: number;
  default_initial_capital: number;
  theme: string;
  timezone: string;
  auto_connect_broker: boolean;
  default_broker: string;
}

interface DataFile {
  filename: string;
  path: string;
  size_mb: number;
}

// ---------- Labels ----------

const TOGGLE_LABELS: Record<string, string> = {
  trend: 'Trend (SMAs, EMAs, WMAs, HMAs)',
  volatility_basic: 'Volatility Basic (Parkinson, GK)',
  volatility_adv: 'Volatility Advanced (EWMA, Hurst)',
  volatility_shape: 'Volatility Shape (skew, kurtosis)',
  structure_basic: 'Market Structure Basic',
  structure_adv: 'Market Structure Advanced',
  seasonality: 'Seasonality (day, hour, calendar)',
  regimes: 'Deterministic Regimes',
  hmm: 'HMM States (slow)',
  clustering: 'Clustering Basic',
  clustering_adv: 'Clustering Advanced',
  chaos: 'Chaos & Complexity',
  fractals: 'Fractals',
  normalize: 'Normalization',
};

const LABEL_METHODS = [
  'triple_barrier', 'meta', 'trend', 'trend_vol',
  'trend_regime', 'trend_hmm', 'trend_cluster',
];

const NOTIF_TOGGLE_LABELS: Record<string, string> = {
  trade_alerts: 'Trade execution alerts',
  signal_alerts: 'New signal alerts',
  error_alerts: 'Error and failure alerts',
  drift_alerts: 'Feature drift warnings',
  system_alerts: 'System status alerts',
  email_enabled: 'Email notifications',
};

const TIMEZONES = [
  'America/New_York', 'America/Chicago', 'America/Denver',
  'America/Los_Angeles', 'UTC', 'Europe/London', 'Asia/Tokyo',
];

const inputClass = 'w-full rounded-lg px-3 py-2 text-white text-sm font-["Fira_Code"] focus:outline-none transition-all';
const inputStyle = {
  background: 'rgba(255,255,255,0.04)',
  border: '1px solid rgba(255,255,255,0.08)',
};

const fadeUp = {
  hidden: { opacity: 0, y: 15 },
  visible: (i: number) => ({
    opacity: 1,
    y: 0,
    transition: { delay: i * 0.08, duration: 0.4, ease: [0.22, 1, 0.36, 1] },
  }),
};

// ---------- Component ----------

export function SettingsPage() {
  const [pipeline, setPipeline] = useState<PipelineConfig | null>(null);
  const [labels, setLabels] = useState<LabelConfig | null>(null);
  const [notifs, setNotifs] = useState<NotificationConfig | null>(null);
  const [general, setGeneral] = useState<GeneralSettings | null>(null);
  const [dataFiles, setDataFiles] = useState<DataFile[]>([]);
  const [selectedBrokerType, setSelectedBrokerType] = useState<'robinhood' | 'projectx'>('robinhood');
  const [brokerUser, setBrokerUser] = useState('');
  const [brokerPass, setBrokerPass] = useState('');
  const [brokerMfa, setBrokerMfa] = useState('');
  const [pxUser, setPxUser] = useState('');
  const [pxApiKey, setPxApiKey] = useState('');
  const [brokerStatus, setBrokerStatus] = useState<{ configured: boolean; broker_type: string; username_hint: string }>({
    configured: false, broker_type: '', username_hint: '',
  });
  const [saveMsg, setSaveMsg] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.get('/settings').then((res) => {
      setPipeline(res.data.pipeline);
      setLabels(res.data.labels);
      setNotifs(res.data.notification);
      setGeneral(res.data.general);
    }).catch(() => setError('Failed to load settings. Is the backend running?'));
    api.get('/settings/data-files').then((res) => setDataFiles(res.data)).catch(() => {});
    api.get('/settings/broker/status').then((res) => setBrokerStatus(res.data)).catch(() => {});
  }, []);

  const flash = (msg: string) => {
    setSaveMsg(msg);
    setTimeout(() => setSaveMsg(''), 3000);
  };

  // ---------- Pipeline ----------
  const handleToggle = (key: string) => {
    if (!pipeline) return;
    setPipeline({ ...pipeline, [key]: !pipeline[key as keyof PipelineConfig] });
  };

  const savePipeline = async () => {
    if (!pipeline) return;
    await api.put('/settings/pipeline', pipeline);
    flash('Pipeline config saved.');
  };

  // ---------- Labels ----------
  const saveLabels = async () => {
    if (!labels) return;
    await api.put('/settings/labels', labels);
    flash('Label config saved.');
  };

  // ---------- Notifications ----------
  const saveNotifs = async () => {
    if (!notifs) return;
    await api.put('/settings/notifications', notifs);
    flash('Notification preferences saved.');
  };

  // ---------- General ----------
  const saveGeneral = async () => {
    if (!general) return;
    await api.put('/settings/general', general);
    flash('General settings saved.');
  };

  // ---------- Broker ----------
  const saveBroker = async () => {
    if (selectedBrokerType === 'robinhood') {
      if (!brokerUser) return;
      await api.put('/settings/broker', {
        broker_type: 'robinhood',
        username: brokerUser,
        password: brokerPass,
        mfa_code: brokerMfa,
      });
      setBrokerPass('');
      setBrokerMfa('');
    } else {
      if (!pxUser) return;
      await api.put('/settings/broker', {
        broker_type: 'projectx',
        username: pxUser,
        api_key: pxApiKey,
      });
      setPxApiKey('');
    }
    const res = await api.get('/settings/broker/status');
    setBrokerStatus(res.data);
    flash(`${selectedBrokerType === 'projectx' ? 'ProjectX' : 'Robinhood'} credentials saved (encrypted).`);
  };

  if (!pipeline || !labels || !notifs || !general) {
    return (
      <div>
        <ErrorBanner message={error} onDismiss={() => setError(null)} />
        {!error && (
          <div className="flex items-center justify-center py-20">
            <div
              className="w-6 h-6 rounded-full animate-spin"
              style={{ border: '2px solid rgba(34, 197, 94, 0.3)', borderTopColor: '#22C55E' }}
            />
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-[fadeIn_0.4s_ease-out]">
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
        <h2 className="text-3xl font-bold font-['Fira_Code'] text-gradient-amber">Configuration</h2>
        <p className="text-gray-400 text-sm mt-1">Pipeline settings, label config, and broker credentials</p>
      </motion.div>
      <ErrorBanner message={error} onDismiss={() => setError(null)} />

      {/* Save Message Toast */}
      {saveMsg && (
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          className="rounded-xl px-4 py-3 text-sm flex items-center gap-2 font-['Fira_Code']"
          style={{
            background: 'rgba(34, 197, 94, 0.08)',
            border: '1px solid rgba(34, 197, 94, 0.2)',
            color: '#86EFAC',
          }}
        >
          <Check className="w-4 h-4" style={{ color: '#22C55E' }} />
          {saveMsg}
        </motion.div>
      )}

      {/* Pipeline Feature Modules */}
      <motion.div
        variants={fadeUp}
        initial="hidden"
        animate="visible"
        custom={0}
        className="glass rounded-xl p-6"
        style={{ borderLeft: '3px solid rgba(6, 182, 212, 0.4)' }}
      >
        <div className="flex items-center gap-2 mb-4">
          <Sliders className="w-5 h-5" style={{ color: '#06B6D4' }} />
          <h3 className="text-lg font-semibold text-white font-['Fira_Code']">Pipeline Feature Modules</h3>
        </div>
        <div className="grid grid-cols-2 gap-3">
          {Object.entries(TOGGLE_LABELS).map(([key, label]) => (
            <label
              key={key}
              className="flex items-center gap-3 text-sm text-gray-300 cursor-pointer p-2 rounded-lg transition-all hover:bg-white/[0.02]"
            >
              <div className="relative">
                <input
                  type="checkbox"
                  checked={pipeline[key as keyof PipelineConfig] as boolean}
                  onChange={() => handleToggle(key)}
                  className="sr-only"
                />
                <div
                  className="w-5 h-5 rounded flex items-center justify-center transition-all"
                  style={{
                    background: pipeline[key as keyof PipelineConfig]
                      ? 'rgba(6, 182, 212, 0.2)'
                      : 'rgba(255,255,255,0.04)',
                    border: `1px solid ${pipeline[key as keyof PipelineConfig] ? 'rgba(6, 182, 212, 0.5)' : 'rgba(255,255,255,0.1)'}`,
                    boxShadow: pipeline[key as keyof PipelineConfig] ? '0 0 8px rgba(6, 182, 212, 0.3)' : 'none',
                  }}
                >
                  {pipeline[key as keyof PipelineConfig] && (
                    <Check className="w-3 h-3" style={{ color: '#06B6D4' }} />
                  )}
                </div>
              </div>
              <span className="font-['Fira_Code'] text-xs">{label}</span>
            </label>
          ))}
        </div>
        <div className="mt-5 flex items-center gap-4">
          <div>
            <label className="block text-xs text-gray-400 mb-1 font-['Fira_Code']">Normalization Method</label>
            <select
              value={pipeline.normalization_method}
              onChange={(e) => setPipeline({ ...pipeline, normalization_method: e.target.value })}
              className={inputClass}
              style={inputStyle}
            >
              <option value="zscore">Z-Score</option>
              <option value="minmax">Min-Max</option>
              <option value="robust">Robust</option>
            </select>
          </div>
          <SaveButton onClick={savePipeline} color="#06B6D4" />
        </div>
      </motion.div>

      {/* Label Configuration */}
      <motion.div
        variants={fadeUp}
        initial="hidden"
        animate="visible"
        custom={1}
        className="glass rounded-xl p-6"
        style={{ borderLeft: '3px solid rgba(139, 92, 246, 0.4)' }}
      >
        <div className="flex items-center gap-2 mb-4">
          <Tag className="w-5 h-5" style={{ color: '#8B5CF6' }} />
          <h3 className="text-lg font-semibold text-white font-['Fira_Code']">Label Configuration</h3>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          <div>
            <label className="block text-xs text-gray-400 mb-1 font-['Fira_Code']">Method</label>
            <select
              value={labels.method}
              onChange={(e) => setLabels({ ...labels, method: e.target.value })}
              className={inputClass}
              style={inputStyle}
            >
              {LABEL_METHODS.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs text-gray-400 mb-1 font-['Fira_Code']">Horizon (bars)</label>
            <input
              type="number"
              value={labels.horizon_bars}
              onChange={(e) => setLabels({ ...labels, horizon_bars: Number(e.target.value) })}
              className={inputClass}
              style={inputStyle}
            />
          </div>
          <div>
            <label className="block text-xs text-gray-400 mb-1 font-['Fira_Code']">PT/SL Ratio</label>
            <div className="flex gap-1">
              <input
                type="number"
                step="0.1"
                value={labels.pt_sl[0]}
                onChange={(e) => setLabels({ ...labels, pt_sl: [Number(e.target.value), labels.pt_sl[1]] })}
                className={`${inputClass} w-1/2`}
                style={inputStyle}
                placeholder="PT"
              />
              <input
                type="number"
                step="0.1"
                value={labels.pt_sl[1]}
                onChange={(e) => setLabels({ ...labels, pt_sl: [labels.pt_sl[0], Number(e.target.value)] })}
                className={`${inputClass} w-1/2`}
                style={inputStyle}
                placeholder="SL"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs text-gray-400 mb-1 font-['Fira_Code']">Min Return</label>
            <input
              type="number"
              step="0.0001"
              value={labels.min_ret}
              onChange={(e) => setLabels({ ...labels, min_ret: Number(e.target.value) })}
              className={inputClass}
              style={inputStyle}
            />
          </div>
          <div className="flex items-end">
            <SaveButton onClick={saveLabels} color="#8B5CF6" />
          </div>
        </div>
      </motion.div>

      {/* Notification Preferences */}
      <motion.div
        variants={fadeUp}
        initial="hidden"
        animate="visible"
        custom={2}
        className="glass rounded-xl p-6"
        style={{ borderLeft: '3px solid rgba(34, 197, 94, 0.4)' }}
      >
        <div className="flex items-center gap-2 mb-4">
          <Bell className="w-5 h-5" style={{ color: '#22C55E' }} />
          <h3 className="text-lg font-semibold text-white font-['Fira_Code']">Notification Preferences</h3>
        </div>
        <div className="grid grid-cols-2 gap-3 mb-4">
          {Object.entries(NOTIF_TOGGLE_LABELS).map(([key, label]) => (
            <label
              key={key}
              className="flex items-center gap-3 text-sm text-gray-300 cursor-pointer p-2 rounded-lg transition-all hover:bg-white/[0.02]"
            >
              <div className="relative">
                <input
                  type="checkbox"
                  checked={notifs[key as keyof NotificationConfig] as boolean}
                  onChange={() => setNotifs({ ...notifs, [key]: !notifs[key as keyof NotificationConfig] })}
                  className="sr-only"
                />
                <div
                  className="w-5 h-5 rounded flex items-center justify-center transition-all"
                  style={{
                    background: notifs[key as keyof NotificationConfig]
                      ? 'rgba(34, 197, 94, 0.2)'
                      : 'rgba(255,255,255,0.04)',
                    border: `1px solid ${notifs[key as keyof NotificationConfig] ? 'rgba(34, 197, 94, 0.5)' : 'rgba(255,255,255,0.1)'}`,
                    boxShadow: notifs[key as keyof NotificationConfig] ? '0 0 8px rgba(34, 197, 94, 0.3)' : 'none',
                  }}
                >
                  {notifs[key as keyof NotificationConfig] && (
                    <Check className="w-3 h-3" style={{ color: '#22C55E' }} />
                  )}
                </div>
              </div>
              <span className="font-['Fira_Code'] text-xs">{label}</span>
            </label>
          ))}
        </div>
        {/* Email & Quiet Hours */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-4 mb-4">
          <div>
            <label className="block text-xs text-gray-400 mb-1 font-['Fira_Code']">Email Address</label>
            <input
              type="email"
              value={notifs.email_address}
              onChange={(e) => setNotifs({ ...notifs, email_address: e.target.value })}
              placeholder="alerts@example.com"
              disabled={!notifs.email_enabled}
              className={inputClass}
              style={{ ...inputStyle, opacity: notifs.email_enabled ? 1 : 0.4 }}
            />
          </div>
          <div>
            <label className="block text-xs text-gray-400 mb-1 font-['Fira_Code']">Quiet Hours Start</label>
            <input
              type="time"
              value={notifs.quiet_hours_start}
              onChange={(e) => setNotifs({ ...notifs, quiet_hours_start: e.target.value })}
              className={inputClass}
              style={inputStyle}
            />
          </div>
          <div>
            <label className="block text-xs text-gray-400 mb-1 font-['Fira_Code']">Quiet Hours End</label>
            <input
              type="time"
              value={notifs.quiet_hours_end}
              onChange={(e) => setNotifs({ ...notifs, quiet_hours_end: e.target.value })}
              className={inputClass}
              style={inputStyle}
            />
          </div>
        </div>
        <SaveButton onClick={saveNotifs} color="#22C55E" />
      </motion.div>

      {/* General Settings */}
      <motion.div
        variants={fadeUp}
        initial="hidden"
        animate="visible"
        custom={3}
        className="glass rounded-xl p-6"
        style={{ borderLeft: '3px solid rgba(168, 85, 247, 0.4)' }}
      >
        <div className="flex items-center gap-2 mb-4">
          <Globe className="w-5 h-5" style={{ color: '#A855F7' }} />
          <h3 className="text-lg font-semibold text-white font-['Fira_Code']">General Settings</h3>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-4">
          <div>
            <label className="block text-xs text-gray-400 mb-1 font-['Fira_Code']">Default Ticker</label>
            <input
              type="text"
              value={general.default_ticker}
              onChange={(e) => setGeneral({ ...general, default_ticker: e.target.value })}
              className={inputClass}
              style={{ ...inputStyle, borderColor: 'rgba(168, 85, 247, 0.15)' }}
            />
          </div>
          <div>
            <label className="block text-xs text-gray-400 mb-1 font-['Fira_Code']">Default Interval (sec)</label>
            <input
              type="number"
              value={general.default_interval_seconds}
              onChange={(e) => setGeneral({ ...general, default_interval_seconds: Number(e.target.value) })}
              className={inputClass}
              style={{ ...inputStyle, borderColor: 'rgba(168, 85, 247, 0.15)' }}
            />
          </div>
          <div>
            <label className="block text-xs text-gray-400 mb-1 font-['Fira_Code']">Initial Capital ($)</label>
            <input
              type="number"
              value={general.default_initial_capital}
              onChange={(e) => setGeneral({ ...general, default_initial_capital: Number(e.target.value) })}
              className={inputClass}
              style={{ ...inputStyle, borderColor: 'rgba(168, 85, 247, 0.15)' }}
            />
          </div>
          <div>
            <label className="block text-xs text-gray-400 mb-1 font-['Fira_Code']">Timezone</label>
            <select
              value={general.timezone}
              onChange={(e) => setGeneral({ ...general, timezone: e.target.value })}
              className={inputClass}
              style={{ ...inputStyle, borderColor: 'rgba(168, 85, 247, 0.15)' }}
            >
              {TIMEZONES.map((tz) => (
                <option key={tz} value={tz}>{tz}</option>
              ))}
            </select>
          </div>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-4 mb-4">
          <div>
            <label className="block text-xs text-gray-400 mb-1 font-['Fira_Code']">Default Broker</label>
            <select
              value={general.default_broker}
              onChange={(e) => setGeneral({ ...general, default_broker: e.target.value })}
              className={inputClass}
              style={{ ...inputStyle, borderColor: 'rgba(168, 85, 247, 0.15)' }}
            >
              <option value="robinhood">Robinhood</option>
              <option value="projectx">TopStepX / ProjectX</option>
            </select>
          </div>
          <label className="flex items-center gap-3 text-sm text-gray-300 cursor-pointer p-2 rounded-lg transition-all hover:bg-white/[0.02] self-end">
            <div className="relative">
              <input
                type="checkbox"
                checked={general.auto_connect_broker}
                onChange={() => setGeneral({ ...general, auto_connect_broker: !general.auto_connect_broker })}
                className="sr-only"
              />
              <div
                className="w-5 h-5 rounded flex items-center justify-center transition-all"
                style={{
                  background: general.auto_connect_broker ? 'rgba(168, 85, 247, 0.2)' : 'rgba(255,255,255,0.04)',
                  border: `1px solid ${general.auto_connect_broker ? 'rgba(168, 85, 247, 0.5)' : 'rgba(255,255,255,0.1)'}`,
                  boxShadow: general.auto_connect_broker ? '0 0 8px rgba(168, 85, 247, 0.3)' : 'none',
                }}
              >
                {general.auto_connect_broker && <Check className="w-3 h-3" style={{ color: '#A855F7' }} />}
              </div>
            </div>
            <span className="font-['Fira_Code'] text-xs">Auto-connect broker on startup</span>
          </label>
        </div>
        <SaveButton onClick={saveGeneral} color="#A855F7" />
      </motion.div>

      {/* Broker Credentials */}
      <motion.div
        variants={fadeUp}
        initial="hidden"
        animate="visible"
        custom={4}
        className="glass rounded-xl p-6"
        style={{ borderLeft: '3px solid rgba(245, 158, 11, 0.4)' }}
      >
        <div className="flex items-center gap-2 mb-2">
          <Key className="w-5 h-5" style={{ color: '#F59E0B' }} />
          <h3 className="text-lg font-semibold text-white font-['Fira_Code']">Broker Credentials</h3>
        </div>
        <div className="flex items-center gap-2 mb-4">
          <Shield className="w-4 h-4" style={{ color: '#22C55E' }} />
          <p className="text-xs font-['Fira_Code']" style={{ color: '#86EFAC' }}>
            Credentials are encrypted and persisted to the settings database.
          </p>
        </div>

        {brokerStatus.configured && (
          <div
            className="mb-4 rounded-lg px-3 py-2 text-sm flex items-center gap-2 font-['Fira_Code']"
            style={{
              background: 'rgba(34, 197, 94, 0.08)',
              border: '1px solid rgba(34, 197, 94, 0.2)',
              color: '#86EFAC',
            }}
          >
            <div className="status-orb" style={{ color: '#22C55E', background: '#22C55E', width: '8px', height: '8px' }} />
            {brokerStatus.broker_type === 'projectx' ? 'ProjectX' : 'Robinhood'} configured as: {brokerStatus.username_hint}
          </div>
        )}

        {/* Broker type selector tabs */}
        <div className="flex gap-1 p-1 rounded-lg mb-4" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)' }}>
          {(['robinhood', 'projectx'] as const).map((bt) => (
            <button
              key={bt}
              onClick={() => setSelectedBrokerType(bt)}
              className="flex-1 px-4 py-2 rounded-md text-xs font-['Fira_Code'] transition-all cursor-pointer"
              style={{
                background: selectedBrokerType === bt ? 'rgba(245, 158, 11, 0.15)' : 'transparent',
                color: selectedBrokerType === bt ? '#F59E0B' : '#64748B',
                border: selectedBrokerType === bt ? '1px solid rgba(245, 158, 11, 0.3)' : '1px solid transparent',
              }}
            >
              {bt === 'robinhood' ? 'Robinhood' : 'TopStepX / ProjectX'}
            </button>
          ))}
        </div>

        {selectedBrokerType === 'robinhood' ? (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-4">
            <div>
              <label className="block text-xs text-gray-400 mb-1 font-['Fira_Code']">Robinhood Username / Email</label>
              <input type="text" value={brokerUser} onChange={(e) => setBrokerUser(e.target.value)}
                placeholder="your@email.com" autoComplete="off" className={inputClass}
                style={{ ...inputStyle, borderColor: 'rgba(245, 158, 11, 0.15)' }} />
            </div>
            <div>
              <label className="block text-xs text-gray-400 mb-1 font-['Fira_Code']">Password</label>
              <input type="password" value={brokerPass} onChange={(e) => setBrokerPass(e.target.value)}
                placeholder="••••••••" autoComplete="off" className={inputClass}
                style={{ ...inputStyle, borderColor: 'rgba(245, 158, 11, 0.15)' }} />
            </div>
            <div>
              <label className="block text-xs text-gray-400 mb-1 font-['Fira_Code']">MFA Code (optional)</label>
              <input type="text" value={brokerMfa} onChange={(e) => setBrokerMfa(e.target.value)}
                placeholder="6-digit code" autoComplete="off" className={inputClass}
                style={{ ...inputStyle, borderColor: 'rgba(245, 158, 11, 0.15)' }} />
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
            <div>
              <label className="block text-xs text-gray-400 mb-1 font-['Fira_Code']">TopStepX Username</label>
              <input type="text" value={pxUser} onChange={(e) => setPxUser(e.target.value)}
                placeholder="your_username" autoComplete="off" className={inputClass}
                style={{ ...inputStyle, borderColor: 'rgba(245, 158, 11, 0.15)' }} />
            </div>
            <div>
              <label className="block text-xs text-gray-400 mb-1 font-['Fira_Code']">API Key</label>
              <input type="password" value={pxApiKey} onChange={(e) => setPxApiKey(e.target.value)}
                placeholder="Your ProjectX API key" autoComplete="off" className={inputClass}
                style={{ ...inputStyle, borderColor: 'rgba(245, 158, 11, 0.15)' }} />
            </div>
          </div>
        )}

        <button
          onClick={saveBroker}
          disabled={selectedBrokerType === 'robinhood' ? !brokerUser : !pxUser}
          className="px-5 py-2.5 rounded-lg font-medium transition-all text-sm flex items-center gap-2 font-['Fira_Code']"
          style={{
            background: (selectedBrokerType === 'robinhood' ? !brokerUser : !pxUser)
              ? 'rgba(255,255,255,0.05)' : 'linear-gradient(135deg, #F59E0B, #EAB308)',
            color: (selectedBrokerType === 'robinhood' ? !brokerUser : !pxUser) ? '#64748B' : '#000',
            cursor: (selectedBrokerType === 'robinhood' ? !brokerUser : !pxUser) ? 'not-allowed' : 'pointer',
            boxShadow: (selectedBrokerType === 'robinhood' ? !brokerUser : !pxUser)
              ? 'none' : '0 0 15px rgba(245, 158, 11, 0.3)',
          }}
        >
          <Key className="w-4 h-4" />
          Store {selectedBrokerType === 'projectx' ? 'ProjectX' : 'Robinhood'} Credentials
        </button>
      </motion.div>

      {/* Available Data Files */}
      <motion.div
        variants={fadeUp}
        initial="hidden"
        animate="visible"
        custom={5}
        className="glass rounded-xl p-6"
        style={{ borderLeft: '3px solid rgba(100, 116, 139, 0.4)' }}
      >
        <div className="flex items-center gap-2 mb-4">
          <Database className="w-5 h-5" style={{ color: '#64748B' }} />
          <h3 className="text-lg font-semibold text-white font-['Fira_Code']">Available Data Files</h3>
        </div>
        {dataFiles.length === 0 ? (
          <p className="text-gray-500 text-sm font-['Fira_Code']">No CSV files found in data directory.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
                  <th className="px-3 py-2 text-left text-gray-400 font-['Fira_Code'] text-xs uppercase">Filename</th>
                  <th className="px-3 py-2 text-right text-gray-400 font-['Fira_Code'] text-xs uppercase">Size</th>
                </tr>
              </thead>
              <tbody>
                {dataFiles.map((f) => (
                  <tr key={f.filename} style={{ borderBottom: '1px solid rgba(255,255,255,0.03)' }}>
                    <td className="px-3 py-2 text-gray-300 font-['Fira_Code'] text-xs">{f.filename}</td>
                    <td className="px-3 py-2 text-gray-400 text-right font-['Fira_Code'] text-xs">{f.size_mb} MB</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </motion.div>
    </div>
  );
}

/* Reusable Save Button */
function SaveButton({ onClick, color }: { onClick: () => void; color: string }) {
  return (
    <button
      onClick={onClick}
      className="mt-auto px-5 py-2.5 rounded-lg font-medium transition-all text-sm flex items-center gap-2 font-['Fira_Code'] text-white cursor-pointer"
      style={{
        background: `${color}20`,
        border: `1px solid ${color}40`,
        boxShadow: `0 0 10px ${color}20`,
      }}
      onMouseEnter={(e) => { e.currentTarget.style.boxShadow = `0 0 20px ${color}40`; }}
      onMouseLeave={(e) => { e.currentTarget.style.boxShadow = `0 0 10px ${color}20`; }}
    >
      <Save className="w-4 h-4" style={{ color }} />
      Save
    </button>
  );
}

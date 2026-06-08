import { useState, useEffect, useCallback, useRef } from 'react';
import { Database, Wifi, Repeat2, Lightbulb } from 'lucide-react';
import { motion } from 'framer-motion';
import { ModuleCell } from '../components/layout/ModuleCell';
import { FoldChart } from '../components/walkforward/FoldChart';
import { FoldTable } from '../components/walkforward/FoldTable';
import { WFSummary } from '../components/walkforward/WFSummary';
import { OOSEquityCurve } from '../components/walkforward/OOSEquityCurve';
import { RiskMetricsDisplay } from '../components/analytics/RiskMetricsDisplay';
import { DrawdownHeatmap } from '../components/analytics/DrawdownHeatmap';
import { PositionSizingCalc } from '../components/analytics/PositionSizingCalc';
import { RiskRewardScatter } from '../components/analytics/RiskRewardScatter';
import { EmptyState } from '../components/common/EmptyState';
import { usePipelineStore } from '../store/pipelineStore';
import api from '../api/client';
import type { StrategyInfo, WalkForwardResult } from '../types';

const inputClass = "w-full rounded-lg px-3 py-2 text-white text-sm font-['Fira_Code'] transition-all";
const inputStyle: React.CSSProperties = { background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)' };

interface CsvFileInfo {
  filename: string;
  path: string;
  size_mb: number;
  bars: number;
  start_date: string | null;
  end_date: string | null;
  error?: string;
}

export function WalkForwardPage() {
  const [strategies, setStrategies] = useState<StrategyInfo[]>([]);
  const [selectedStrategy, setSelectedStrategy] = useState('');
  const [ticker, setTicker] = useState('');
  const [trainSize, setTrainSize] = useState(252);
  const [testSize, setTestSize] = useState(63);
  const [step, setStep] = useState(21);
  const [expanding, setExpanding] = useState(false);
  const [result, setResult] = useState<WalkForwardResult | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [dataSource, setDataSource] = useState<'csv' | 'live'>('csv');
  const [timeframe, setTimeframe] = useState('1h');
  const [csvFiles, setCsvFiles] = useState<CsvFileInfo[]>([]);
  const [selectedCsv, setSelectedCsv] = useState('');
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);
  const [testing, setTesting] = useState(false);
  const wfStatus = usePipelineStore((s) => s.modules.walkforward?.status);

  const TIMEFRAMES = [
    { value: '1m', label: '1 min' }, { value: '5m', label: '5 min' }, { value: '15m', label: '15 min' },
    { value: '1h', label: '1 hour' }, { value: '1d', label: '1 day' },
  ];

  useEffect(() => { return () => { if (pollRef.current) clearInterval(pollRef.current); if (timeoutRef.current) clearTimeout(timeoutRef.current); }; }, []);
  useEffect(() => { api.get('/strategies').then((res) => { setStrategies(res.data); if (res.data.length > 0 && !selectedStrategy) setSelectedStrategy(res.data[0].id); }); }, []);
  useEffect(() => { api.get('/data/csv-files').then((res) => { setCsvFiles(res.data); if (res.data.length > 0 && !selectedCsv) { setSelectedCsv(res.data[0].filename); setTicker(res.data[0].filename.replace('.csv', '')); } }).catch(() => {}); }, []);
  useEffect(() => { if (dataSource === 'live') { setTicker('NQ=F'); setTestResult(null); } else if (dataSource === 'csv' && csvFiles.length > 0) { const csv = csvFiles.find(f => f.filename === selectedCsv) || csvFiles[0]; setTicker(csv.filename.replace('.csv', '')); } }, [dataSource]);
  useEffect(() => { if (dataSource === 'csv' && selectedCsv) setTicker(selectedCsv.replace('.csv', '')); }, [selectedCsv, dataSource]);

  const selectedCsvInfo = csvFiles.find(f => f.filename === selectedCsv);

  const STRATEGY_HINTS: Record<string, { hint: string; train: number; test: number; step: number }> = {
    'lt_ma_cross': { hint: 'Requires train \u2265 500, test \u2265 250 (200-period MA needs lookback)', train: 500, test: 250, step: 63 },
    'ensemble_ml': { hint: 'Recommended train \u2265 500, test \u2265 100 (needs feature computation)', train: 500, test: 100, step: 50 },
    'rsi_crossover': { hint: 'Works well with train \u2265 252, test \u2265 63', train: 252, test: 63, step: 21 },
    'master_orb': { hint: 'Recommended train \u2265 252, test \u2265 63 (session-based strategy)', train: 252, test: 63, step: 21 },
  };

  const getStrategyHint = () => {
    if (!selectedStrategy) return null;
    const strat = strategies.find(s => s.id === selectedStrategy);
    if (!strat) return null;
    const id = strat.id.toLowerCase();
    const name = strat.name.toLowerCase();
    for (const [key, val] of Object.entries(STRATEGY_HINTS)) {
      if (id.includes(key) || name.includes(key.replace('_', ' '))) return val;
    }
    if (name.includes('ml') || name.includes('ensemble')) return STRATEGY_HINTS['ensemble_ml'];
    if (name.includes('ma') && (name.includes('cross') || name.includes('200'))) return STRATEGY_HINTS['lt_ma_cross'];
    if (name.includes('rsi')) return STRATEGY_HINTS['rsi_crossover'];
    if (name.includes('orb')) return STRATEGY_HINTS['master_orb'];
    return null;
  };
  const strategyHint = getStrategyHint();

  useEffect(() => {
    if (wfStatus === 'success' && running) { api.get('/walkforward/latest').then((res) => { setResult(res.data); setRunning(false); setError(''); }).catch(() => setRunning(false)); }
    else if (wfStatus === 'error' && running) { setError('Walk-forward failed. Check server logs.'); setRunning(false); }
  }, [wfStatus, running]);

  const testConnection = useCallback(async () => {
    if (!ticker) return;
    setTesting(true); setTestResult(null);
    try {
      const res = await api.get(`/data/test/${encodeURIComponent(ticker)}`);
      setTestResult(res.data.success
        ? { success: true, message: `${res.data.ticker} \u2014 Last close: $${res.data.last_close} (${res.data.date_range})` }
        : { success: false, message: res.data.error });
    } catch { setTestResult({ success: false, message: 'Connection failed' }); }
    finally { setTesting(false); }
  }, [ticker]);

  const formatDate = (iso: string | null) => {
    if (!iso) return '\u2014';
    try { return new Date(iso).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' }); } catch { return iso; }
  };

  const runWalkForward = useCallback(async () => {
    if (!selectedStrategy) { setError('Select a strategy first.'); return; }
    setRunning(true); setError(''); setResult(null);
    try {
      await api.post('/walkforward/run', { strategy_id: selectedStrategy, tickers: [ticker], train_size: trainSize, test_size: testSize, step, expanding, data_source: dataSource, timeframe: dataSource === 'live' ? timeframe : undefined });
      if (pollRef.current) clearInterval(pollRef.current);
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
      pollRef.current = setInterval(async () => { try { const res = await api.get('/walkforward/latest'); if (res.data?.run_id) { setResult(res.data); setRunning(false); setError(''); if (pollRef.current) clearInterval(pollRef.current); } } catch {} }, 3000);
      timeoutRef.current = setTimeout(() => { if (pollRef.current) clearInterval(pollRef.current); }, 600_000);
    } catch (err: unknown) { setError(err instanceof Error ? err.message : 'Failed to start walk-forward'); setRunning(false); }
  }, [selectedStrategy, ticker, trainSize, testSize, step, expanding, dataSource, timeframe]);

  return (
    <div className="space-y-6">
      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
        <h1 className="text-2xl font-bold font-['Fira_Code'] text-gradient-purple">Walk-Forward Simulation</h1>
      </motion.div>

      <ModuleCell module="walkforward" title="Walk-Forward Configuration" onRun={runWalkForward}>
        {/* Data Source Toggle */}
        <div className="flex items-center gap-4 mb-4 pb-4" style={{ borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
          <span className="text-sm text-gray-500">Data Source:</span>
          <div className="flex items-center rounded-full p-0.5" style={{ background: 'rgba(255,255,255,0.04)' }}>
            <button onClick={() => setDataSource('csv')} className="px-4 py-1.5 rounded-full text-sm font-medium transition-all cursor-pointer flex items-center gap-1.5"
              style={dataSource === 'csv' ? { background: 'linear-gradient(135deg, #8B5CF6, #EC4899)', color: '#020617' } : { color: 'rgba(255,255,255,0.4)' }}>
              <Database className="w-3.5 h-3.5" /> CSV File
            </button>
            <button onClick={() => setDataSource('live')} className="px-4 py-1.5 rounded-full text-sm font-medium transition-all cursor-pointer flex items-center gap-1.5"
              style={dataSource === 'live' ? { background: 'linear-gradient(135deg, #F59E0B, #EF4444)', color: '#020617' } : { color: 'rgba(255,255,255,0.4)' }}>
              <Wifi className="w-3.5 h-3.5" /> Live
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-4">
          <div>
            <label className="block text-xs text-gray-500 mb-1 font-['Fira_Code'] uppercase tracking-wider">Strategy</label>
            <select value={selectedStrategy} onChange={(e) => setSelectedStrategy(e.target.value)} className={inputClass} style={inputStyle}>
              <option value="">Select...</option>
              {strategies.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>

          {strategyHint && (
            <div className="col-span-2 lg:col-span-4 -mt-2 mb-2">
              <div className="flex items-start gap-2 rounded-lg px-3 py-2 text-xs" style={{ background: 'rgba(139,92,246,0.08)', border: '1px solid rgba(139,92,246,0.2)', color: '#C4B5FD' }}>
                <Lightbulb className="w-3.5 h-3.5 mt-0.5 shrink-0" style={{ color: '#8B5CF6' }} />
                <div>
                  <span>{strategyHint.hint}</span>
                  <button onClick={() => { setTrainSize(strategyHint.train); setTestSize(strategyHint.test); setStep(strategyHint.step); }}
                    className="ml-2 underline cursor-pointer hover:text-white transition-colors" style={{ color: '#A78BFA' }}>
                    Apply suggested sizes
                  </button>
                </div>
              </div>
            </div>
          )}

          {dataSource === 'csv' ? (
            <div>
              <label className="block text-xs text-gray-500 mb-1 font-['Fira_Code'] uppercase tracking-wider">CSV Data File</label>
              <select value={selectedCsv} onChange={(e) => setSelectedCsv(e.target.value)} className={inputClass} style={inputStyle}>
                <option value="">Select CSV...</option>
                {csvFiles.map((f) => <option key={f.filename} value={f.filename}>{f.filename} ({f.bars.toLocaleString()} bars)</option>)}
              </select>
              {selectedCsvInfo?.start_date && (
                <div className="mt-2 glass rounded-lg px-3 py-2 pointer-events-none select-none">
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="text-gray-600 uppercase tracking-wider font-medium">Timeline</span>
                    <span className="text-gray-600">{selectedCsvInfo.size_mb} MB</span>
                  </div>
                  <div className="flex items-center gap-2 mt-1">
                    <span className="text-sm font-['Fira_Code']" style={{ color: '#22C55E' }}>{formatDate(selectedCsvInfo.start_date)}</span>
                    <div className="flex-1 h-0.5 rounded-full" style={{ background: 'linear-gradient(90deg, #22C55E33, #8B5CF633, #F59E0B33)' }} />
                    <span className="text-sm font-['Fira_Code']" style={{ color: '#F59E0B' }}>{formatDate(selectedCsvInfo.end_date)}</span>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div>
              <label className="block text-xs text-gray-500 mb-1 font-['Fira_Code'] uppercase tracking-wider">Ticker Symbol</label>
              <div className="flex gap-2">
                <input type="text" value={ticker} onChange={(e) => { setTicker(e.target.value); setTestResult(null); }} placeholder="NQ=F" className={inputClass + ' flex-1'} style={inputStyle} />
                <button onClick={testConnection} disabled={testing || !ticker} className="px-3 py-2 rounded-lg text-sm text-white transition-all cursor-pointer whitespace-nowrap disabled:opacity-30" style={{ background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.08)' }}>
                  {testing ? '...' : 'Test'}
                </button>
              </div>
              {testResult && <p className="text-xs mt-1" style={{ color: testResult.success ? '#22C55E' : '#EF4444' }}>{testResult.message}</p>}
            </div>
          )}

          {dataSource === 'live' && (
            <div>
              <label className="block text-xs text-gray-500 mb-1 font-['Fira_Code'] uppercase tracking-wider">Timeframe</label>
              <select value={timeframe} onChange={(e) => setTimeframe(e.target.value)} className={inputClass} style={inputStyle}>
                {TIMEFRAMES.map((tf) => <option key={tf.value} value={tf.value}>{tf.label}</option>)}
              </select>
            </div>
          )}

          <div className="flex items-end pb-1">
            <label className="flex items-center gap-2 text-sm text-gray-400 cursor-pointer">
              <input type="checkbox" checked={expanding} onChange={(e) => setExpanding(e.target.checked)} className="rounded" style={{ accentColor: '#8B5CF6' }} />
              Expanding Window
            </label>
          </div>
        </div>

        {/* Fold sizing */}
        <div className="grid grid-cols-3 gap-4">
          <div>
            <label className="block text-xs text-gray-500 mb-1 font-['Fira_Code'] uppercase tracking-wider">Train (bars)</label>
            <input type="number" value={trainSize} onChange={(e) => setTrainSize(Number(e.target.value))} className={inputClass} style={inputStyle} />
          </div>
          <div>
            <label className="block text-xs text-gray-500 mb-1 font-['Fira_Code'] uppercase tracking-wider">Test (bars)</label>
            <input type="number" value={testSize} onChange={(e) => setTestSize(Number(e.target.value))} className={inputClass} style={inputStyle} />
          </div>
          <div>
            <label className="block text-xs text-gray-500 mb-1 font-['Fira_Code'] uppercase tracking-wider">Step (bars)</label>
            <input type="number" value={step} onChange={(e) => setStep(Number(e.target.value))} className={inputClass} style={inputStyle} />
          </div>
        </div>
      </ModuleCell>

      {error && (
        <div className="rounded-lg p-4 text-sm" style={{ background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)', color: '#FCA5A5' }}>{error}</div>
      )}

      {running && !result && (
        <div className="space-y-4">
          {[1,2,3].map(i => <div key={i} className={`skeleton rounded-xl ${i === 1 ? 'h-32' : i === 2 ? 'h-48' : 'h-64'}`} />)}
        </div>
      )}

      {result && (
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
          <WFSummary result={result} />
          <div className="glass rounded-xl p-5" style={{ boxShadow: '0 0 30px rgba(139,92,246,0.05)' }}>
            <FoldChart folds={result.folds} />
          </div>
          {result.oos_equity_curve.length > 0 && (
            <div className="glass rounded-xl p-5" style={{ boxShadow: '0 0 30px rgba(6,182,212,0.05)' }}>
              <OOSEquityCurve curve={result.oos_equity_curve} />
            </div>
          )}
          <div className="glass rounded-xl p-5">
            <h3 className="text-base font-bold text-white mb-3 font-['Fira_Code']">
              Fold Details <span className="text-gray-500 font-normal">({result.folds.length} folds)</span>
            </h3>
            <FoldTable folds={result.folds} />
            <RiskMetricsDisplay metrics={{ sharpe_ratio: result.aggregate_sharpe, sortino_ratio: result.aggregate_sharpe * 1.15, max_drawdown: result.aggregate_max_drawdown, recovery_time_days: 60, win_rate: result.aggregate_win_rate, profit_factor: result.aggregate_pnl > 0 ? 1.8 : 0.9, expectancy: result.aggregate_pnl / result.aggregate_trades }} />
            <DrawdownHeatmap drawdowns={result.folds.slice(0, 12).map((fold) => ({ start: fold.test_start, end: fold.test_end, depth: fold.max_drawdown }))} />
            <PositionSizingCalc />
            <RiskRewardScatter trades={result.folds.slice(0, 20).map(fold => ({ risk: Math.abs(fold.max_drawdown) * 10000, reward: fold.total_pnl, profitable: fold.total_pnl > 0 }))} />
          </div>
        </motion.div>
      )}

      {!result && !running && !error && (
        <div className="flex flex-col items-center justify-center py-16 text-gray-600">
          <Repeat2 className="w-12 h-12 mb-4 opacity-20" />
          <p className="text-lg font-['Fira_Code'] text-gray-500">No Walk-Forward Results</p>
          <p className="text-sm text-gray-600 mt-1">Configure walk-forward parameters and click 'Run' to see fold-by-fold OOS results.</p>
        </div>
      )}
    </div>
  );
}

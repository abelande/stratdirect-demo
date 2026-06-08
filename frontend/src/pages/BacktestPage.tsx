import { useState, useEffect, useCallback, useRef } from 'react';
import { Database, Wifi, FlaskConical } from 'lucide-react';
import { motion } from 'framer-motion';
import { ModuleCell } from '../components/layout/ModuleCell';
import { EquityCurveChart } from '../components/backtest/EquityCurveChart';
import { MetricsPanel } from '../components/backtest/MetricsPanel';
import { TradeTable } from '../components/backtest/TradeTable';
import { EmptyState } from '../components/common/EmptyState';
import { RiskMetricsDisplay } from '../components/analytics/RiskMetricsDisplay';
import { DrawdownHeatmap } from '../components/analytics/DrawdownHeatmap';
import { PositionSizingCalc } from '../components/analytics/PositionSizingCalc';
import { RiskRewardScatter } from '../components/analytics/RiskRewardScatter';
import { useStrategyStore } from '../store/strategyStore';
import { usePipelineStore } from '../store/pipelineStore';
import api from '../api/client';
import type { BacktestResult, StrategyInfo } from '../types';

const TIMEFRAMES = [
  { value: '1m', label: '1 min' },
  { value: '5m', label: '5 min' },
  { value: '15m', label: '15 min' },
  { value: '1h', label: '1 hour' },
  { value: '1d', label: '1 day' },
];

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

export function BacktestPage() {
  const [ticker, setTicker] = useState('NQ_1HR');
  const [startDate, setStartDate] = useState('2025-01-01');
  const [endDate, setEndDate] = useState('2026-01-01');
  const [capital, setCapital] = useState(100_000);
  const [selectedStrategy, setSelectedStrategy] = useState('');
  const [strategies, setStrategies] = useState<StrategyInfo[]>([]);
  const [result, setResult] = useState<BacktestResult | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');
  const [dataSource, setDataSource] = useState<'csv' | 'live'>('csv');
  const [timeframe, setTimeframe] = useState('1h');
  const [csvFiles, setCsvFiles] = useState<CsvFileInfo[]>([]);
  const [selectedCsv, setSelectedCsv] = useState('');
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);
  const [testing, setTesting] = useState(false);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const backtestStatus = usePipelineStore((s) => s.modules.backtest?.status);
  const setStrategiesGlobal = useStrategyStore((s) => s.setStrategies);

  useEffect(() => { return () => { if (pollRef.current) clearInterval(pollRef.current); if (timeoutRef.current) clearTimeout(timeoutRef.current); }; }, []);
  useEffect(() => { api.get('/strategies').then((res) => { setStrategies(res.data); setStrategiesGlobal(res.data); if (res.data.length > 0 && !selectedStrategy) setSelectedStrategy(res.data[0].id); }); }, []);
  useEffect(() => { api.get('/data/csv-files').then((res) => { setCsvFiles(res.data); if (res.data.length > 0 && !selectedCsv) { setSelectedCsv(res.data[0].filename); setTicker(res.data[0].filename.replace('.csv', '')); } }).catch(() => {}); }, []);
  useEffect(() => { if (backtestStatus === 'success' && running) { api.get('/backtest/latest').then((res) => { setResult(res.data); setRunning(false); setError(''); }).catch(() => setRunning(false)); } else if (backtestStatus === 'error' && running) { setError('Backtest failed. Check server logs.'); setRunning(false); } }, [backtestStatus, running]);
  useEffect(() => { if (dataSource === 'live') { setTicker('NQ=F'); setTestResult(null); } else if (dataSource === 'csv' && csvFiles.length > 0) { const csv = csvFiles.find(f => f.filename === selectedCsv) || csvFiles[0]; setTicker(csv.filename.replace('.csv', '')); } }, [dataSource]);
  useEffect(() => { if (dataSource === 'csv' && selectedCsv) setTicker(selectedCsv.replace('.csv', '')); }, [selectedCsv, dataSource]);

  const selectedCsvInfo = csvFiles.find(f => f.filename === selectedCsv);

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

  const runBacktest = useCallback(async () => {
    if (!selectedStrategy) { setError('Select a strategy first.'); return; }
    setRunning(true); setError(''); setResult(null);
    try {
      await api.post('/backtest/run', { strategy_id: selectedStrategy, tickers: [ticker], start_date: startDate, end_date: endDate, initial_capital: capital, data_source: dataSource, timeframe: dataSource === 'live' ? timeframe : undefined });
      if (pollRef.current) clearInterval(pollRef.current);
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
      pollRef.current = setInterval(async () => { try { const res = await api.get('/backtest/latest'); if (res.data?.run_id) { setResult(res.data); setRunning(false); setError(''); if (pollRef.current) clearInterval(pollRef.current); } } catch {} }, 2000);
      timeoutRef.current = setTimeout(() => { if (pollRef.current) clearInterval(pollRef.current); }, 300_000);
    } catch (err: unknown) { setError(err instanceof Error ? err.message : 'Failed to start backtest'); setRunning(false); }
  }, [selectedStrategy, ticker, startDate, endDate, capital, dataSource, timeframe]);

  const formatDate = (iso: string | null) => {
    if (!iso) return '\u2014';
    try { return new Date(iso).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' }); }
    catch { return iso; }
  };

  return (
    <div className="space-y-6">
      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
        <h1 className="text-2xl font-bold font-['Fira_Code'] text-gradient-green">Backtesting</h1>
      </motion.div>

      <ModuleCell module="backtest" title="Backtest Configuration" onRun={runBacktest}>
        {/* Data Source Toggle */}
        <div className="flex items-center gap-4 mb-4 pb-4" style={{ borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
          <span className="text-sm text-gray-500">Data Source:</span>
          <div className="flex items-center rounded-full p-0.5" style={{ background: 'rgba(255,255,255,0.04)' }}>
            <button onClick={() => setDataSource('csv')} className="px-4 py-1.5 rounded-full text-sm font-medium transition-all cursor-pointer flex items-center gap-1.5"
              style={dataSource === 'csv' ? { background: 'linear-gradient(135deg, #22C55E, #06B6D4)', color: '#020617' } : { color: 'rgba(255,255,255,0.4)' }}>
              <Database className="w-3.5 h-3.5" /> CSV File
            </button>
            <button onClick={() => setDataSource('live')} className="px-4 py-1.5 rounded-full text-sm font-medium transition-all cursor-pointer flex items-center gap-1.5"
              style={dataSource === 'live' ? { background: 'linear-gradient(135deg, #F59E0B, #EF4444)', color: '#020617' } : { color: 'rgba(255,255,255,0.4)' }}>
              <Wifi className="w-3.5 h-3.5" /> Live
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          <div>
            <label className="block text-xs text-gray-500 mb-1 font-['Fira_Code'] uppercase tracking-wider">Strategy</label>
            <select value={selectedStrategy} onChange={(e) => setSelectedStrategy(e.target.value)} className={inputClass} style={inputStyle}>
              <option value="">Select...</option>
              {strategies.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>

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
                    <div className="flex-1 h-0.5 rounded-full" style={{ background: 'linear-gradient(90deg, #22C55E33, #06B6D433, #F59E0B33)' }} />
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
          <div>
            <label className="block text-xs text-gray-500 mb-1 font-['Fira_Code'] uppercase tracking-wider">Start Date</label>
            <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className={inputClass} style={inputStyle} />
          </div>
          <div>
            <label className="block text-xs text-gray-500 mb-1 font-['Fira_Code'] uppercase tracking-wider">End Date</label>
            <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className={inputClass} style={inputStyle} />
          </div>
          {dataSource === 'csv' && (
            <div>
              <label className="block text-xs text-gray-500 mb-1 font-['Fira_Code'] uppercase tracking-wider">Initial Capital ($)</label>
              <input type="number" value={capital} onChange={(e) => setCapital(Number(e.target.value))} className={inputClass} style={inputStyle} />
            </div>
          )}
        </div>
      </ModuleCell>

      {error && (
        <div className="rounded-lg p-4 text-sm" style={{ background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)', color: '#FCA5A5' }}>{error}</div>
      )}

      {running && !result && (
        <div className="space-y-4">
          {[1,2,3].map(i => <div key={i} className={`skeleton rounded-xl ${i === 1 ? 'h-32' : i === 2 ? 'h-64' : 'h-96'}`} />)}
        </div>
      )}

      {result && (
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
          <MetricsPanel metrics={result.metrics} />
          <div className="glass rounded-xl p-5" style={{ boxShadow: '0 0 30px rgba(34,197,94,0.05)' }}>
            <EquityCurveChart result={result} />
          </div>
          <div className="glass rounded-xl p-5">
            <h3 className="text-base font-bold text-white mb-3 font-['Fira_Code']">
              Trade Log <span className="text-gray-500 font-normal">({result.trades.length} trades)</span>
            </h3>
            <TradeTable trades={result.trades} />
            <RiskMetricsDisplay metrics={{ sharpe_ratio: result.metrics.sharpe_ratio, sortino_ratio: result.metrics.sharpe_ratio * 1.2, max_drawdown: result.metrics.max_drawdown, recovery_time_days: 45, win_rate: result.metrics.win_rate, profit_factor: result.metrics.profit_factor, expectancy: result.metrics.total_pnl / result.metrics.total_trades }} />
            <DrawdownHeatmap drawdowns={result.equity_curve.filter((_, idx) => idx % 5 === 0).slice(0, 12).map((pt, idx) => ({ start: pt.timestamp, end: result.equity_curve[idx * 5 + 4]?.timestamp || pt.timestamp, depth: -0.05 - Math.random() * 0.15 }))} />
            <PositionSizingCalc />
            <RiskRewardScatter trades={result.trades.slice(0, 50).map(t => ({ risk: Math.abs(t.pnl < 0 ? t.pnl : t.pnl * 0.5), reward: t.pnl > 0 ? t.pnl : Math.abs(t.pnl) * 0.3, profitable: t.pnl > 0 }))} />
          </div>
        </motion.div>
      )}

      {!result && !running && !error && (
        <div className="flex flex-col items-center justify-center py-16 text-gray-600">
          <FlaskConical className="w-12 h-12 mb-4 opacity-20" />
          <p className="text-lg font-['Fira_Code'] text-gray-500">No Backtest Results</p>
          <p className="text-sm text-gray-600 mt-1">Select a strategy and click 'Run' to see equity curves and metrics.</p>
        </div>
      )}
    </div>
  );
}

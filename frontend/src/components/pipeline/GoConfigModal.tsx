import { useState, useEffect, useCallback } from 'react';
import { Database, Wifi } from 'lucide-react';
import api from '../../api/client';
import type { StrategyInfo } from '../../types';

interface GoConfigModalProps {
  onClose: () => void;
}

interface CsvFileInfo {
  filename: string;
  path: string;
  size_mb: number;
  bars: number;
  start_date: string | null;
  end_date: string | null;
}

const TIMEFRAMES = [
  { value: '1m', label: '1 min' },
  { value: '5m', label: '5 min' },
  { value: '15m', label: '15 min' },
  { value: '1h', label: '1 hour' },
  { value: '1d', label: '1 day' },
];

export function GoConfigModal({ onClose }: GoConfigModalProps) {
  const [strategies, setStrategies] = useState<StrategyInfo[]>([]);
  const [strategyId, setStrategyId] = useState('');
  const [dataSource, setDataSource] = useState<'csv' | 'live'>('csv');
  const [csvFiles, setCsvFiles] = useState<CsvFileInfo[]>([]);
  const [selectedCsv, setSelectedCsv] = useState('');
  const [ticker, setTicker] = useState('ES_15min');
  const [timeframe, setTimeframe] = useState('1h');
  const [startDate, setStartDate] = useState('2020-01-01');
  const [endDate, setEndDate] = useState('2024-01-01');
  const [runWalkForward, setRunWalkForward] = useState(true);
  const [trainSize, setTrainSize] = useState(252);
  const [testSize, setTestSize] = useState(63);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);
  const [testing, setTesting] = useState(false);

  // Load strategies
  useEffect(() => {
    api.get('/strategies').then((res) => {
      setStrategies(res.data);
      if (res.data.length > 0 && !strategyId) {
        setStrategyId(res.data[0].id);
      }
    }).catch(() => {});
  }, []);

  // Load CSV files
  useEffect(() => {
    api.get('/data/csv-files').then((res) => {
      setCsvFiles(res.data);
      if (res.data.length > 0 && !selectedCsv) {
        setSelectedCsv(res.data[0].filename);
        setTicker(res.data[0].filename.replace('.csv', ''));
      }
    }).catch(() => {});
  }, []);

  // Sync ticker when data source or CSV selection changes
  useEffect(() => {
    if (dataSource === 'csv' && selectedCsv) {
      setTicker(selectedCsv.replace('.csv', ''));
    } else if (dataSource === 'live') {
      setTicker('NQ=F');
      setTestResult(null);
    }
  }, [dataSource, selectedCsv]);

  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    if (e.key === 'Escape' && !loading) onClose();
  }, [onClose, loading]);

  useEffect(() => {
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [handleKeyDown]);

  const testConnection = useCallback(async () => {
    if (!ticker) return;
    setTesting(true); setTestResult(null);
    try {
      const res = await api.get(`/data/test/${encodeURIComponent(ticker)}`);
      setTestResult(res.data.success
        ? { success: true, message: `${res.data.ticker} — Last close: $${res.data.last_close} (${res.data.date_range})` }
        : { success: false, message: res.data.error });
    } catch { setTestResult({ success: false, message: 'Connection failed' }); }
    finally { setTesting(false); }
  }, [ticker]);

  const handleSubmit = async () => {
    if (!strategyId) return;
    setLoading(true);
    setError(null);

    const tickerList = dataSource === 'csv'
      ? [ticker]
      : ticker.split(',').map((t) => t.trim()).filter(Boolean);

    try {
      await api.post('/pipeline/go', {
        strategy_id: strategyId,
        tickers: tickerList,
        start_date: startDate,
        end_date: endDate,
        data_source: dataSource,
        timeframe: dataSource === 'live' ? timeframe : undefined,
        walkforward_config: runWalkForward
          ? {
              strategy_id: strategyId,
              tickers: tickerList,
              train_size: trainSize,
              test_size: testSize,
            }
          : undefined,
      });
      onClose();
    } catch (err: unknown) {
      if (err && typeof err === 'object' && 'response' in err) {
        const axiosErr = err as { response?: { data?: { detail?: string } } };
        setError(axiosErr.response?.data?.detail || 'Pipeline start failed');
      } else {
        setError('Pipeline start failed');
      }
    }
    setLoading(false);
  };

  const selectedCsvInfo = csvFiles.find(f => f.filename === selectedCsv);

  const formatDate = (iso: string | null) => {
    if (!iso) return '—';
    try { return new Date(iso).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' }); }
    catch { return iso; }
  };

  const inputClass = 'bg-gray-800 border border-gray-600 rounded px-3 py-1.5 text-sm text-white focus:border-blue-500 focus:outline-none w-full';

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50" onClick={loading ? undefined : onClose}>
      <div className="bg-gray-800 border border-gray-700 rounded-lg p-6 w-full max-w-lg mx-4" onClick={(e) => e.stopPropagation()}>
        <h3 className="text-lg font-bold text-white mb-4">Run Pipeline</h3>

        <div className="space-y-4">
          {/* Strategy */}
          <div>
            <label className="block text-xs text-gray-500 mb-1">Strategy</label>
            <select
              value={strategyId}
              onChange={(e) => setStrategyId(e.target.value)}
              className={inputClass}
            >
              {strategies.map((s) => (
                <option key={s.id} value={s.id}>{s.name} (v{s.version})</option>
              ))}
            </select>
          </div>

          {/* Data Source Toggle */}
          <div>
            <label className="block text-xs text-gray-500 mb-1">Data Source</label>
            <div className="flex items-center rounded-full p-0.5" style={{ background: 'rgba(255,255,255,0.06)' }}>
              <button
                onClick={() => setDataSource('csv')}
                className="flex-1 px-4 py-1.5 rounded-full text-sm font-medium transition-all cursor-pointer flex items-center justify-center gap-1.5"
                style={dataSource === 'csv'
                  ? { background: 'linear-gradient(135deg, #22C55E, #06B6D4)', color: '#020617' }
                  : { color: 'rgba(255,255,255,0.4)' }}
              >
                <Database className="w-3.5 h-3.5" /> CSV File
              </button>
              <button
                onClick={() => setDataSource('live')}
                className="flex-1 px-4 py-1.5 rounded-full text-sm font-medium transition-all cursor-pointer flex items-center justify-center gap-1.5"
                style={dataSource === 'live'
                  ? { background: 'linear-gradient(135deg, #F59E0B, #EF4444)', color: '#020617' }
                  : { color: 'rgba(255,255,255,0.4)' }}
              >
                <Wifi className="w-3.5 h-3.5" /> Live Ticker
              </button>
            </div>
          </div>

          {/* CSV mode: dropdown */}
          {dataSource === 'csv' && (
            <div>
              <label className="block text-xs text-gray-500 mb-1">CSV Data File</label>
              <select
                value={selectedCsv}
                onChange={(e) => setSelectedCsv(e.target.value)}
                className={inputClass}
              >
                <option value="">Select CSV...</option>
                {csvFiles.map((f) => (
                  <option key={f.filename} value={f.filename}>
                    {f.filename} ({f.bars.toLocaleString()} bars)
                  </option>
                ))}
              </select>
              {selectedCsvInfo?.start_date && (
                <div className="mt-2 bg-gray-900/50 rounded px-3 py-2">
                  <div className="flex items-center justify-between text-[10px] text-gray-500">
                    <span>Timeline</span>
                    <span>{selectedCsvInfo.size_mb} MB</span>
                  </div>
                  <div className="flex items-center gap-2 mt-1">
                    <span className="text-xs text-green-400">{formatDate(selectedCsvInfo.start_date)}</span>
                    <div className="flex-1 h-px bg-gray-700" />
                    <span className="text-xs text-amber-400">{formatDate(selectedCsvInfo.end_date)}</span>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Live mode: ticker input + timeframe */}
          {dataSource === 'live' && (
            <>
              <div>
                <label className="block text-xs text-gray-500 mb-1">Ticker Symbol</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={ticker}
                    onChange={(e) => { setTicker(e.target.value); setTestResult(null); }}
                    placeholder="NQ=F"
                    className={inputClass + ' flex-1'}
                  />
                  <button
                    onClick={testConnection}
                    disabled={testing || !ticker}
                    className="px-3 py-1.5 bg-gray-700 hover:bg-gray-600 text-gray-300 text-sm rounded transition-colors cursor-pointer whitespace-nowrap disabled:opacity-30"
                  >
                    {testing ? '...' : 'Test'}
                  </button>
                </div>
                {testResult && (
                  <p className="text-xs mt-1" style={{ color: testResult.success ? '#22C55E' : '#EF4444' }}>
                    {testResult.message}
                  </p>
                )}
              </div>
              <div>
                <label className="block text-xs text-gray-500 mb-1">Timeframe</label>
                <select value={timeframe} onChange={(e) => setTimeframe(e.target.value)} className={inputClass}>
                  {TIMEFRAMES.map((tf) => (
                    <option key={tf.value} value={tf.value}>{tf.label}</option>
                  ))}
                </select>
              </div>
            </>
          )}

          {/* Date range */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-gray-500 mb-1">Start Date</label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className="block text-xs text-gray-500 mb-1">End Date</label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>

          {/* Walk-forward toggle */}
          <div>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={runWalkForward}
                onChange={(e) => setRunWalkForward(e.target.checked)}
                className="accent-blue-500"
              />
              <span className="text-sm text-gray-300">Include Walk-Forward</span>
            </label>
          </div>

          {/* WF params */}
          {runWalkForward && (
            <div className="grid grid-cols-2 gap-4 pl-6">
              <div>
                <label className="block text-xs text-gray-500 mb-1">Train Size (bars)</label>
                <input
                  type="number"
                  value={trainSize}
                  onChange={(e) => setTrainSize(Number(e.target.value))}
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-xs text-gray-500 mb-1">Test Size (bars)</label>
                <input
                  type="number"
                  value={testSize}
                  onChange={(e) => setTestSize(Number(e.target.value))}
                  className={inputClass}
                />
              </div>
            </div>
          )}

          {/* Error */}
          {error && (
            <div className="bg-red-900/30 border border-red-700 rounded px-3 py-2 text-sm text-red-400">
              {error}
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="flex gap-3 justify-end mt-6">
          <button
            onClick={onClose}
            disabled={loading}
            className="px-4 py-1.5 bg-gray-700 hover:bg-gray-600 text-gray-300 text-sm rounded transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleSubmit}
            disabled={loading || !strategyId}
            className="px-6 py-1.5 bg-green-600 hover:bg-green-500 text-white text-sm rounded font-medium transition-colors disabled:opacity-50"
          >
            {loading ? 'Starting...' : 'Run Pipeline'}
          </button>
        </div>
      </div>
    </div>
  );
}
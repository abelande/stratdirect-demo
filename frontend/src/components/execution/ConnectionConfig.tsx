import { useState, useEffect, useCallback } from 'react';
import api from '../../api/client';
import { useExecutionStore } from '../../store/executionStore';
import type { StrategyInfo } from '../../types';

export function ConnectionConfig() {
  const { isConnected, isTrading } = useExecutionStore();

  const [strategies, setStrategies] = useState<StrategyInfo[]>([]);
  const [strategyId, setStrategyId] = useState('');
  const [ticker, setTicker] = useState('ES_15min');
  const [interval, setInterval] = useState(900);
  const [paperMode, setPaperMode] = useState(true);
  const [loading, setLoading] = useState(false);
  const [showLiveConfirm, setShowLiveConfirm] = useState(false);

  useEffect(() => {
    api.get('/strategies').then((res) => {
      setStrategies(res.data);
      if (res.data.length > 0 && !strategyId) {
        setStrategyId(res.data[0].id);
      }
    }).catch(() => {});
  }, []);

  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    if (e.key === 'Escape') setShowLiveConfirm(false);
  }, []);

  useEffect(() => {
    if (showLiveConfirm) {
      document.addEventListener('keydown', handleKeyDown);
      return () => document.removeEventListener('keydown', handleKeyDown);
    }
  }, [showLiveConfirm, handleKeyDown]);

  const handleConnect = async () => {
    setLoading(true);
    try {
      await api.post('/execution/connect', {
        username: '',
        password: '',
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Connection failed';
      useExecutionStore.getState().setError(msg);
    }
    setLoading(false);
  };

  const handleStart = async () => {
    setLoading(true);
    try {
      await api.post('/execution/start', {
        strategy_id: strategyId,
        ticker,
        interval_seconds: interval,
        paper_mode: paperMode,
      });
      useExecutionStore.getState().setError(null);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Start failed';
      useExecutionStore.getState().setError(msg);
    }
    setLoading(false);
  };

  const handleStop = async () => {
    setLoading(true);
    try {
      await api.post('/execution/stop');
    } catch {
      // ignore
    }
    setLoading(false);
  };

  const handlePaperToggle = (checked: boolean) => {
    if (!checked) {
      setShowLiveConfirm(true);
    } else {
      setPaperMode(true);
    }
  };

  const confirmLive = () => {
    setPaperMode(false);
    setShowLiveConfirm(false);
  };

  const inputClass = 'bg-gray-800 border border-gray-600 rounded px-3 py-1.5 text-sm text-white focus:border-blue-500 focus:outline-none';

  return (
    <div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-4">
        {/* Strategy */}
        <div>
          <label className="block text-xs text-gray-500 mb-1">Strategy</label>
          <select
            value={strategyId}
            onChange={(e) => setStrategyId(e.target.value)}
            className={inputClass + ' w-full'}
            disabled={isTrading}
          >
            {strategies.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        </div>

        {/* Ticker */}
        <div>
          <label className="block text-xs text-gray-500 mb-1">Ticker</label>
          <input
            type="text"
            value={ticker}
            onChange={(e) => setTicker(e.target.value)}
            className={inputClass + ' w-full'}
            disabled={isTrading}
          />
        </div>

        {/* Interval */}
        <div>
          <label className="block text-xs text-gray-500 mb-1">Interval (sec)</label>
          <select
            value={interval}
            onChange={(e) => setInterval(Number(e.target.value))}
            className={inputClass + ' w-full'}
            disabled={isTrading}
          >
            <option value={60}>60s (1 min)</option>
            <option value={300}>300s (5 min)</option>
            <option value={900}>900s (15 min)</option>
            <option value={3600}>3600s (1 hr)</option>
          </select>
        </div>

        {/* Paper mode toggle */}
        <div>
          <label className="block text-xs text-gray-500 mb-1">Mode</label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={paperMode}
              onChange={(e) => handlePaperToggle(e.target.checked)}
              className="accent-green-500"
              disabled={isTrading}
            />
            <span className="text-sm text-gray-300">Paper Mode</span>
          </label>
        </div>
      </div>

      {/* Action buttons */}
      <div className="flex items-center gap-3">
        {!isConnected && (
          <button
            onClick={handleConnect}
            disabled={loading}
            className="px-4 py-1.5 bg-blue-600 hover:bg-blue-500 text-white text-sm rounded font-medium transition-colors disabled:opacity-50"
          >
            {loading ? 'Connecting...' : 'Connect'}
          </button>
        )}

        {isConnected && !isTrading && (
          <button
            onClick={handleStart}
            disabled={loading || !strategyId}
            className="px-4 py-1.5 bg-green-600 hover:bg-green-500 text-white text-sm rounded font-medium transition-colors disabled:opacity-50"
          >
            {loading ? 'Starting...' : 'Start Trading'}
          </button>
        )}

        {isTrading && (
          <button
            onClick={handleStop}
            disabled={loading}
            className="px-4 py-1.5 bg-yellow-600 hover:bg-yellow-500 text-white text-sm rounded font-medium transition-colors disabled:opacity-50"
          >
            {loading ? 'Stopping...' : 'Stop Trading'}
          </button>
        )}
      </div>

      {/* Live mode confirmation dialog */}
      {showLiveConfirm && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50" onClick={() => setShowLiveConfirm(false)}>
          <div className="bg-gray-800 border border-red-500 rounded-lg p-6 max-w-sm mx-4" onClick={(e) => e.stopPropagation()}>
            <h4 className="text-lg font-bold text-red-400 mb-2">Switch to Live Trading?</h4>
            <p className="text-sm text-gray-300 mb-4">
              This will use real money. Make sure your Robinhood credentials are configured in Settings.
            </p>
            <div className="flex gap-3 justify-end">
              <button
                onClick={() => setShowLiveConfirm(false)}
                className="px-4 py-1.5 bg-gray-700 hover:bg-gray-600 text-gray-300 text-sm rounded transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={confirmLive}
                className="px-4 py-1.5 bg-red-600 hover:bg-red-500 text-white text-sm rounded font-medium transition-colors"
              >
                Confirm Live
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

import { useState, useEffect, useCallback } from 'react';
import api from '../../api/client';
import { useExecutionStore } from '../../store/executionStore';

export function KillSwitch() {
  const { isConnected } = useExecutionStore();
  const [showConfirm, setShowConfirm] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    if (e.key === 'Escape' && !loading) setShowConfirm(false);
  }, [loading]);

  useEffect(() => {
    if (showConfirm) {
      document.addEventListener('keydown', handleKeyDown);
      return () => document.removeEventListener('keydown', handleKeyDown);
    }
  }, [showConfirm, handleKeyDown]);

  const handleKill = async () => {
    setLoading(true);
    try {
      await api.post('/execution/kill');
      useExecutionStore.getState().setError(null);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Kill switch failed';
      useExecutionStore.getState().setError(msg);
    }
    setLoading(false);
    setShowConfirm(false);
  };

  return (
    <>
      <button
        onClick={() => setShowConfirm(true)}
        disabled={!isConnected}
        className="px-6 py-2.5 bg-red-700 hover:bg-red-600 text-white rounded font-bold transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
      >
        EMERGENCY CLOSE ALL
      </button>

      {showConfirm && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50" onClick={loading ? undefined : () => setShowConfirm(false)}>
          <div className="bg-gray-800 border border-red-500 rounded-lg p-6 max-w-sm mx-4" onClick={(e) => e.stopPropagation()}>
            <h4 className="text-lg font-bold text-red-400 mb-2">
              Emergency Close All
            </h4>
            <p className="text-sm text-gray-300 mb-4">
              This will immediately stop trading and close all open positions. This
              action cannot be undone.
            </p>
            <div className="flex gap-3 justify-end">
              <button
                onClick={() => setShowConfirm(false)}
                disabled={loading}
                className="px-4 py-1.5 bg-gray-700 hover:bg-gray-600 text-gray-300 text-sm rounded transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleKill}
                disabled={loading}
                className="px-4 py-1.5 bg-red-600 hover:bg-red-500 text-white text-sm rounded font-medium transition-colors disabled:opacity-50"
              >
                {loading ? 'Closing...' : 'Confirm Close All'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

import { useExecutionStore } from '../../store/executionStore';

export function ConnectionStatus() {
  const { isConnected, isTrading, paperMode, accountValue } = useExecutionStore();

  return (
    <div className="flex items-center gap-6 mb-3">
      {/* Connection dot */}
      <div className="flex items-center gap-2">
        <div
          className={`w-3 h-3 rounded-full ${
            isConnected ? 'bg-green-500' : 'bg-red-500'
          }`}
        />
        <span className="text-sm text-gray-300">
          {isConnected ? 'Connected' : 'Disconnected'}
        </span>
      </div>

      {/* Mode badge */}
      <span
        className={`text-xs font-medium px-2 py-0.5 rounded ${
          paperMode
            ? 'bg-green-900/40 text-green-400 border border-green-700'
            : 'bg-red-900/40 text-red-400 border border-red-700'
        }`}
      >
        {paperMode ? 'PAPER' : 'LIVE'}
      </span>

      {/* Trading active */}
      {isTrading && (
        <span className="text-xs text-blue-400 animate-pulse">Trading active</span>
      )}

      {/* Account value */}
      {accountValue !== null && (
        <span className="text-sm text-gray-400 ml-auto">
          Account: <span className="text-white font-medium">${accountValue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
        </span>
      )}
    </div>
  );
}

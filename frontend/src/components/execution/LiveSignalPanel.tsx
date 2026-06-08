import { useExecutionStore } from '../../store/executionStore';

export function LiveSignalPanel() {
  const { currentSignal, signalHistory } = useExecutionStore();

  if (!currentSignal) {
    return (
      <p className="text-gray-500 text-sm">No signal — connect broker and start trading.</p>
    );
  }

  const dirColor =
    currentSignal.signal === 1
      ? 'text-green-400'
      : currentSignal.signal === -1
        ? 'text-red-400'
        : 'text-gray-400';

  return (
    <div>
      {/* Current signal */}
      <div className="flex items-start gap-6 mb-4">
        <div>
          <span className={`text-3xl font-bold ${dirColor}`}>
            {currentSignal.signal_label}
          </span>
          <div className="text-xs text-gray-500 mt-1">{currentSignal.ticker}</div>
        </div>

        <div className="text-sm space-y-1">
          <div className="text-gray-400">
            Confidence:{' '}
            <span className="text-white font-medium">
              {(currentSignal.confidence * 100).toFixed(1)}%
            </span>
          </div>
          {currentSignal.probability !== undefined && (
            <div className="text-gray-400">
              P(bull):{' '}
              <span className="text-white font-medium">
                {(currentSignal.probability * 100).toFixed(1)}%
              </span>
            </div>
          )}
        </div>

        <div className="text-xs text-gray-500 max-w-xs">{currentSignal.reason}</div>
      </div>

      {/* Confidence bar */}
      <div className="mb-4">
        <div className="w-full bg-gray-800 rounded-full h-2">
          <div
            className={`h-2 rounded-full transition-all ${
              currentSignal.signal === 1
                ? 'bg-green-500'
                : currentSignal.signal === -1
                  ? 'bg-red-500'
                  : 'bg-gray-500'
            }`}
            style={{ width: `${currentSignal.confidence * 100}%` }}
          />
        </div>
      </div>

      {/* Component probabilities */}
      {currentSignal.components && Object.keys(currentSignal.components).length > 0 && (
        <div className="mb-4">
          <h4 className="text-xs text-gray-500 uppercase mb-2">Model Components</h4>
          <div className="grid grid-cols-3 gap-2">
            {Object.entries(currentSignal.components).map(([name, prob]) => (
              <div key={name} className="text-xs">
                <span className="text-gray-500">{name}: </span>
                <span className="text-gray-300">{(prob * 100).toFixed(1)}%</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Signal history */}
      {signalHistory.length > 1 && (
        <div>
          <h4 className="text-xs text-gray-500 uppercase mb-2">
            Recent Signals ({signalHistory.length})
          </h4>
          <div className="max-h-40 overflow-y-auto space-y-1">
            {[...signalHistory].reverse().slice(0, 20).map((s, i) => (
              <div key={i} className="flex items-center gap-3 text-xs">
                <span className="text-gray-600 w-36 shrink-0">
                  {new Date(s.timestamp).toLocaleTimeString()}
                </span>
                <span
                  className={`font-medium w-12 ${
                    s.signal === 1
                      ? 'text-green-400'
                      : s.signal === -1
                        ? 'text-red-400'
                        : 'text-gray-400'
                  }`}
                >
                  {s.signal_label}
                </span>
                <span className="text-gray-500">
                  {(s.confidence * 100).toFixed(0)}%
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

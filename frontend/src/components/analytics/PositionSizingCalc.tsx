import { useState } from 'react';

export function PositionSizingCalc() {
  // Kelly Criterion
  const [winRate, setWinRate] = useState(55);
  const [avgWin, setAvgWin] = useState(150);
  const [avgLoss, setAvgLoss] = useState(100);
  
  // Fixed Fractional
  const [riskPct, setRiskPct] = useState(2);
  const [accountSize, setAccountSize] = useState(100000);
  const [stopLoss, setStopLoss] = useState(50);

  // Kelly calculation
  const kellyPct = winRate > 0 && avgLoss > 0
    ? ((winRate / 100) - ((1 - winRate / 100) / (avgWin / avgLoss))) * 100
    : 0;

  // Fixed fractional calculation
  const riskAmount = (accountSize * riskPct) / 100;
  const positionSize = stopLoss > 0 ? Math.floor(riskAmount / stopLoss) : 0;

  return (
    <div className="bg-black border border-gray-700 rounded-lg p-6">
      <h3 className="text-lg font-semibold text-white mb-4">Position Sizing Calculator</h3>
      
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Kelly Criterion */}
        <div className="bg-gray-900 border border-gray-700 rounded-lg p-4">
          <h4 className="text-md font-semibold text-cyan-400 mb-3">Kelly Criterion</h4>
          <div className="space-y-3">
            <div>
              <label className="block text-sm text-gray-400 mb-1">Win Rate (%)</label>
              <input
                type="number"
                value={winRate}
                onChange={(e) => setWinRate(Number(e.target.value))}
                className="w-full bg-gray-800 border border-gray-600 rounded px-3 py-2 text-white text-sm"
              />
            </div>
            <div>
              <label className="block text-sm text-gray-400 mb-1">Avg Win ($)</label>
              <input
                type="number"
                value={avgWin}
                onChange={(e) => setAvgWin(Number(e.target.value))}
                className="w-full bg-gray-800 border border-gray-600 rounded px-3 py-2 text-white text-sm"
              />
            </div>
            <div>
              <label className="block text-sm text-gray-400 mb-1">Avg Loss ($)</label>
              <input
                type="number"
                value={avgLoss}
                onChange={(e) => setAvgLoss(Number(e.target.value))}
                className="w-full bg-gray-800 border border-gray-600 rounded px-3 py-2 text-white text-sm"
              />
            </div>
            <div className="bg-gray-800 border border-cyan-600 rounded-lg p-3 mt-4">
              <div className="text-sm text-gray-400">Kelly Percentage</div>
              <div className="text-2xl font-bold text-cyan-400">
                {kellyPct.toFixed(2)}%
              </div>
              <div className="text-xs text-gray-500 mt-1">
                Recommended: Use 25-50% of Kelly
              </div>
            </div>
          </div>
        </div>

        {/* Fixed Fractional */}
        <div className="bg-gray-900 border border-gray-700 rounded-lg p-4">
          <h4 className="text-md font-semibold text-cyan-400 mb-3">Fixed Fractional</h4>
          <div className="space-y-3">
            <div>
              <label className="block text-sm text-gray-400 mb-1">Account Size ($)</label>
              <input
                type="number"
                value={accountSize}
                onChange={(e) => setAccountSize(Number(e.target.value))}
                className="w-full bg-gray-800 border border-gray-600 rounded px-3 py-2 text-white text-sm"
              />
            </div>
            <div>
              <label className="block text-sm text-gray-400 mb-1">Risk Per Trade (%)</label>
              <input
                type="number"
                value={riskPct}
                onChange={(e) => setRiskPct(Number(e.target.value))}
                className="w-full bg-gray-800 border border-gray-600 rounded px-3 py-2 text-white text-sm"
              />
            </div>
            <div>
              <label className="block text-sm text-gray-400 mb-1">Stop Loss ($/contract)</label>
              <input
                type="number"
                value={stopLoss}
                onChange={(e) => setStopLoss(Number(e.target.value))}
                className="w-full bg-gray-800 border border-gray-600 rounded px-3 py-2 text-white text-sm"
              />
            </div>
            <div className="bg-gray-800 border border-cyan-600 rounded-lg p-3 mt-4">
              <div className="text-sm text-gray-400">Position Size</div>
              <div className="text-2xl font-bold text-cyan-400">
                {positionSize} contracts
              </div>
              <div className="text-xs text-gray-500 mt-1">
                Risk: ${riskAmount.toFixed(2)}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

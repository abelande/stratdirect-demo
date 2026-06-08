import Plot from 'react-plotly.js';

interface Trade {
  risk: number;
  reward: number;
  profitable: boolean;
}

interface RiskRewardScatterProps {
  trades: Trade[];
}

export function RiskRewardScatter({ trades }: RiskRewardScatterProps) {
  const profitableTrades = trades.filter(t => t.profitable);
  const losingTrades = trades.filter(t => !t.profitable);

  const profitTrace = {
    x: profitableTrades.map(t => t.risk),
    y: profitableTrades.map(t => t.reward),
    type: 'scatter' as const,
    mode: 'markers' as const,
    name: 'Profitable',
    marker: { color: '#10B981', size: 8 },
  };

  const lossTrace = {
    x: losingTrades.map(t => t.risk),
    y: losingTrades.map(t => t.reward),
    type: 'scatter' as const,
    mode: 'markers' as const,
    name: 'Loss',
    marker: { color: '#EF4444', size: 8 },
  };

  return (
    <div className="bg-black border border-gray-700 rounded-lg p-6">
      <h3 className="text-lg font-semibold text-white mb-4">Risk/Reward Scatter</h3>
      
      {trades.length === 0 ? (
        <div className="text-center py-8 text-gray-500">No trade data available</div>
      ) : (
        <Plot
          data={[profitTrace, lossTrace]}
          layout={{
            paper_bgcolor: '#000000',
            plot_bgcolor: '#111827',
            font: { color: '#9CA3AF' },
            xaxis: {
              title: { text: 'Risk ($)' },
              gridcolor: '#374151',
              zerolinecolor: '#4B5563',
            },
            yaxis: {
              title: { text: 'Reward ($)' },
              gridcolor: '#374151',
              zerolinecolor: '#4B5563',
            },
            legend: {
              x: 1,
              xanchor: 'right',
              y: 1,
            },
            margin: { l: 60, r: 20, t: 20, b: 60 },
          }}
          config={{ displayModeBar: false }}
          style={{ width: '100%', height: '300px' }}
        />
      )}
    </div>
  );
}

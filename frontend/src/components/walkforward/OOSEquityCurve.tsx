import Plot from 'react-plotly.js';

interface Props {
  curve: { timestamp: string; equity: number }[];
}

export function OOSEquityCurve({ curve }: Props) {
  if (curve.length === 0) return null;

  const trace = {
    x: curve.map((p) => p.timestamp),
    y: curve.map((p) => p.equity),
    type: 'scatter' as const,
    mode: 'lines' as const,
    name: 'OOS Equity',
    line: { color: '#8b5cf6', width: 2 },
    fill: 'tozeroy' as const,
    fillcolor: 'rgba(139, 92, 246, 0.08)',
  };

  return (
    <Plot
      data={[trace]}
      layout={{
        title: { text: 'Out-of-Sample Equity Curve', font: { color: '#e5e7eb' } },
        paper_bgcolor: 'transparent',
        plot_bgcolor: 'transparent',
        font: { color: '#9ca3af' },
        xaxis: { gridcolor: '#374151', linecolor: '#4b5563' },
        yaxis: {
          title: { text: 'Equity ($)' },
          gridcolor: '#374151',
          linecolor: '#4b5563',
        },
        margin: { t: 50, r: 20, b: 50, l: 70 },
        hovermode: 'x unified',
      }}
      config={{ responsive: true, displayModeBar: false }}
      style={{ width: '100%', height: '350px' }}
    />
  );
}

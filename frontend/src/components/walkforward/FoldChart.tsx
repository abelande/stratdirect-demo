import Plot from 'react-plotly.js';
import type { WalkForwardFold } from '../../types';

interface Props {
  folds: WalkForwardFold[];
}

export function FoldChart({ folds }: Props) {
  const foldNums = folds.map((f) => `Fold ${f.fold_number}`);

  const sharpeTrace = {
    x: foldNums,
    y: folds.map((f) => f.sharpe),
    type: 'bar' as const,
    name: 'Sharpe',
    marker: { color: folds.map((f) => f.sharpe >= 0 ? '#22c55e' : '#ef4444') },
    yaxis: 'y' as const,
  };

  const pnlTrace = {
    x: foldNums,
    y: folds.map((f) => f.total_pnl),
    type: 'scatter' as const,
    mode: 'lines+markers' as const,
    name: 'PnL ($)',
    line: { color: '#3b82f6', width: 2 },
    marker: { size: 6 },
    yaxis: 'y2' as const,
  };

  return (
    <Plot
      data={[sharpeTrace, pnlTrace]}
      layout={{
        title: { text: 'Fold-by-Fold OOS Performance', font: { color: '#e5e7eb' } },
        paper_bgcolor: 'transparent',
        plot_bgcolor: 'transparent',
        font: { color: '#9ca3af' },
        xaxis: { gridcolor: '#374151' },
        yaxis: {
          title: { text: 'Sharpe Ratio' },
          gridcolor: '#374151',
          side: 'left',
        },
        yaxis2: {
          title: { text: 'PnL ($)' },
          overlaying: 'y',
          side: 'right',
          gridcolor: '#374151',
        },
        legend: { x: 0, y: 1.12, orientation: 'h' },
        margin: { t: 50, r: 70, b: 60, l: 70 },
        bargap: 0.3,
      }}
      config={{ responsive: true, displayModeBar: false }}
      style={{ width: '100%', height: '350px' }}
    />
  );
}

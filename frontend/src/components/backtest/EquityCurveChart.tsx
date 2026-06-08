import Plot from 'react-plotly.js';
import type { BacktestResult } from '../../types';

interface Props {
  result: BacktestResult;
}

export function EquityCurveChart({ result }: Props) {
  const strategyTrace = {
    x: result.equity_curve.map((p) => p.timestamp),
    y: result.equity_curve.map((p) => p.equity),
    type: 'scatter' as const,
    mode: 'lines' as const,
    name: result.strategy_id,
    line: { 
      color: '#22C55E', 
      width: 2.5,
      shape: 'spline' as const 
    },
    hovertemplate: '<b>%{y:$,.2f}</b><br>%{x}<extra></extra>',
  };

  const buyHoldTrace = {
    x: result.buy_hold_curve.map((p) => p.timestamp),
    y: result.buy_hold_curve.map((p) => p.value),
    type: 'scatter' as const,
    mode: 'lines' as const,
    name: 'Buy & Hold',
    line: { 
      color: '#475569', 
      width: 2, 
      dash: 'dash' as const 
    },
    hovertemplate: '<b>%{y:$,.2f}</b><br>%{x}<extra></extra>',
  };

  return (
    <div className="bg-primary border border-secondary rounded-xl p-4">
      <Plot
        data={[strategyTrace, buyHoldTrace]}
        layout={{
          title: { 
            text: 'Equity Curve', 
            font: { 
              color: '#F8FAFC', 
              family: 'Fira Code, monospace',
              size: 16,
              weight: 600
            } 
          },
          paper_bgcolor: '#0F172A',
          plot_bgcolor: '#020617',
          font: { 
            color: '#94A3B8',
            family: 'Fira Sans, sans-serif'
          },
          xaxis: {
            gridcolor: '#1E293B',
            linecolor: '#334155',
            zerolinecolor: '#334155',
            tickfont: { family: 'Fira Code, monospace', size: 11 }
          },
          yaxis: {
            title: { 
              text: 'Portfolio Value ($)',
              font: { family: 'Fira Code, monospace' }
            },
            gridcolor: '#1E293B',
            linecolor: '#334155',
            zerolinecolor: '#334155',
            tickfont: { family: 'Fira Code, monospace', size: 11 }
          },
          legend: { 
            x: 0, 
            y: 1.15, 
            orientation: 'h',
            bgcolor: 'transparent',
            font: { family: 'Fira Sans, sans-serif' }
          },
          margin: { t: 60, r: 20, b: 50, l: 80 },
          hovermode: 'x unified',
          hoverlabel: {
            bgcolor: '#0F172A',
            bordercolor: '#22C55E',
            font: { family: 'Fira Code, monospace', color: '#F8FAFC' }
          },
        }}
        config={{ 
          responsive: true, 
          displayModeBar: false,
          displaylogo: false
        }}
        style={{ width: '100%', height: '450px' }}
      />
    </div>
  );
}

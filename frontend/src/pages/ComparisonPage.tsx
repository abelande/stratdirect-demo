import { useState, useEffect, useCallback } from 'react';
import { Plus, X, AlertTriangle, GitCompareArrows } from 'lucide-react';
import { motion } from 'framer-motion';
import Plot from 'react-plotly.js';
import {
  comparePortfolio,
  compareVsSaved,
  getSavedRuns,
  type PortfolioHolding,
  type PortfolioComparisonResult,
  type VsSavedResult,
} from '../api/comparison';

interface HoldingRow extends PortfolioHolding {
  inputMode: 'shares' | 'market_value';
}

const COLORS = ['#22C55E', '#06B6D4', '#F59E0B', '#EF4444', '#8B5CF6', '#EC4899', '#14B8A6', '#F97316'];

const inputClass = "rounded-lg px-3 py-2 text-white text-sm font-['Fira_Code'] transition-all";
const inputStyle: React.CSSProperties = { background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)' };

function defaultRow(): HoldingRow {
  return { ticker: '', date_bought: '2025-01-01', date_held_to: '2026-01-01', time_bought: '09:30', time_held_to: '16:00', use_time: false, shares: 100, market_value: undefined, inputMode: 'shares' };
}

export function ComparisonPage() {
  const [rows, setRows] = useState<HoldingRow[]>([defaultRow()]);
  const [includeSims, setIncludeSims] = useState(false);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<PortfolioComparisonResult | null>(null);
  const [vsResult, setVsResult] = useState<VsSavedResult | null>(null);
  const [savedRuns, setSavedRuns] = useState<{ backtest: { run_id: string }[]; walkforward: { run_id: string }[] }>({ backtest: [], walkforward: [] });
  const [selectedSaved, setSelectedSaved] = useState<string>('');
  const [selectedRunType, setSelectedRunType] = useState<string>('backtest');

  useEffect(() => { getSavedRuns().then(setSavedRuns).catch(() => {}); }, []);

  const updateRow = useCallback((idx: number, patch: Partial<HoldingRow>) => {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  }, []);
  const addRow = () => setRows((prev) => [...prev, defaultRow()]);
  const removeRow = (idx: number) => setRows((prev) => prev.filter((_, i) => i !== idx));

  const buildHoldings = (): PortfolioHolding[] =>
    rows.filter((r) => r.ticker.trim()).map((r) => ({
      ticker: r.ticker.trim().toUpperCase(), date_bought: r.date_bought, date_held_to: r.date_held_to,
      time_bought: r.use_time ? r.time_bought : undefined, time_held_to: r.use_time ? r.time_held_to : undefined,
      use_time: r.use_time, shares: r.inputMode === 'shares' ? r.shares : undefined,
      market_value: r.inputMode === 'market_value' ? r.market_value : undefined,
    }));

  const handleCalculate = async () => {
    const holdings = buildHoldings();
    if (!holdings.length) { setError('Add at least one holding with a ticker'); return; }
    setRunning(true); setError(null); setResult(null); setVsResult(null);
    try {
      if (selectedSaved) {
        const res = await compareVsSaved({ run_id: selectedSaved, run_type: selectedRunType, holdings, include_simulations: includeSims });
        setVsResult(res); setResult(res.portfolio);
      } else {
        const res = await comparePortfolio({ holdings, include_simulations: includeSims });
        setResult(res);
      }
    } catch (e: unknown) { setError(e instanceof Error ? e.message : 'Comparison failed'); }
    finally { setRunning(false); }
  };

  // Format descriptive run_id for display:
  // e.g. "backtest_ES_15min_2020-01-01_2024-01-01_20260312_a3f2c1"
  // →    "Backtest | ES_15min | 2020-01-01 → 2024-01-01 | Mar 12, 2026"
  const formatRunLabel = (runId: string, type: string): string => {
    // New format: {module}_{ticker}_{start}_{end}_{YYYYMMDD}_{hash}
    // Match date-like segments (YYYY-MM-DD)
    const dateMatches = runId.match(/\d{4}-\d{2}-\d{2}/g);
    const testDateMatch = runId.match(/_(\d{8})_[a-f0-9]{6}$/);

    // Extract ticker: everything between first underscore (after module) and the first date
    const prefix = type + '_';
    let ticker = runId;
    if (runId.startsWith(prefix)) {
      const rest = runId.slice(prefix.length);
      const dateIdx = rest.search(/\d{4}-\d{2}-\d{2}/);
      ticker = dateIdx > 0 ? rest.slice(0, dateIdx - 1) : rest.split('_')[0];
    }

    const label = type.charAt(0).toUpperCase() + type.slice(1);

    if (dateMatches && dateMatches.length >= 2 && testDateMatch) {
      const testDate = testDateMatch[1];
      const yr = testDate.slice(0, 4);
      const mo = testDate.slice(4, 6);
      const dy = testDate.slice(6, 8);
      const formatted = new Date(`${yr}-${mo}-${dy}`).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
      return `${label} | ${ticker} | ${dateMatches[0]} → ${dateMatches[1]} | ${formatted}`;
    }

    // Fallback: just show run_id
    return runId;
  };

  const savedOptions = [
    ...savedRuns.backtest.map((r: any) => {
      const dateMatches = r.run_id.match(/\d{4}-\d{2}-\d{2}/g) || [];
      return { id: r.run_id, type: 'backtest', label: formatRunLabel(r.run_id, 'backtest'), start_date: dateMatches[0] || '', end_date: dateMatches[1] || '' };
    }),
    ...savedRuns.walkforward.map((r: any) => {
      const dateMatches = r.run_id.match(/\d{4}-\d{2}-\d{2}/g) || [];
      return { id: r.run_id, type: 'walkforward', label: formatRunLabel(r.run_id, 'walkforward'), start_date: dateMatches[0] || '', end_date: dateMatches[1] || '' };
    }),
  ];

  const checkDateMismatch = (): boolean => {
    if (!selectedSaved || !rows.length) return false;
    const sel = savedOptions.find(o => o.id === selectedSaved);
    if (!sel?.start_date || !sel?.end_date) return false;
    const ss = new Date(sel.start_date), se = new Date(sel.end_date);
    for (const row of rows) {
      if (!row.ticker.trim()) continue;
      if (new Date(row.date_held_to) >= ss && new Date(row.date_bought) <= se) return false;
    }
    return true;
  };
  const dateMismatch = checkDateMismatch();

  return (
    <div className="space-y-6">
      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
        <h1 className="text-2xl font-bold font-['Fira_Code'] text-gradient-amber">Comparisons</h1>
      </motion.div>

      {/* Saved run selector */}
      <div className="glass rounded-xl p-5">
        <label className="block text-xs text-gray-500 mb-2 font-['Fira_Code'] uppercase tracking-wider">Compare against saved result (optional)</label>
        <select className={inputClass + ' w-full'} style={inputStyle} value={selectedSaved}
          onChange={(e) => { const val = e.target.value; setSelectedSaved(val); const opt = savedOptions.find(o => o.id === val); if (opt) setSelectedRunType(opt.type); }}>
          <option value="">None \u2014 portfolio only</option>
          {savedOptions.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
        </select>
      </div>

      {dateMismatch && (
        <div className="rounded-lg p-4 text-sm flex items-center gap-2" style={{ background: 'rgba(245,158,11,0.08)', border: '1px solid rgba(245,158,11,0.2)', color: '#FCD34D' }}>
          <AlertTriangle className="w-4 h-4 shrink-0" style={{ color: '#F59E0B' }} />
          <span>Date ranges do not overlap. Combined view may not align.</span>
        </div>
      )}

      {/* Holdings table */}
      <div className="glass rounded-xl p-5">
        <h3 className="text-base font-bold text-white mb-4 font-['Fira_Code']">Holdings</h3>
        <div className="space-y-3">
          {rows.map((row, idx) => (
            <div key={idx} className="rounded-lg p-3 space-y-2" style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.04)' }}>
              <div className="grid grid-cols-[1fr_1.5fr_1.5fr_1.2fr_auto] gap-2 items-end">
                <div>
                  {idx === 0 && <label className="block text-[10px] text-gray-600 mb-1 uppercase tracking-wider">Ticker</label>}
                  <input className={inputClass + ' w-full'} style={inputStyle} placeholder="AAPL" value={row.ticker} onChange={(e) => updateRow(idx, { ticker: e.target.value })} />
                </div>
                <div>
                  {idx === 0 && <label className="block text-[10px] text-gray-600 mb-1 uppercase tracking-wider">Date Bought</label>}
                  <input type="date" className={inputClass + ' w-full'} style={inputStyle} value={row.date_bought} onChange={(e) => updateRow(idx, { date_bought: e.target.value })} />
                </div>
                <div>
                  {idx === 0 && <label className="block text-[10px] text-gray-600 mb-1 uppercase tracking-wider">Date Held To</label>}
                  <input type="date" className={inputClass + ' w-full'} style={inputStyle} value={row.date_held_to} onChange={(e) => updateRow(idx, { date_held_to: e.target.value })} />
                </div>
                <div>
                  {idx === 0 && <label className="block text-[10px] text-gray-600 mb-1 uppercase tracking-wider">Qty / Value</label>}
                  <div className="flex gap-1 items-center">
                    <button className="px-2 py-2 rounded text-xs font-medium shrink-0 cursor-pointer" onClick={() => updateRow(idx, { inputMode: row.inputMode === 'shares' ? 'market_value' : 'shares' })}
                      style={row.inputMode === 'shares' ? { background: 'rgba(6,182,212,0.15)', color: '#06B6D4' } : { background: 'rgba(245,158,11,0.15)', color: '#F59E0B' }}>
                      {row.inputMode === 'shares' ? 'Shares' : '$Value'}
                    </button>
                    <input type="number" className={inputClass + ' w-28'} style={inputStyle}
                      value={row.inputMode === 'shares' ? (row.shares ?? '') : (row.market_value ?? '')}
                      onChange={(e) => { const v = e.target.value ? parseFloat(e.target.value) : undefined; if (row.inputMode === 'shares') updateRow(idx, { shares: v }); else updateRow(idx, { market_value: v }); }}
                      placeholder={row.inputMode === 'shares' ? '100' : '10000'} />
                  </div>
                </div>
                <div>
                  {rows.length > 1 && (
                    <button className="p-2 rounded-lg transition-all cursor-pointer" onClick={() => removeRow(idx)}
                      style={{ color: '#EF4444' }} onMouseEnter={e => e.currentTarget.style.background = 'rgba(239,68,68,0.1)'} onMouseLeave={e => e.currentTarget.style.background = ''}>
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-3 pl-2">
                <div className="flex items-center gap-2">
                  <button className="px-3 py-1.5 rounded text-xs font-medium cursor-pointer" onClick={() => updateRow(idx, { use_time: !row.use_time })}
                    style={row.use_time ? { background: 'rgba(6,182,212,0.15)', color: '#06B6D4' } : { background: 'rgba(255,255,255,0.04)', color: 'rgba(255,255,255,0.3)' }}>
                    {row.use_time ? 'Time ON' : 'Time OFF'}
                  </button>
                </div>
                {row.use_time && (
                  <div className="flex items-center gap-2">
                    <input type="time" className={inputClass + ' w-28'} style={inputStyle} value={row.time_bought || '09:30'} onChange={(e) => updateRow(idx, { time_bought: e.target.value })} />
                    <span className="text-gray-600 text-xs">\u2192</span>
                    <input type="time" className={inputClass + ' w-28'} style={inputStyle} value={row.time_held_to || '16:00'} onChange={(e) => updateRow(idx, { time_held_to: e.target.value })} />
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
        <button className="mt-3 px-4 py-2 rounded-lg text-sm font-medium transition-all cursor-pointer flex items-center gap-1.5"
          onClick={addRow} style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', color: '#06B6D4' }}>
          <Plus className="w-3.5 h-3.5" /> Add Row
        </button>
      </div>

      {/* Controls */}
      <div className="flex items-center gap-4">
        <label className="flex items-center gap-2 text-sm text-gray-400 cursor-pointer">
          <input type="checkbox" checked={includeSims} onChange={(e) => setIncludeSims(e.target.checked)} style={{ accentColor: '#22C55E' }} />
          Include Simulations (Monte Carlo + EV)
        </label>
        <button
          className="px-6 py-2.5 rounded-lg font-semibold text-sm transition-all cursor-pointer"
          onClick={handleCalculate} disabled={running}
          style={running
            ? { background: 'rgba(255,255,255,0.05)', color: 'rgba(255,255,255,0.3)' }
            : { background: 'linear-gradient(135deg, #22C55E, #06B6D4)', color: '#020617', boxShadow: '0 0 20px rgba(34,197,94,0.2)' }
          }
        >
          {running ? 'Calculating...' : 'Calculate'}
        </button>
      </div>

      {error && (
        <div className="rounded-lg p-4 text-sm" style={{ background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)', color: '#FCA5A5' }}>{error}</div>
      )}

      {/* Results */}
      {result && (
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
          <div className="glass rounded-xl p-5" style={{ boxShadow: '0 0 30px rgba(34,197,94,0.05)' }}>
            <h3 className="text-base font-bold text-white mb-3 font-['Fira_Code']">Equity Curves</h3>
            <EquityCurvesChart result={result} vsResult={vsResult} />
          </div>

          <div className="glass rounded-xl p-5">
            <h3 className="text-base font-bold text-white mb-3 font-['Fira_Code']">Summary Metrics</h3>
            <MetricsTable result={result} />
          </div>

          {vsResult && (
            <div className="glass rounded-xl p-5">
              <h3 className="text-base font-bold text-white mb-3 font-['Fira_Code']">Delta / Alpha</h3>
              <DeltaDisplay delta={vsResult.delta} />
            </div>
          )}

          {result.monte_carlo && (
            <div className="glass rounded-xl p-5" style={{ boxShadow: '0 0 30px rgba(6,182,212,0.05)' }}>
              <h3 className="text-base font-bold text-white mb-3 font-['Fira_Code']">Monte Carlo Simulation</h3>
              <MonteCarloChart mc={result.monte_carlo} />
            </div>
          )}

          {result.ev_distribution && (
            <div className="glass rounded-xl p-5" style={{ boxShadow: '0 0 30px rgba(139,92,246,0.05)' }}>
              <h3 className="text-base font-bold text-white mb-3 font-['Fira_Code']">Return Distribution</h3>
              <EVDistributionChart ev={result.ev_distribution} />
            </div>
          )}
        </motion.div>
      )}

      {!result && !running && !error && (
        <div className="flex flex-col items-center justify-center py-16 text-gray-600">
          <GitCompareArrows className="w-12 h-12 mb-4 opacity-20" />
          <p className="text-lg font-['Fira_Code'] text-gray-500">No Comparison Results</p>
          <p className="text-sm text-gray-600 mt-1">Add holdings and click Calculate to compare.</p>
        </div>
      )}
    </div>
  );
}

/* ---------- Sub-components ---------- */

function EquityCurvesChart({ result, vsResult }: { result: PortfolioComparisonResult; vsResult: VsSavedResult | null }) {
  const traces: Plotly.Data[] = [];
  const tickers = Object.keys(result.per_ticker);
  tickers.forEach((ticker, i) => {
    const td = result.per_ticker[ticker];
    if (td.error || !td.equity_curve?.length) return;
    traces.push({
      x: td.equity_curve.map((p) => p.timestamp), y: td.equity_curve.map((p) => p.pnl),
      type: 'scatter', mode: 'lines', name: ticker,
      line: { color: COLORS[i % COLORS.length], width: 2 },
      hovertemplate: `${ticker}<br>PnL: $%{y:.2f}<extra></extra>`,
    });
  });
  if (result.combined.equity_curve.length && tickers.length > 1) {
    traces.push({
      x: result.combined.equity_curve.map((p) => p.timestamp), y: result.combined.equity_curve.map((p) => p.pnl),
      type: 'scatter', mode: 'lines', name: 'Combined',
      line: { color: '#ffffff', width: 2, dash: 'dash' },
      hovertemplate: 'Combined<br>PnL: $%{y:.2f}<extra></extra>',
    });
  }
  if (vsResult?.saved_run.equity_curve?.length) {
    const curve = vsResult.saved_run.equity_curve;
    const firstEq = curve[0]?.equity ?? 0;
    traces.push({
      x: curve.map((p) => p.timestamp), y: curve.map((p) => (p.equity ?? 0) - firstEq),
      type: 'scatter', mode: 'lines', name: `${vsResult.saved_run.run_type} (saved)`,
      line: { color: '#A78BFA', width: 2, dash: 'dot' },
      hovertemplate: `Saved<br>PnL: $%{y:.2f}<extra></extra>`,
    });
  }

  return (
    <Plot data={traces} layout={{
      height: 400, paper_bgcolor: 'transparent', plot_bgcolor: 'transparent',
      font: { color: '#64748B', family: 'Fira Code' },
      xaxis: { gridcolor: 'rgba(255,255,255,0.04)', linecolor: 'rgba(255,255,255,0.06)' },
      yaxis: { gridcolor: 'rgba(255,255,255,0.04)', linecolor: 'rgba(255,255,255,0.06)', title: { text: 'PnL ($)' }, tickprefix: '$' },
      legend: { orientation: 'h', y: -0.15 }, margin: { l: 60, r: 20, t: 10, b: 40 },
    }} config={{ responsive: true, displayModeBar: false }} useResizeHandler style={{ width: '100%' }} />
  );
}

function MetricsTable({ result }: { result: PortfolioComparisonResult }) {
  const rows = [
    ...Object.entries(result.per_ticker).map(([ticker, td]) => ({ label: ticker, ...td.metrics })),
    { label: 'Combined', ...result.combined.metrics, annualized_return: undefined },
  ];

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-[10px] uppercase tracking-wider font-['Fira_Code']" style={{ color: '#64748B', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
            <th className="text-left py-2 px-3 font-medium">Ticker</th>
            <th className="text-right py-2 px-3 font-medium">Total Return</th>
            <th className="text-right py-2 px-3 font-medium">Ann. Return</th>
            <th className="text-right py-2 px-3 font-medium">Max DD</th>
            <th className="text-right py-2 px-3 font-medium">Sharpe</th>
            <th className="text-right py-2 px-3 font-medium">Total PnL</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.label} className="text-gray-300 transition-colors hover:bg-white/[0.02]" style={{ borderBottom: '1px solid rgba(255,255,255,0.03)' }}>
              <td className="py-2 px-3 font-medium font-['Fira_Code'] text-white">{r.label}</td>
              <td className="text-right py-2 px-3" style={{ color: (r.total_return ?? 0) >= 0 ? '#22C55E' : '#EF4444' }}>{r.total_return?.toFixed(2) ?? '\u2014'}%</td>
              <td className="text-right py-2 px-3">{r.annualized_return != null ? `${r.annualized_return.toFixed(2)}%` : '\u2014'}</td>
              <td className="text-right py-2 px-3" style={{ color: '#EF4444' }}>{r.max_drawdown != null ? `${r.max_drawdown.toFixed(2)}%` : '\u2014'}</td>
              <td className="text-right py-2 px-3 font-['Fira_Code']">{r.sharpe_ratio?.toFixed(4) ?? '\u2014'}</td>
              <td className="text-right py-2 px-3" style={{ color: (r.total_pnl ?? 0) >= 0 ? '#22C55E' : '#EF4444' }}>${r.total_pnl?.toLocaleString() ?? '\u2014'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function DeltaDisplay({ delta }: { delta: VsSavedResult['delta'] }) {
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
      {[
        { label: 'Saved Return', value: `${delta.saved_total_return.toFixed(2)}%`, color: undefined },
        { label: 'Portfolio Return', value: `${delta.portfolio_total_return.toFixed(2)}%`, color: undefined },
        { label: 'Return Delta', value: `${delta.return_delta >= 0 ? '+' : ''}${delta.return_delta.toFixed(2)}%`, color: delta.return_delta >= 0 ? '#22C55E' : '#EF4444' },
        { label: 'Alpha', value: `${delta.alpha >= 0 ? '+' : ''}${delta.alpha.toFixed(2)}%`, color: delta.alpha >= 0 ? '#22C55E' : '#EF4444' },
      ].map((item) => (
        <div key={item.label} className="rounded-lg p-3" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)' }}>
          <div className="text-[10px] text-gray-500 uppercase tracking-wider font-['Fira_Code']">{item.label}</div>
          <div className="text-lg font-bold font-['Fira_Code']" style={{ color: item.color ?? '#F8FAFC' }}>{item.value}</div>
        </div>
      ))}
    </div>
  );
}

function MonteCarloChart({ mc }: { mc: PortfolioComparisonResult['monte_carlo'] }) {
  if (!mc) return null;
  const days = Array.from({ length: mc.n_days + 1 }, (_, i) => i);
  const traces: Plotly.Data[] = [];
  if (mc.bands.p10 && mc.bands.p90) {
    traces.push({ x: days, y: mc.bands.p90, type: 'scatter', mode: 'lines', line: { width: 0 }, showlegend: false, hoverinfo: 'skip' });
    traces.push({ x: days, y: mc.bands.p10, type: 'scatter', mode: 'lines', line: { width: 0 }, fill: 'tonexty', fillcolor: 'rgba(6,182,212,0.08)', name: 'P10-P90', hoverinfo: 'skip' });
  }
  if (mc.bands.p25 && mc.bands.p75) {
    traces.push({ x: days, y: mc.bands.p75, type: 'scatter', mode: 'lines', line: { width: 0 }, showlegend: false, hoverinfo: 'skip' });
    traces.push({ x: days, y: mc.bands.p25, type: 'scatter', mode: 'lines', line: { width: 0 }, fill: 'tonexty', fillcolor: 'rgba(6,182,212,0.15)', name: 'P25-P75', hoverinfo: 'skip' });
  }
  if (mc.bands.p50) {
    traces.push({ x: days, y: mc.bands.p50, type: 'scatter', mode: 'lines', name: 'Median', line: { color: '#06B6D4', width: 2 } });
  }
  return (
    <Plot data={traces} layout={{
      height: 350, paper_bgcolor: 'transparent', plot_bgcolor: 'transparent',
      font: { color: '#64748B', family: 'Fira Code' },
      xaxis: { gridcolor: 'rgba(255,255,255,0.04)', title: { text: 'Days Forward' } },
      yaxis: { gridcolor: 'rgba(255,255,255,0.04)', title: { text: 'Projected Equity ($)' }, tickprefix: '$' },
      legend: { orientation: 'h', y: -0.2 }, margin: { l: 70, r: 20, t: 10, b: 50 },
    }} config={{ responsive: true, displayModeBar: false }} useResizeHandler style={{ width: '100%' }} />
  );
}

function EVDistributionChart({ ev }: { ev: PortfolioComparisonResult['ev_distribution'] }) {
  if (!ev) return null;
  return (
    <div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-4">
        {[
          { label: 'Expected Value', value: `${ev.ev >= 0 ? '+' : ''}${ev.ev.toFixed(2)}%` },
          { label: 'Median', value: `${ev.median >= 0 ? '+' : ''}${ev.median.toFixed(2)}%` },
          { label: '90% CI', value: `${ev.ci_90[0].toFixed(1)}% to ${ev.ci_90[1].toFixed(1)}%` },
          { label: '95% CI', value: `${ev.ci_95[0].toFixed(1)}% to ${ev.ci_95[1].toFixed(1)}%` },
        ].map((item) => (
          <div key={item.label} className="rounded-lg p-3" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)' }}>
            <div className="text-[10px] text-gray-500 uppercase tracking-wider font-['Fira_Code']">{item.label}</div>
            <div className="text-lg font-bold text-white font-['Fira_Code']">{item.value}</div>
          </div>
        ))}
      </div>
      <Plot
        data={[{
          x: ev.histogram.map((b) => (b.bin_start + b.bin_end) / 2),
          y: ev.histogram.map((b) => b.count),
          type: 'bar',
          marker: { color: ev.histogram.map((b) => (b.bin_start + b.bin_end) / 2 >= 0 ? '#22C55E' : '#EF4444') },
          hovertemplate: 'Return: %{x:.1f}%<br>Count: %{y}<extra></extra>',
        }]}
        layout={{
          height: 300, paper_bgcolor: 'transparent', plot_bgcolor: 'transparent',
          font: { color: '#64748B', family: 'Fira Code' },
          xaxis: { gridcolor: 'rgba(255,255,255,0.04)', title: { text: 'Projected Return (%)' }, ticksuffix: '%' },
          yaxis: { gridcolor: 'rgba(255,255,255,0.04)', title: { text: 'Frequency' } },
          bargap: 0.05, margin: { l: 60, r: 20, t: 10, b: 50 },
          shapes: [{ type: 'line', x0: ev.ev, x1: ev.ev, y0: 0, y1: 1, yref: 'paper', line: { color: '#06B6D4', width: 2, dash: 'dash' } }],
        }}
        config={{ responsive: true, displayModeBar: false }} useResizeHandler style={{ width: '100%' }}
      />
    </div>
  );
}

import { useState } from 'react';
import { BookOpen, TrendingUp, AlertTriangle, Target, ChevronDown, ChevronUp } from 'lucide-react';
import { motion } from 'framer-motion';

interface StrategyDetail {
  name: string;
  logic: string;
  indicators: { name: string; description: string; visual: string }[];
  entryRules: string[];
  exitRules: string[];
  riskParams: { param: string; value: string }[];
}

const STRATEGIES: Record<string, StrategyDetail> = {
  'rsi-momentum': {
    name: 'RSI Momentum Strategy',
    logic: 'This strategy identifies overbought and oversold conditions using the Relative Strength Index (RSI). When the market becomes oversold (RSI below 30), we buy expecting a bounce. When it becomes overbought (RSI above 70), we sell to lock in profits.',
    indicators: [
      { name: 'RSI (Relative Strength Index)', description: 'Measures how fast prices are moving up or down on a scale of 0-100. Below 30 means oversold (too much selling), above 70 means overbought (too much buying).', visual: 'Scale: 0 \u2500\u2500\u2500\u2500 30 \u2500\u2500\u2500\u2500 70 \u2500\u2500\u2500\u2500 100' },
      { name: 'Moving Average (14-day)', description: 'The average price over the last 14 days. Helps smooth out price noise and shows the general trend direction.', visual: 'Smooths: zigzag \u2192 smooth line' },
    ],
    entryRules: ['RSI drops below 30 (oversold condition)', 'Price is above the 14-day moving average (confirming uptrend)', 'Volume is above average (strong buying interest)'],
    exitRules: ['RSI rises above 70 (overbought condition)', 'Price drops 2% below entry (stop-loss triggered)', 'Profit target of 5% reached'],
    riskParams: [{ param: 'Stop-Loss', value: '2% below entry price' }, { param: 'Position Size', value: '5% of total portfolio per trade' }, { param: 'Risk/Reward Ratio', value: '1:2.5 (risk $1 to make $2.50)' }],
  },
  'ma-crossover': {
    name: 'Moving Average Crossover',
    logic: 'This strategy uses two moving averages: a fast one (short period) and a slow one (long period). When the fast MA crosses above the slow MA, it signals the start of an uptrend\u2014we buy. When it crosses below, the uptrend is ending\u2014we sell.',
    indicators: [
      { name: 'Fast MA (50-day)', description: 'Reacts quickly to recent price changes. Shows short-term momentum.', visual: 'Fast-moving line' },
      { name: 'Slow MA (200-day)', description: 'Moves slowly, showing the long-term trend. Less sensitive to daily noise.', visual: 'Slow-moving baseline' },
    ],
    entryRules: ['Fast MA crosses above Slow MA (golden cross)', 'Both MAs are trending upward', 'Price is at least 1% above the crossover point'],
    exitRules: ['Fast MA crosses below Slow MA (death cross)', 'Price drops 3% below entry (stop-loss)', 'Trailing stop: lock in profits when price rises'],
    riskParams: [{ param: 'Stop-Loss', value: '3% below entry' }, { param: 'Position Size', value: '10% of portfolio per trade' }, { param: 'Risk/Reward Ratio', value: '1:3 (risk $1 to make $3)' }],
  },
  'bollinger-breakout': {
    name: 'Bollinger Band Breakout',
    logic: 'Bollinger Bands create a channel around the price. When the price breaks above the upper band with strong volume, it signals a potential breakout\u2014we buy. When it breaks below the lower band, we exit.',
    indicators: [
      { name: 'Bollinger Bands (20-day, 2 std dev)', description: 'Three lines: middle (20-day MA), upper and lower (2 standard deviations away). Shows price volatility.', visual: 'Channel that widens during high volatility, narrows during low volatility' },
    ],
    entryRules: ['Price breaks above upper Bollinger Band', 'Volume spike (>150% of average)', 'RSI confirms momentum (>60)'],
    exitRules: ['Price crosses back below upper band', 'Stop-loss at lower band', 'Time-based exit: 5 trading days max hold'],
    riskParams: [{ param: 'Stop-Loss', value: 'Lower Bollinger Band' }, { param: 'Position Size', value: '7% of portfolio' }, { param: 'Risk/Reward Ratio', value: '1:2' }],
  },
};

const SECTION_CONFIG = [
  { key: 'logic', label: 'Strategy Logic', icon: BookOpen, color: '#8B5CF6' },
  { key: 'indicators', label: 'Indicators Used', icon: TrendingUp, color: '#8B5CF6' },
  { key: 'rules', label: 'Entry & Exit Rules', icon: Target, color: '#22C55E' },
  { key: 'risk', label: 'Risk Management', icon: AlertTriangle, color: '#F59E0B' },
] as const;

export function StrategyExplainerPage() {
  const [selectedStrategy, setSelectedStrategy] = useState<string>('rsi-momentum');
  const [expandedSection, setExpandedSection] = useState<string>('logic');

  const strategy = STRATEGIES[selectedStrategy];

  const toggleSection = (section: string) => {
    setExpandedSection(expandedSection === section ? '' : section);
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {/* Header */}
      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}>
        <h1 className="text-3xl font-bold font-['Fira_Code'] text-gradient-green">Strategy Explainer</h1>
        <p className="text-gray-500 text-sm mt-2">Deep dive into strategy mechanics and logic</p>
      </motion.div>

      {/* Strategy Selector */}
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }} className="glass rounded-xl p-6">
        <label className="block text-[10px] font-semibold text-gray-500 mb-3 uppercase tracking-[0.15em] font-['Fira_Code']">
          Select Strategy
        </label>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {Object.keys(STRATEGIES).map((key) => (
            <button
              key={key}
              onClick={() => setSelectedStrategy(key)}
              className="p-4 rounded-lg text-left transition-all duration-200 cursor-pointer"
              style={
                selectedStrategy === key
                  ? {
                      background: 'rgba(34, 197, 94, 0.08)',
                      border: '1px solid rgba(34, 197, 94, 0.3)',
                      boxShadow: '0 0 20px rgba(34, 197, 94, 0.1)',
                    }
                  : {
                      background: 'rgba(255, 255, 255, 0.03)',
                      border: '1px solid rgba(255, 255, 255, 0.06)',
                    }
              }
            >
              <div className={`font-medium font-['Fira_Code'] text-sm ${selectedStrategy === key ? 'text-white' : 'text-gray-400'}`}>
                {STRATEGIES[key].name}
              </div>
            </button>
          ))}
        </div>
      </motion.div>

      {/* Strategy Details — Accordion Panels */}
      <div className="space-y-3">
        {SECTION_CONFIG.map(({ key, label, icon: Icon, color }) => (
          <motion.div
            key={key}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.15 }}
            className="rounded-xl overflow-hidden"
            style={{
              background: 'rgba(255, 255, 255, 0.02)',
              border: expandedSection === key
                ? `1px solid ${color}33`
                : '1px solid rgba(255, 255, 255, 0.06)',
              boxShadow: expandedSection === key ? `0 0 20px ${color}11` : 'none',
              transition: 'all 0.3s ease',
            }}
          >
            <button
              onClick={() => toggleSection(key)}
              className="w-full px-6 py-4 flex items-center justify-between hover:bg-white/[0.02] transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3">
                <Icon className="w-5 h-5" style={{ color }} />
                <h2 className="text-base font-bold text-white font-['Fira_Code']">{label}</h2>
              </div>
              {expandedSection === key
                ? <ChevronUp className="w-4 h-4 text-gray-500" />
                : <ChevronDown className="w-4 h-4 text-gray-500" />
              }
            </button>

            {expandedSection === key && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="px-6 pb-6 pt-2"
              >
                {/* Logic */}
                {key === 'logic' && (
                  <p className="text-gray-300 leading-relaxed">{strategy.logic}</p>
                )}

                {/* Indicators */}
                {key === 'indicators' && (
                  <div className="space-y-4">
                    {strategy.indicators.map((indicator, i) => (
                      <div
                        key={i}
                        className="rounded-lg p-4"
                        style={{
                          background: 'rgba(139, 92, 246, 0.05)',
                          border: '1px solid rgba(139, 92, 246, 0.15)',
                        }}
                      >
                        <h3 className="text-white font-medium mb-2 font-['Fira_Code'] text-sm">{indicator.name}</h3>
                        <p className="text-gray-400 text-sm mb-2">{indicator.description}</p>
                        <div
                          className="px-3 py-2 rounded font-['Fira_Code'] text-xs"
                          style={{
                            background: 'rgba(0, 0, 0, 0.3)',
                            color: '#8B5CF6',
                            border: '1px solid rgba(139, 92, 246, 0.1)',
                          }}
                        >
                          {indicator.visual}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Entry & Exit Rules */}
                {key === 'rules' && (
                  <div className="grid md:grid-cols-2 gap-4">
                    <div
                      className="rounded-lg p-4"
                      style={{
                        background: 'rgba(34, 197, 94, 0.04)',
                        border: '1px solid rgba(34, 197, 94, 0.15)',
                        boxShadow: '0 0 15px rgba(34, 197, 94, 0.05)',
                      }}
                    >
                      <h3 className="text-sm font-medium mb-3 uppercase tracking-wide font-['Fira_Code']" style={{ color: '#22C55E' }}>
                        Entry Conditions
                      </h3>
                      <ul className="space-y-2">
                        {strategy.entryRules.map((rule, i) => (
                          <li key={i} className="flex items-start gap-2 text-gray-300 text-sm">
                            <span className="mt-0.5" style={{ color: '#22C55E' }}>{'\u2713'}</span>
                            <span>{rule}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div
                      className="rounded-lg p-4"
                      style={{
                        background: 'rgba(239, 68, 68, 0.04)',
                        border: '1px solid rgba(239, 68, 68, 0.15)',
                        boxShadow: '0 0 15px rgba(239, 68, 68, 0.05)',
                      }}
                    >
                      <h3 className="text-sm font-medium mb-3 uppercase tracking-wide font-['Fira_Code']" style={{ color: '#EF4444' }}>
                        Exit Conditions
                      </h3>
                      <ul className="space-y-2">
                        {strategy.exitRules.map((rule, i) => (
                          <li key={i} className="flex items-start gap-2 text-gray-300 text-sm">
                            <span className="mt-0.5" style={{ color: '#EF4444' }}>{'\u00D7'}</span>
                            <span>{rule}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )}

                {/* Risk Management */}
                {key === 'risk' && (
                  <div className="space-y-3">
                    {strategy.riskParams.map((param, i) => (
                      <div
                        key={i}
                        className="flex items-center justify-between p-3 rounded-lg"
                        style={{
                          background: 'rgba(245, 158, 11, 0.04)',
                          border: '1px solid rgba(245, 158, 11, 0.12)',
                        }}
                      >
                        <span className="text-gray-400 font-['Fira_Code'] text-sm">{param.param}</span>
                        <span className="text-white font-medium font-['Fira_Code'] text-sm">{param.value}</span>
                      </div>
                    ))}
                  </div>
                )}
              </motion.div>
            )}
          </motion.div>
        ))}
      </div>

      {/* Action Button */}
      <div className="glass rounded-xl p-6">
        <button
          className="w-full px-6 py-3.5 rounded-lg font-medium font-['Fira_Code'] cursor-pointer transition-all duration-200"
          style={{
            background: 'linear-gradient(135deg, #22C55E, #06B6D4)',
            color: '#020617',
            boxShadow: '0 0 25px rgba(34, 197, 94, 0.3)',
          }}
        >
          Use This Strategy in Editor
        </button>
      </div>
    </div>
  );
}

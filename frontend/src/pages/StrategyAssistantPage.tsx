import { useState } from 'react';
import { Search, TrendingUp, TrendingDown, Minus, ChevronRight, Sparkles } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

interface MarketAnalysis {
  trend: 'Bullish' | 'Bearish' | 'Neutral';
  volatility: 'High' | 'Normal' | 'Low';
  volumeProfile: string;
  supportResistance: { support: number[]; resistance: number[] };
}

const STEPS = ['Market Input', 'Analysis', 'Recommendations'] as const;

export function StrategyAssistantPage() {
  const [step, setStep] = useState<'input' | 'analysis' | 'recommendations'>('input');
  const [ticker, setTicker] = useState('');
  const [loading, setLoading] = useState(false);
  const [analysis, setAnalysis] = useState<MarketAnalysis | null>(null);

  const stepIndex = step === 'input' ? 0 : step === 'analysis' ? 1 : 2;

  const handleAnalyze = async () => {
    if (!ticker.trim()) return;
    setLoading(true);
    setTimeout(() => {
      setAnalysis({
        trend: (Math.random() > 0.5 ? 'Bullish' : Math.random() > 0.5 ? 'Bearish' : 'Neutral') as MarketAnalysis['trend'],
        volatility: (Math.random() > 0.6 ? 'High' : Math.random() > 0.5 ? 'Normal' : 'Low') as MarketAnalysis['volatility'],
        volumeProfile: 'Average volume: 2.5M shares/day. Recent spike detected (+45% above average)',
        supportResistance: {
          support: [147.20, 145.80, 143.50],
          resistance: [152.30, 154.60, 157.00],
        },
      });
      setLoading(false);
      setStep('analysis');
    }, 1500);
  };

  const getStrategyRecommendations = (a: MarketAnalysis) => {
    const recs = [];
    if (a.trend === 'Bullish') {
      recs.push({ name: 'RSI Momentum', reason: 'Strong uptrend detected', confidence: 85 });
      recs.push({ name: 'MA Crossover', reason: 'Trending market conditions', confidence: 78 });
    } else if (a.trend === 'Bearish') {
      recs.push({ name: 'Mean Reversion', reason: 'Oversold conditions', confidence: 72 });
    } else {
      recs.push({ name: 'Range Trading', reason: 'Sideways market movement', confidence: 68 });
    }
    if (a.volatility === 'High') {
      recs.push({ name: 'Bollinger Breakout', reason: 'High volatility regime', confidence: 80 });
    } else if (a.volatility === 'Low') {
      recs.push({ name: 'Scalping', reason: 'Low volatility environment', confidence: 65 });
    }
    return recs;
  };

  const TrendIcon = analysis?.trend === 'Bullish' ? TrendingUp : analysis?.trend === 'Bearish' ? TrendingDown : Minus;
  const trendColor = analysis?.trend === 'Bullish' ? '#22C55E' : analysis?.trend === 'Bearish' ? '#EF4444' : '#F59E0B';

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {/* Header */}
      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}>
        <h1 className="text-3xl font-bold font-['Fira_Code'] text-gradient-green">Strategy Assistant</h1>
        <p className="text-gray-500 text-sm mt-2">Guided workflow to find the perfect strategy for your market</p>
      </motion.div>

      {/* Glowing Step Indicators */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.1 }}
        className="flex items-center gap-4 mb-8"
      >
        {STEPS.map((label, i) => {
          const isCompleted = i < stepIndex;
          const isCurrent = i === stepIndex;
          const color = isCompleted ? '#22C55E' : isCurrent ? '#06B6D4' : 'rgba(255,255,255,0.1)';
          return (
            <div key={label} className="flex items-center gap-4">
              {i > 0 && (
                <div
                  className="w-12 h-px"
                  style={{
                    background: isCompleted
                      ? 'linear-gradient(90deg, #22C55E, #06B6D4)'
                      : 'rgba(255,255,255,0.06)',
                  }}
                />
              )}
              <div className="flex items-center gap-2.5">
                <div
                  className="w-8 h-8 rounded-full flex items-center justify-center font-bold font-['Fira_Code'] text-sm transition-all duration-300"
                  style={{
                    background: isCompleted || isCurrent ? color : 'rgba(255,255,255,0.05)',
                    color: isCompleted || isCurrent ? '#020617' : 'rgba(255,255,255,0.3)',
                    boxShadow: isCompleted
                      ? '0 0 15px rgba(34, 197, 94, 0.4)'
                      : isCurrent
                        ? '0 0 15px rgba(6, 182, 212, 0.4)'
                        : 'none',
                    animation: isCurrent ? 'pulse-glow 2s ease-in-out infinite' : 'none',
                  }}
                >
                  {isCompleted ? '\u2713' : i + 1}
                </div>
                <span className={`text-sm font-medium ${isCurrent ? 'text-white' : isCompleted ? 'text-gray-400' : 'text-gray-600'}`}>
                  {label}
                </span>
              </div>
            </div>
          );
        })}
      </motion.div>

      <AnimatePresence mode="wait">
        {/* Step 1: Input */}
        {step === 'input' && (
          <motion.div
            key="input"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            transition={{ duration: 0.3 }}
            className="glass rounded-xl p-8 space-y-6"
          >
            <div>
              <h2 className="text-xl font-bold text-white mb-2 font-['Fira_Code']">Enter Market Symbol</h2>
              <p className="text-gray-500 text-sm">We'll analyze market conditions and recommend strategies</p>
            </div>

            <div className="space-y-3">
              <label className="block text-sm font-medium text-gray-400">Ticker or Index Symbol</label>
              <div className="flex gap-3">
                <div className="relative flex-1">
                  <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-600" />
                  <input
                    type="text"
                    value={ticker}
                    onChange={(e) => setTicker(e.target.value.toUpperCase())}
                    placeholder="e.g., AAPL, SPY, QQQ"
                    className="w-full pl-12 pr-4 py-3 rounded-lg text-white placeholder-gray-600 font-['Fira_Code'] transition-all"
                    style={{
                      background: 'rgba(255,255,255,0.04)',
                      border: '1px solid rgba(255,255,255,0.08)',
                    }}
                    onFocus={(e) => {
                      e.currentTarget.style.borderColor = 'rgba(6, 182, 212, 0.4)';
                      e.currentTarget.style.boxShadow = '0 0 20px rgba(6, 182, 212, 0.1)';
                    }}
                    onBlur={(e) => {
                      e.currentTarget.style.borderColor = 'rgba(255,255,255,0.08)';
                      e.currentTarget.style.boxShadow = 'none';
                    }}
                    onKeyDown={(e) => e.key === 'Enter' && handleAnalyze()}
                  />
                </div>
                <button
                  onClick={handleAnalyze}
                  disabled={loading || !ticker.trim()}
                  className="px-8 py-3 rounded-lg font-medium font-['Fira_Code'] transition-all duration-200 cursor-pointer"
                  style={
                    loading || !ticker.trim()
                      ? { background: 'rgba(255,255,255,0.05)', color: 'rgba(255,255,255,0.2)' }
                      : {
                          background: 'linear-gradient(135deg, #22C55E, #06B6D4)',
                          color: '#020617',
                          boxShadow: '0 0 20px rgba(34, 197, 94, 0.3)',
                        }
                  }
                >
                  {loading ? 'Analyzing...' : 'Analyze'}
                </button>
              </div>
            </div>
          </motion.div>
        )}

        {/* Step 2: Analysis */}
        {step === 'analysis' && analysis && (
          <motion.div
            key="analysis"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            transition={{ duration: 0.3 }}
            className="space-y-4"
          >
            <div className="glass rounded-xl p-6">
              <div className="flex items-center justify-between mb-6">
                <h2 className="text-xl font-bold text-white font-['Fira_Code']">
                  Market Analysis: <span style={{ color: trendColor }}>{ticker}</span>
                </h2>
                <button onClick={() => setStep('input')} className="text-sm text-gray-500 hover:text-white transition-colors cursor-pointer">
                  Change Symbol
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
                {/* Trend */}
                <div className="rounded-lg p-5" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)' }}>
                  <div className="flex items-center gap-2 mb-3">
                    <TrendIcon className="w-5 h-5" style={{ color: trendColor }} />
                    <h3 className="text-[10px] font-medium text-gray-500 uppercase tracking-[0.15em] font-['Fira_Code']">Market Trend</h3>
                  </div>
                  <div className="text-2xl font-bold font-['Fira_Code']" style={{ color: trendColor, textShadow: `0 0 20px ${trendColor}66` }}>
                    {analysis.trend}
                  </div>
                </div>

                {/* Volatility */}
                <div className="rounded-lg p-5" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)' }}>
                  <h3 className="text-[10px] font-medium text-gray-500 uppercase tracking-[0.15em] mb-3 font-['Fira_Code']">Volatility</h3>
                  <div className="text-2xl font-bold text-white font-['Fira_Code']">{analysis.volatility}</div>
                  <div className="mt-3 h-1.5 bg-white/[0.04] rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: analysis.volatility === 'High' ? '100%' : analysis.volatility === 'Normal' ? '50%' : '25%',
                        background: analysis.volatility === 'High'
                          ? 'linear-gradient(90deg, #EF4444, #F59E0B)'
                          : 'linear-gradient(90deg, #22C55E, #06B6D4)',
                        boxShadow: analysis.volatility === 'High'
                          ? '0 0 10px rgba(239, 68, 68, 0.5)'
                          : '0 0 10px rgba(34, 197, 94, 0.5)',
                      }}
                    />
                  </div>
                </div>
              </div>

              {/* Support & Resistance */}
              <div className="rounded-lg p-5" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)' }}>
                <h3 className="text-[10px] font-medium text-gray-500 uppercase tracking-[0.15em] mb-4 font-['Fira_Code']">Key Levels</h3>
                <div className="grid grid-cols-2 gap-6">
                  <div>
                    <div className="text-xs font-medium mb-2 uppercase tracking-wide" style={{ color: '#22C55E' }}>Support</div>
                    <div className="flex flex-wrap gap-2">
                      {analysis.supportResistance.support.map((level, i) => (
                        <div key={i} className="px-3 py-1.5 rounded text-sm font-['Fira_Code']" style={{ background: 'rgba(34,197,94,0.1)', border: '1px solid rgba(34,197,94,0.2)', color: '#22C55E', boxShadow: '0 0 10px rgba(34,197,94,0.1)' }}>
                          ${level.toFixed(2)}
                        </div>
                      ))}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs font-medium mb-2 uppercase tracking-wide" style={{ color: '#EF4444' }}>Resistance</div>
                    <div className="flex flex-wrap gap-2">
                      {analysis.supportResistance.resistance.map((level, i) => (
                        <div key={i} className="px-3 py-1.5 rounded text-sm font-['Fira_Code']" style={{ background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.2)', color: '#EF4444', boxShadow: '0 0 10px rgba(239,68,68,0.1)' }}>
                          ${level.toFixed(2)}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              <button
                onClick={() => setStep('recommendations')}
                className="mt-6 w-full px-6 py-3.5 rounded-lg font-medium font-['Fira_Code'] cursor-pointer transition-all duration-200"
                style={{ background: 'linear-gradient(135deg, #22C55E, #06B6D4)', color: '#020617', boxShadow: '0 0 25px rgba(34,197,94,0.3)' }}
              >
                View Strategy Recommendations
              </button>
            </div>
          </motion.div>
        )}

        {/* Step 3: Recommendations */}
        {step === 'recommendations' && analysis && (
          <motion.div
            key="recommendations"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            transition={{ duration: 0.3 }}
            className="glass rounded-xl p-6"
          >
            <div className="mb-6">
              <h2 className="text-xl font-bold text-white mb-2 font-['Fira_Code'] flex items-center gap-2">
                <Sparkles className="w-5 h-5" style={{ color: '#8B5CF6' }} />
                Recommended Strategies
              </h2>
              <p className="text-gray-500 text-sm">Based on {ticker} market conditions</p>
            </div>

            <div className="space-y-3">
              {getStrategyRecommendations(analysis).map((rec, i) => (
                <motion.div
                  key={i}
                  initial={{ opacity: 0, x: -20 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: i * 0.1 }}
                  className="flex items-center justify-between p-5 rounded-lg cursor-pointer group transition-all duration-200"
                  style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)' }}
                  onMouseEnter={(e) => { e.currentTarget.style.borderColor = 'rgba(34,197,94,0.3)'; e.currentTarget.style.boxShadow = '0 0 20px rgba(34,197,94,0.1)'; }}
                  onMouseLeave={(e) => { e.currentTarget.style.borderColor = 'rgba(255,255,255,0.06)'; e.currentTarget.style.boxShadow = 'none'; }}
                >
                  <div className="flex-1">
                    <div className="flex items-center gap-3 mb-1">
                      <div className="font-medium text-white font-['Fira_Code']">{rec.name}</div>
                      <div className="px-2 py-0.5 rounded text-[10px] font-semibold font-['Fira_Code']" style={{
                        background: rec.confidence >= 80 ? 'rgba(34,197,94,0.15)' : rec.confidence >= 70 ? 'rgba(6,182,212,0.15)' : 'rgba(245,158,11,0.15)',
                        color: rec.confidence >= 80 ? '#22C55E' : rec.confidence >= 70 ? '#06B6D4' : '#F59E0B',
                      }}>
                        {rec.confidence}% match
                      </div>
                    </div>
                    <div className="text-sm text-gray-500">{rec.reason}</div>
                  </div>
                  <button className="px-4 py-2 rounded-lg text-sm font-medium transition-all duration-200 group-hover:translate-x-1 flex items-center gap-1.5 cursor-pointer" style={{ background: 'rgba(34,197,94,0.1)', border: '1px solid rgba(34,197,94,0.2)', color: '#22C55E' }}>
                    Use This <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </motion.div>
              ))}
            </div>

            <button onClick={() => setStep('input')} className="mt-6 text-sm text-gray-500 hover:text-white transition-colors cursor-pointer">
              &larr; Analyze Another Symbol
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

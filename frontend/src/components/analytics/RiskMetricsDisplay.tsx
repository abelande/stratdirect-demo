import { TrendingUp, TrendingDown, AlertTriangle } from 'lucide-react';

interface RiskMetrics {
  sharpe_ratio?: number;
  sortino_ratio?: number;
  max_drawdown?: number;
  recovery_time_days?: number;
  win_rate?: number;
  profit_factor?: number;
  expectancy?: number;
}

interface RiskMetricsDisplayProps {
  metrics: RiskMetrics;
}

type RiskState = 'good' | 'warning' | 'critical';

export function RiskMetricsDisplay({ metrics }: RiskMetricsDisplayProps) {
  const getRiskState = (label: string, value: number | undefined): RiskState => {
    if (value === undefined) return 'warning';
    
    switch (label) {
      case 'Sharpe Ratio':
        return value > 1 ? 'good' : value > 0.5 ? 'warning' : 'critical';
      case 'Sortino Ratio':
        return value > 1.5 ? 'good' : value > 0.8 ? 'warning' : 'critical';
      case 'Max Drawdown':
        return value > -0.1 ? 'good' : value > -0.2 ? 'warning' : 'critical';
      case 'Win Rate':
        return value > 0.55 ? 'good' : value > 0.45 ? 'warning' : 'critical';
      case 'Profit Factor':
        return value > 1.5 ? 'good' : value > 1.0 ? 'warning' : 'critical';
      case 'Expectancy':
        return value > 100 ? 'good' : value > 0 ? 'warning' : 'critical';
      default:
        return 'warning';
    }
  };

  const getStateStyles = (state: RiskState) => {
    switch (state) {
      case 'good':
        return {
          borderColor: 'border-cta/50',
          bgColor: 'bg-cta/5',
          textColor: 'text-cta',
          iconBg: 'bg-cta/20',
          icon: TrendingUp,
          glow: 'hover:shadow-cta/20'
        };
      case 'warning':
        return {
          borderColor: 'border-yellow-500/50',
          bgColor: 'bg-yellow-500/5',
          textColor: 'text-yellow-500',
          iconBg: 'bg-yellow-500/20',
          icon: AlertTriangle,
          glow: 'hover:shadow-yellow-500/20'
        };
      case 'critical':
        return {
          borderColor: 'border-red-500/50',
          bgColor: 'bg-red-500/5',
          textColor: 'text-red-500',
          iconBg: 'bg-red-500/20',
          icon: TrendingDown,
          glow: 'hover:shadow-red-500/20'
        };
    }
  };

  const metricCards = [
    {
      label: 'Sharpe Ratio',
      value: metrics.sharpe_ratio?.toFixed(2) ?? '—',
      description: 'Risk-adjusted return',
      numericValue: metrics.sharpe_ratio,
    },
    {
      label: 'Sortino Ratio',
      value: metrics.sortino_ratio?.toFixed(2) ?? '—',
      description: 'Downside risk-adjusted',
      numericValue: metrics.sortino_ratio,
    },
    {
      label: 'Max Drawdown',
      value: metrics.max_drawdown !== undefined ? `${(metrics.max_drawdown * 100).toFixed(1)}%` : '—',
      description: `Recovery: ${metrics.recovery_time_days ?? '—'} days`,
      numericValue: metrics.max_drawdown,
    },
    {
      label: 'Win Rate',
      value: metrics.win_rate !== undefined ? `${(metrics.win_rate * 100).toFixed(1)}%` : '—',
      description: 'Winning trades',
      numericValue: metrics.win_rate,
    },
    {
      label: 'Profit Factor',
      value: metrics.profit_factor?.toFixed(2) ?? '—',
      description: 'Profit / loss ratio',
      numericValue: metrics.profit_factor,
    },
    {
      label: 'Expectancy',
      value: metrics.expectancy !== undefined ? `$${metrics.expectancy.toFixed(2)}` : '—',
      description: 'Expected profit/trade',
      numericValue: metrics.expectancy,
    },
  ];

  return (
    <div className="bg-primary border border-secondary rounded-xl p-6">
      <h3 className="text-lg font-bold text-white mb-5 font-['Fira_Code']">Risk Metrics</h3>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {metricCards.map((metric) => {
          const state = getRiskState(metric.label, metric.numericValue);
          const styles = getStateStyles(state);
          const Icon = styles.icon;

          return (
            <div
              key={metric.label}
              className={`${styles.bgColor} border ${styles.borderColor} rounded-lg p-4 transition-all duration-200 hover:shadow-lg ${styles.glow} hover:-translate-y-0.5 cursor-default`}
            >
              <div className="flex items-start justify-between mb-3">
                <div className="text-sm text-gray-400 uppercase tracking-wide font-['Fira_Code']">{metric.label}</div>
                <div className={`p-1.5 ${styles.iconBg} rounded`}>
                  <Icon className={`w-3.5 h-3.5 ${styles.textColor}`} />
                </div>
              </div>
              <div className={`text-2xl font-bold ${styles.textColor} mb-1 font-['Fira_Code']`}>
                {metric.value}
              </div>
              <div className="text-xs text-gray-500">{metric.description}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

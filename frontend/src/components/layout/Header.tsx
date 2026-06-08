import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Bell, ChevronRight } from 'lucide-react';
import { usePipelineStore } from '../../store/pipelineStore';
import { useExecutionStore } from '../../store/executionStore';
import { useNotificationStore } from '../../store/notificationStore';
import { GoButton } from '../common/GoButton';
import { GoConfigModal } from '../pipeline/GoConfigModal';

const BREADCRUMB_LABELS: Record<string, string> = {
  '/': 'Dashboard',
  '/strategy-assistant': 'Strategy Assistant',
  '/strategy-explainer': 'Strategy Explainer',
  '/strategies': 'Strategy Editor',
  '/backtest': 'Backtesting',
  '/walkforward': 'Walk-Forward',
  '/comparisons': 'Comparisons',
  '/account-hub': 'Account Hub',
  '/notifications': 'Notifications',
  '/settings': 'Settings',
};

export function Header() {
  const location = useLocation();
  const isPipelineRunning = usePipelineStore((s) => s.isPipelineRunning);
  const isConnected = useExecutionStore((s) => s.isConnected);
  const brokerType = useExecutionStore((s) => s.brokerType);
  const unreadCount = useNotificationStore((s) => s.unreadCount);
  const [showGoModal, setShowGoModal] = useState(false);

  const currentPage = BREADCRUMB_LABELS[location.pathname] || 'Unknown';

  return (
    <>
      <header
        className="h-14 flex items-center justify-between px-8 fixed top-0 left-64 right-0 z-20"
        style={{
          background: 'rgba(0, 0, 0, 0.5)',
          backdropFilter: 'blur(16px)',
          WebkitBackdropFilter: 'blur(16px)',
          borderBottom: '1px solid rgba(255, 255, 255, 0.04)',
          boxShadow: '0 1px 0 rgba(34, 197, 94, 0.05)',
        }}
      >
        {/* Left: Breadcrumbs + Go Button */}
        <div className="flex items-center gap-6">
          <nav className="flex items-center gap-2 text-sm" aria-label="Breadcrumb">
            <Link
              to="/"
              className="text-gray-500 hover:text-gray-300 transition-colors cursor-pointer"
            >
              Home
            </Link>
            {location.pathname !== '/' && (
              <>
                <ChevronRight className="w-3.5 h-3.5 text-gray-600" />
                <span className="text-white font-['Fira_Code'] text-xs">{currentPage}</span>
              </>
            )}
          </nav>

          <div className="h-5 w-px bg-white/[0.06]" />

          <GoButton onClick={() => setShowGoModal(true)} loading={isPipelineRunning} />
        </div>

        {/* Right: Status Indicators */}
        <div className="flex items-center gap-5">
          {/* Notification Bell */}
          <Link
            to="/notifications"
            className="relative p-2 rounded-lg transition-all duration-200 cursor-pointer group hover:bg-white/[0.04]"
            aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ''}`}
          >
            <Bell className="w-4.5 h-4.5 text-gray-500 group-hover:text-white transition-colors" />
            {unreadCount > 0 && (
              <span
                className="absolute -top-0.5 -right-0.5 text-white text-[9px] font-bold rounded-full w-4 h-4 flex items-center justify-center"
                style={{
                  background: 'linear-gradient(135deg, #22C55E, #06B6D4)',
                  boxShadow: '0 0 8px rgba(34, 197, 94, 0.5)',
                }}
              >
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </Link>

          {/* Broker Status */}
          <div
            className="flex items-center gap-2.5 px-3 py-1.5 rounded-lg"
            style={{
              background: 'rgba(255, 255, 255, 0.03)',
              border: '1px solid rgba(255, 255, 255, 0.06)',
            }}
            role="status"
            aria-label={isConnected ? 'Broker connected' : 'Broker disconnected'}
          >
            <div
              className="status-orb"
              style={{ color: isConnected ? '#22C55E' : '#EF4444', background: isConnected ? '#22C55E' : '#EF4444' }}
              aria-hidden="true"
            />
            <span className="text-xs text-gray-400 font-['Fira_Sans']">
              {isConnected
                ? `${brokerType === 'projectx' ? 'ProjectX' : 'RH'} Connected`
                : 'Disconnected'}
            </span>
          </div>
        </div>
      </header>

      {showGoModal && (
        <GoConfigModal onClose={() => setShowGoModal(false)} />
      )}
    </>
  );
}

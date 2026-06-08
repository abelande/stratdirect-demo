import { BrowserRouter, Routes, Route, useLocation } from 'react-router-dom';
import { useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { wsManager } from './api/ws';
import { usePipelineStore } from './store/pipelineStore';
import { useExecutionStore } from './store/executionStore';
import { useNotificationStore } from './store/notificationStore';
import { useToastStore } from './store/toastStore';
import { ToastContainer } from './components/common/Toast';
import { Sidebar } from './components/layout/Sidebar';
import { Header } from './components/layout/Header';
import { DashboardPage } from './pages/DashboardPage';
import { StrategyAssistantPage } from './pages/StrategyAssistantPage';
import { StrategyExplainerPage } from './pages/StrategyExplainerPage';
import { StrategyEditorPage } from './pages/StrategyEditorPage';
import { BacktestPage } from './pages/BacktestPage';
import { WalkForwardPage } from './pages/WalkForwardPage';
import { ComparisonPage } from './pages/ComparisonPage';
import { AccountHubPage } from './pages/AccountHubPage';
import { ExecutionPage } from './pages/ExecutionPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { SettingsPage } from './pages/SettingsPage';
import type { ModuleName, ModuleStatus, WSMessage } from './types';

const queryClient = new QueryClient();

const pageTransition = {
  initial: { opacity: 0, y: 12 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -8 },
  transition: { duration: 0.25, ease: [0.22, 1, 0.36, 1] },
};

function AnimatedRoutes() {
  const location = useLocation();

  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={location.pathname}
        initial={pageTransition.initial}
        animate={pageTransition.animate}
        exit={pageTransition.exit}
        transition={pageTransition.transition}
      >
        <Routes location={location}>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/strategy-assistant" element={<StrategyAssistantPage />} />
          <Route path="/strategy-explainer" element={<StrategyExplainerPage />} />
          <Route path="/strategies" element={<StrategyEditorPage />} />
          <Route path="/backtest" element={<BacktestPage />} />
          <Route path="/walkforward" element={<WalkForwardPage />} />
          <Route path="/comparisons" element={<ComparisonPage />} />
          <Route path="/account-hub" element={<AccountHubPage />} />
          <Route path="/execution" element={<ExecutionPage />} />
          <Route path="/notifications" element={<NotificationsPage />} />
          <Route path="/settings" element={<SettingsPage />} />
        </Routes>
      </motion.div>
    </AnimatePresence>
  );
}

function AppInner() {
  const setModuleStatus = usePipelineStore((s) => s.setModuleStatus);
  const updateSignal = useExecutionStore((s) => s.updateSignal);
  const toasts = useToastStore((s) => s.toasts);
  const removeToast = useToastStore((s) => s.removeToast);

  useEffect(() => {
    wsManager.connect();

    const unsub = wsManager.subscribe((msg: WSMessage) => {
      switch (msg.type) {
        case 'module_status':
          setModuleStatus(
            msg.data.module as ModuleName,
            msg.data.status as ModuleStatus,
            msg.data.run_id,
            msg.data.error,
          );
          break;
        case 'signal_update':
          updateSignal(msg.data);
          break;
        case 'trade_executed':
          useExecutionStore.getState().addOrder(msg.data);
          break;
        case 'position_update':
          useExecutionStore.getState().setPositions(msg.data);
          break;
        case 'execution_status':
          useExecutionStore.getState().updateExecutionStatus(msg.data);
          break;
        case 'execution_error':
          useExecutionStore.getState().setError(msg.data.message);
          break;
        case 'notification':
          useNotificationStore.getState().addNotification(msg.data);
          break;
        case 'pipeline_started':
          usePipelineStore.getState().setPipelineRunning(true);
          break;
        case 'pipeline_success': {
          usePipelineStore.getState().setPipelineRunning(false);
          const d = msg.data;
          const tickers = d.tickers?.join(', ') || '';
          const modules = d.modules_completed?.join(' + ') || '';
          useToastStore.getState().addToast(
            'success',
            `Pipeline completed — ${tickers} (${modules}) in ${d.duration_seconds ?? '?'}s`,
          );
          break;
        }
        case 'pipeline_completed':
          usePipelineStore.getState().setPipelineRunning(false);
          break;
        case 'pipeline_error':
          usePipelineStore.getState().setPipelineRunning(false);
          useToastStore.getState().addToast(
            'error',
            `Pipeline failed: ${msg.data.error || 'Unknown error'}`,
          );
          break;
      }
    });

    return () => {
      unsub();
      wsManager.disconnect();
    };
  }, [setModuleStatus, updateSignal]);

  return (
    <div className="min-h-screen bg-surface-0 text-text">
      {/* Ambient gradient mesh background */}
      <div
        className="fixed inset-0 pointer-events-none bg-mesh animate-gradient-mesh"
        style={{ zIndex: 0 }}
      />

      {/* DEMO MODE banner (public build) */}
      <div style={{ position: 'fixed', top: 8, right: 14, zIndex: 2000, background: '#161616',
        color: '#7ce0c0', border: '1px solid rgba(124,224,192,.3)', borderRadius: 4,
        padding: '5px 11px', fontSize: 12, fontWeight: 600, fontFamily: 'ui-monospace, monospace' }}>
        ⚠ DEMO — paper broker only · synthetic data
      </div>

      <ToastContainer toasts={toasts} onClose={removeToast} />
      <Sidebar />
      <Header />
      <main className="relative ml-64 mt-16 p-6 lg:p-8 transition-all" style={{ zIndex: 1 }}>
        <div className="max-w-[1440px] mx-auto">
          <AnimatedRoutes />
        </div>
      </main>
    </div>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AppInner />
      </BrowserRouter>
    </QueryClientProvider>
  );
}

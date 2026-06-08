import { create } from 'zustand';
import type { LiveSignal, Position, Order, ExecutionStatus, BrokerType, RiskGuardianStatus } from '../types';

interface ExecutionStore {
  // Connection state
  isConnected: boolean;
  isTrading: boolean;
  paperMode: boolean;
  executionMode: 'paper' | 'livesim' | 'live';
  accountValue: number | null;
  brokerType: BrokerType;
  riskGuardian: RiskGuardianStatus | null;

  // Signal state
  currentSignal: LiveSignal | null;
  signalHistory: LiveSignal[];

  // Position & order state
  positions: Position[];
  orders: Order[];

  // Error state
  lastError: string | null;

  // Actions
  setConnected: (connected: boolean) => void;
  setTrading: (trading: boolean) => void;
  setPaperMode: (paper: boolean) => void;
  setAccountValue: (value: number | null) => void;
  setBrokerType: (broker: BrokerType) => void;
  updateSignal: (signal: LiveSignal) => void;
  setPositions: (positions: Position[]) => void;
  addOrder: (order: Order) => void;
  setOrders: (orders: Order[]) => void;
  updateExecutionStatus: (status: ExecutionStatus) => void;
  setError: (error: string | null) => void;
  reset: () => void;
}

export const useExecutionStore = create<ExecutionStore>((set) => ({
  isConnected: false,
  isTrading: false,
  paperMode: true,
  executionMode: 'paper',
  accountValue: null,
  brokerType: 'robinhood',
  riskGuardian: null,
  currentSignal: null,
  signalHistory: [],
  positions: [],
  orders: [],
  lastError: null,

  setConnected: (connected) => set({ isConnected: connected }),
  setTrading: (trading) => set({ isTrading: trading }),
  setPaperMode: (paper) => set({ paperMode: paper }),
  setAccountValue: (value) => set({ accountValue: value }),
  setBrokerType: (broker) => set({ brokerType: broker }),

  updateSignal: (signal) =>
    set((state) => ({
      currentSignal: signal,
      signalHistory: [...state.signalHistory.slice(-99), signal],
    })),

  setPositions: (positions) => set({ positions }),

  addOrder: (order) =>
    set((state) => ({
      orders: [order, ...state.orders].slice(0, 50),
    })),

  setOrders: (orders) => set({ orders }),

  updateExecutionStatus: (status) =>
    set({
      isConnected: status.is_connected,
      isTrading: status.is_trading,
      paperMode: status.paper_mode,
      executionMode: (status as any).execution_mode ?? (status.paper_mode ? 'paper' : 'live'),
      accountValue: status.account_value ?? null,
      brokerType: status.broker_type ?? 'robinhood',
      riskGuardian: status.risk_guardian ?? null,
    }),

  setError: (error) => set({ lastError: error }),

  reset: () =>
    set({
      isConnected: false,
      isTrading: false,
      paperMode: true,
      executionMode: 'paper',
      accountValue: null,
      brokerType: 'robinhood',
      riskGuardian: null,
      currentSignal: null,
      signalHistory: [],
      positions: [],
      orders: [],
      lastError: null,
    }),
}));

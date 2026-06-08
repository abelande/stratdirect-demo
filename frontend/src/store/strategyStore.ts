import { create } from 'zustand';
import type { StrategyInfo, StrategyExplanation } from '../types';

interface StrategyStore {
  strategies: StrategyInfo[];
  selectedId: string | null;
  explanation: StrategyExplanation | null;

  setStrategies: (list: StrategyInfo[]) => void;
  selectStrategy: (id: string) => void;
  setExplanation: (exp: StrategyExplanation | null) => void;
}

export const useStrategyStore = create<StrategyStore>((set) => ({
  strategies: [],
  selectedId: null,
  explanation: null,

  setStrategies: (list) => set({ strategies: list }),
  selectStrategy: (id) => set({ selectedId: id }),
  setExplanation: (exp) => set({ explanation: exp }),
}));

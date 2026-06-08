import { create } from 'zustand';
import type { ModuleName, ModuleStatus } from '../types';

interface ModuleState {
  status: ModuleStatus;
  lastRunTimestamp: string | null;
  lastSuccessTimestamp: string | null;
  error: string | null;
  runId: string | null;
}

const defaultModule = (): ModuleState => ({
  status: 'pending',
  lastRunTimestamp: null,
  lastSuccessTimestamp: null,
  error: null,
  runId: null,
});

interface PipelineStore {
  modules: Record<ModuleName, ModuleState>;
  isPipelineRunning: boolean;

  setModuleStatus: (module: ModuleName, status: ModuleStatus, runId?: string, error?: string) => void;
  setCheckpoint: (module: ModuleName, timestamp: string) => void;
  setPipelineRunning: (running: boolean) => void;
  loadCheckpoints: (data: Record<string, { last_status?: string | null; last_run_at?: string | null; last_success_at?: string | null; last_run_id?: string | null }>) => void;
}

export const usePipelineStore = create<PipelineStore>((set) => ({
  modules: {
    strategy: defaultModule(),
    backtest: defaultModule(),
    walkforward: defaultModule(),
    execution: defaultModule(),
    comparison: defaultModule(),
    notifications: defaultModule(),
    settings: defaultModule(),
  },
  isPipelineRunning: false,

  setModuleStatus: (module, status, runId, error) =>
    set((state) => ({
      modules: {
        ...state.modules,
        [module]: {
          ...state.modules[module],
          status,
          runId: runId ?? state.modules[module].runId,
          error: error ?? null,
          lastRunTimestamp: new Date().toISOString(),
          lastSuccessTimestamp:
            status === 'success' ? new Date().toISOString() : state.modules[module].lastSuccessTimestamp,
        },
      },
    })),

  setCheckpoint: (module, timestamp) =>
    set((state) => ({
      modules: {
        ...state.modules,
        [module]: { ...state.modules[module], lastSuccessTimestamp: timestamp },
      },
    })),

  setPipelineRunning: (running) => set({ isPipelineRunning: running }),

  loadCheckpoints: (data) =>
    set((state) => {
      const modules = { ...state.modules };
      for (const [key, val] of Object.entries(data)) {
        const mod = key as ModuleName;
        if (modules[mod]) {
          modules[mod] = {
            ...modules[mod],
            status: (val.last_status as ModuleStatus) ?? 'pending',
            lastRunTimestamp: val.last_run_at ?? null,
            lastSuccessTimestamp: val.last_success_at ?? null,
            runId: val.last_run_id ?? null,
          };
        }
      }
      return { modules };
    }),
}));

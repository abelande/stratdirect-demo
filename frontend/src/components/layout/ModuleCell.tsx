import type { ReactNode } from 'react';
import type { ModuleName } from '../../types';
import { usePipelineStore } from '../../store/pipelineStore';
import { StatusBadge } from '../common/StatusBadge';
import { TimestampLabel } from '../common/TimestampLabel';
import { RunButton } from '../common/RunButton';

interface ModuleCellProps {
  module: ModuleName;
  title: string;
  children?: ReactNode;
  onRun?: () => void;
}

export function ModuleCell({ module, title, children, onRun }: ModuleCellProps) {
  const state = usePipelineStore((s) => s.modules[module]);

  return (
    <div
      className="glass rounded-xl p-5 mb-4"
    >
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-3">
          <h3 className="text-base font-bold text-white font-['Fira_Code']">{title}</h3>
          <StatusBadge status={state.status} />
        </div>
        <div className="flex items-center gap-3">
          <TimestampLabel timestamp={state.lastSuccessTimestamp} />
          {onRun && <RunButton onClick={onRun} loading={state.status === 'running'} />}
        </div>
      </div>

      {state.error && (
        <div
          className="rounded-lg px-3 py-2 text-sm mb-3"
          style={{
            background: 'rgba(239, 68, 68, 0.08)',
            border: '1px solid rgba(239, 68, 68, 0.2)',
            color: '#FCA5A5',
          }}
        >
          {state.error}
        </div>
      )}

      {children && <div className="mt-2">{children}</div>}
    </div>
  );
}

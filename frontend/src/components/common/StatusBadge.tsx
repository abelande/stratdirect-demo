import type { ModuleStatus } from '../../types';

const STATUS_CONFIG: Record<ModuleStatus, { color: string; glow: string; bg: string }> = {
  pending: { color: '#64748B', glow: 'none', bg: 'rgba(100, 116, 139, 0.15)' },
  running: { color: '#06B6D4', glow: '0 0 10px rgba(6, 182, 212, 0.4)', bg: 'rgba(6, 182, 212, 0.15)' },
  success: { color: '#22C55E', glow: '0 0 10px rgba(34, 197, 94, 0.3)', bg: 'rgba(34, 197, 94, 0.15)' },
  error: { color: '#EF4444', glow: '0 0 10px rgba(239, 68, 68, 0.3)', bg: 'rgba(239, 68, 68, 0.15)' },
};

export function StatusBadge({ status }: { status: ModuleStatus }) {
  const cfg = STATUS_CONFIG[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium font-['Fira_Code'] uppercase ${
        status === 'running' ? 'animate-pulse' : ''
      }`}
      style={{
        background: cfg.bg,
        color: cfg.color,
        boxShadow: cfg.glow,
        border: `1px solid ${cfg.color}30`,
      }}
    >
      <div
        className="w-1.5 h-1.5 rounded-full"
        style={{ background: cfg.color }}
      />
      {status}
    </span>
  );
}

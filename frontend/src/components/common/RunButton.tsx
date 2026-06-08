import { Play, Loader2 } from 'lucide-react';

interface RunButtonProps {
  onClick: () => void;
  loading?: boolean;
  label?: string;
}

export function RunButton({ onClick, loading = false, label = 'Run' }: RunButtonProps) {
  return (
    <button
      onClick={onClick}
      disabled={loading}
      className="px-4 py-1.5 rounded-lg font-medium text-sm transition-all flex items-center gap-2 font-['Fira_Code']"
      style={{
        background: loading ? 'rgba(255,255,255,0.05)' : 'rgba(34, 197, 94, 0.15)',
        border: `1px solid ${loading ? 'rgba(255,255,255,0.08)' : 'rgba(34, 197, 94, 0.3)'}`,
        color: loading ? '#64748B' : '#22C55E',
        cursor: loading ? 'not-allowed' : 'pointer',
        boxShadow: loading ? 'none' : '0 0 10px rgba(34, 197, 94, 0.15)',
      }}
    >
      {loading ? (
        <Loader2 className="w-3.5 h-3.5 animate-spin" />
      ) : (
        <Play className="w-3.5 h-3.5" />
      )}
      {loading ? 'Running...' : label}
    </button>
  );
}

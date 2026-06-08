import { Rocket, Loader2 } from 'lucide-react';

interface GoButtonProps {
  onClick: () => void;
  loading?: boolean;
}

export function GoButton({ onClick, loading = false }: GoButtonProps) {
  return (
    <button
      onClick={onClick}
      disabled={loading}
      className="px-6 py-2.5 rounded-xl font-bold text-lg transition-all flex items-center gap-2 font-['Fira_Code']"
      style={{
        background: loading
          ? 'rgba(255,255,255,0.05)'
          : 'linear-gradient(135deg, #22C55E, #06B6D4)',
        color: loading ? '#64748B' : '#fff',
        cursor: loading ? 'not-allowed' : 'pointer',
        boxShadow: loading
          ? 'none'
          : '0 0 25px rgba(34, 197, 94, 0.4), 0 0 50px rgba(34, 197, 94, 0.1)',
      }}
    >
      {loading ? (
        <Loader2 className="w-5 h-5 animate-spin" />
      ) : (
        <Rocket className="w-5 h-5" />
      )}
      {loading ? 'Running Pipeline...' : 'Go'}
    </button>
  );
}

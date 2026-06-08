import { AlertTriangle, X } from 'lucide-react';

interface ErrorBannerProps {
  message: string | null;
  onDismiss?: () => void;
}

export function ErrorBanner({ message, onDismiss }: ErrorBannerProps) {
  if (!message) return null;

  return (
    <div
      role="alert"
      className="rounded-xl px-4 py-3 text-sm flex items-center justify-between"
      style={{
        background: 'rgba(239, 68, 68, 0.08)',
        border: '1px solid rgba(239, 68, 68, 0.2)',
        boxShadow: '0 0 20px rgba(239, 68, 68, 0.05)',
      }}
    >
      <div className="flex items-center gap-2">
        <AlertTriangle className="w-4 h-4 shrink-0" style={{ color: '#EF4444' }} />
        <span style={{ color: '#FCA5A5' }}>{message}</span>
      </div>
      {onDismiss && (
        <button
          onClick={onDismiss}
          className="ml-4 shrink-0 cursor-pointer transition-all"
          aria-label="Dismiss error"
        >
          <X className="w-4 h-4" style={{ color: '#EF4444' }} />
        </button>
      )}
    </div>
  );
}

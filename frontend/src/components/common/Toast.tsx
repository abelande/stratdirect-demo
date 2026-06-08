import { useEffect, useState, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { CheckCircle, XCircle, AlertTriangle, Info, X } from 'lucide-react';

export type ToastType = 'success' | 'error' | 'warning' | 'info';

interface ToastProps {
  id: string;
  type: ToastType;
  message: string;
  duration?: number;
  onClose: (id: string) => void;
}

const TOAST_CONFIG = {
  success: {
    Icon: CheckCircle,
    color: '#22C55E',
    stripe: 'linear-gradient(180deg, #22C55E, #06B6D4)',
    glow: 'rgba(34, 197, 94, 0.15)',
  },
  error: {
    Icon: XCircle,
    color: '#EF4444',
    stripe: 'linear-gradient(180deg, #EF4444, #EC4899)',
    glow: 'rgba(239, 68, 68, 0.15)',
  },
  warning: {
    Icon: AlertTriangle,
    color: '#F59E0B',
    stripe: 'linear-gradient(180deg, #F59E0B, #EAB308)',
    glow: 'rgba(245, 158, 11, 0.15)',
  },
  info: {
    Icon: Info,
    color: '#06B6D4',
    stripe: 'linear-gradient(180deg, #06B6D4, #8B5CF6)',
    glow: 'rgba(6, 182, 212, 0.15)',
  },
};

export function Toast({ id, type, message, duration = 4000, onClose }: ToastProps) {
  const [progress, setProgress] = useState(100);
  const startRef = useRef(Date.now());

  useEffect(() => {
    if (duration <= 0) return;
    const animate = () => {
      const elapsed = Date.now() - startRef.current;
      const remaining = Math.max(0, 100 - (elapsed / duration) * 100);
      setProgress(remaining);
      if (remaining > 0) {
        requestAnimationFrame(animate);
      } else {
        onClose(id);
      }
    };
    const raf = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(raf);
  }, [duration, id, onClose]);

  const cfg = TOAST_CONFIG[type];

  return (
    <motion.div
      layout
      initial={{ opacity: 0, x: 60, scale: 0.95 }}
      animate={{ opacity: 1, x: 0, scale: 1 }}
      exit={{ opacity: 0, x: 60, scale: 0.95 }}
      transition={{ type: 'spring', damping: 25, stiffness: 300 }}
      className="relative overflow-hidden rounded-xl min-w-[340px] max-w-md"
      style={{
        background: 'rgba(15, 23, 42, 0.85)',
        backdropFilter: 'blur(16px)',
        WebkitBackdropFilter: 'blur(16px)',
        border: '1px solid rgba(255,255,255,0.08)',
        boxShadow: `0 8px 32px rgba(0,0,0,0.4), 0 0 20px ${cfg.glow}`,
      }}
    >
      {/* Color Stripe */}
      <div
        className="absolute left-0 top-0 bottom-0 w-1"
        style={{ background: cfg.stripe }}
      />

      <div className="flex items-start gap-3 p-4 pl-5">
        <div
          className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
          style={{ background: `${cfg.color}15` }}
        >
          <cfg.Icon className="w-4 h-4" style={{ color: cfg.color }} />
        </div>
        <p className="flex-1 text-sm text-gray-200 leading-relaxed">{message}</p>
        <button
          onClick={() => onClose(id)}
          className="p-1 rounded transition-all cursor-pointer hover:bg-white/[0.05]"
          aria-label="Close notification"
        >
          <X className="w-4 h-4 text-gray-500 hover:text-white transition-colors" />
        </button>
      </div>

      {/* Progress Bar */}
      {duration > 0 && (
        <div className="h-[2px] w-full" style={{ background: 'rgba(255,255,255,0.03)' }}>
          <div
            className="h-full transition-none"
            style={{
              width: `${progress}%`,
              background: cfg.stripe,
              opacity: 0.6,
            }}
          />
        </div>
      )}
    </motion.div>
  );
}

interface ToastContainerProps {
  toasts: Array<{ id: string; type: ToastType; message: string }>;
  onClose: (id: string) => void;
}

export function ToastContainer({ toasts, onClose }: ToastContainerProps) {
  return (
    <div className="fixed top-20 right-6 z-50 flex flex-col gap-3 pointer-events-none">
      <AnimatePresence mode="popLayout">
        {toasts.map((toast) => (
          <div key={toast.id} className="pointer-events-auto">
            <Toast {...toast} onClose={onClose} />
          </div>
        ))}
      </AnimatePresence>
    </div>
  );
}

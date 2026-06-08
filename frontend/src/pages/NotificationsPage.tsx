import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Bell, DollarSign, Signal, AlertTriangle,
  Info, X, Trash2,
} from 'lucide-react';
import api from '../api/client';
import { useNotificationStore } from '../store/notificationStore';

type FilterType = 'all' | 'trade' | 'signal' | 'error' | 'info' | 'warning';

const TYPE_CONFIG: Record<string, { Icon: typeof Bell; color: string; glowColor: string }> = {
  trade: { Icon: DollarSign, color: '#22C55E', glowColor: 'rgba(34, 197, 94, 0.5)' },
  signal: { Icon: Signal, color: '#06B6D4', glowColor: 'rgba(6, 182, 212, 0.5)' },
  error: { Icon: AlertTriangle, color: '#EF4444', glowColor: 'rgba(239, 68, 68, 0.5)' },
  warning: { Icon: AlertTriangle, color: '#F59E0B', glowColor: 'rgba(245, 158, 11, 0.5)' },
  info: { Icon: Info, color: '#64748B', glowColor: 'rgba(100, 116, 139, 0.5)' },
};

export function NotificationsPage() {
  const { notifications, loadNotifications, dismissNotification, dismissAll, markAllRead } =
    useNotificationStore();
  const [filter, setFilter] = useState<FilterType>('all');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get('/notifications?include_dismissed=true').then((res) => {
      loadNotifications(res.data);
    }).catch(() => {}).finally(() => setLoading(false));
    markAllRead();
  }, []);

  const filtered =
    filter === 'all'
      ? notifications
      : notifications.filter((n) => n.type === filter);

  const handleDismiss = async (id: string) => {
    dismissNotification(id);
    try {
      await api.post(`/notifications/dismiss/${id}`);
    } catch {
      // ignore
    }
  };

  const handleDismissAll = async () => {
    dismissAll();
    try {
      await api.post('/notifications/dismiss-all');
    } catch {
      // ignore
    }
  };

  const tabs: { key: FilterType; label: string; color: string }[] = [
    { key: 'all', label: 'All', color: '#F8FAFC' },
    { key: 'trade', label: 'Trades', color: '#22C55E' },
    { key: 'error', label: 'Errors', color: '#EF4444' },
    { key: 'info', label: 'Info', color: '#64748B' },
    { key: 'warning', label: 'Warnings', color: '#F59E0B' },
  ];

  return (
    <div className="animate-[fadeIn_0.4s_ease-out]">
      <div className="flex items-center justify-between mb-6">
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
          <h2 className="text-3xl font-bold font-['Fira_Code'] text-gradient-purple">Notifications</h2>
          <p className="text-gray-400 text-sm mt-1">System alerts and trade activity</p>
        </motion.div>
        {notifications.length > 0 && (
          <button
            onClick={handleDismissAll}
            className="flex items-center gap-1.5 text-xs text-gray-500 hover:text-gray-300 transition-all px-3 py-1.5 rounded-lg font-['Fira_Code']"
            style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)' }}
          >
            <Trash2 className="w-3 h-3" />
            Dismiss all
          </button>
        )}
      </div>

      {/* Filter tabs */}
      <div className="flex gap-1 mb-6 p-1 rounded-xl" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)' }}>
        {tabs.map((tab) => (
          <button
            key={tab.key}
            onClick={() => setFilter(tab.key)}
            className="px-4 py-2 text-xs rounded-lg transition-all font-['Fira_Code'] cursor-pointer"
            style={{
              background: filter === tab.key ? `${tab.color}10` : 'transparent',
              color: filter === tab.key ? tab.color : '#64748B',
              border: filter === tab.key ? `1px solid ${tab.color}30` : '1px solid transparent',
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Loading */}
      {loading && (
        <div className="flex items-center justify-center py-12">
          <div
            className="w-6 h-6 rounded-full animate-spin"
            style={{ border: '2px solid rgba(34, 197, 94, 0.3)', borderTopColor: '#22C55E' }}
          />
        </div>
      )}

      {/* Notification list */}
      {!loading && filtered.length === 0 ? (
        <div
          className="glass rounded-xl p-8 text-center"
        >
          <Bell className="w-10 h-10 text-gray-600 mx-auto mb-3" />
          <p className="text-gray-500 text-sm font-['Fira_Code']">
            No notifications{filter !== 'all' ? ` of type "${filter}"` : ''}.
          </p>
        </div>
      ) : !loading ? (
        <div className="space-y-2">
          <AnimatePresence>
            {filtered.map((n, i) => {
              const cfg = TYPE_CONFIG[n.type] || TYPE_CONFIG.info;
              const IconComp = cfg.Icon;
              return (
                <motion.div
                  key={n.id}
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: n.dismissed ? 0.4 : 1, x: 0 }}
                  exit={{ opacity: 0, x: 10 }}
                  transition={{ delay: i * 0.03 }}
                  className="glass rounded-xl px-4 py-3 flex items-start gap-3"
                  style={{
                    borderLeft: `3px solid ${cfg.color}`,
                  }}
                >
                  {/* Type icon */}
                  <div
                    className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5"
                    style={{ background: `${cfg.color}15` }}
                  >
                    <IconComp className="w-3.5 h-3.5" style={{ color: cfg.color }} />
                  </div>

                  {/* Content */}
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-gray-200">{n.message}</p>
                    <div className="flex items-center gap-3 mt-1">
                      <span className="text-xs text-gray-600 font-['Fira_Code']">
                        {new Date(n.timestamp).toLocaleString()}
                      </span>
                      {n.module && (
                        <span
                          className="text-xs px-1.5 py-0.5 rounded font-['Fira_Code']"
                          style={{ background: 'rgba(255,255,255,0.04)', color: '#64748B' }}
                        >
                          {n.module}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Dismiss */}
                  {!n.dismissed && (
                    <button
                      onClick={() => handleDismiss(n.id)}
                      className="text-gray-600 hover:text-gray-400 shrink-0 transition-all cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </motion.div>
              );
            })}
          </AnimatePresence>
        </div>
      ) : null}
    </div>
  );
}

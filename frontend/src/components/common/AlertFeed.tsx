import { Link } from 'react-router-dom';
import { useNotificationStore } from '../../store/notificationStore';

const TYPE_COLORS: Record<string, string> = {
  trade: 'text-green-400',
  signal: 'text-blue-400',
  error: 'text-red-400',
  warning: 'text-yellow-400',
  info: 'text-gray-400',
};

export function AlertFeed() {
  const notifications = useNotificationStore((s) => s.notifications);
  const recent = notifications.filter((n) => !n.dismissed).slice(0, 5);

  if (recent.length === 0) {
    return (
      <div className="border border-gray-700 rounded-lg bg-gray-900 p-4">
        <h3 className="text-sm font-medium text-gray-400 uppercase mb-3">Recent Alerts</h3>
        <p className="text-gray-500 text-sm">No recent alerts.</p>
      </div>
    );
  }

  return (
    <div className="border border-gray-700 rounded-lg bg-gray-900 p-4">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-medium text-gray-400 uppercase">Recent Alerts</h3>
        <Link to="/notifications" className="text-xs text-blue-400 hover:text-blue-300 transition-colors">
          View all
        </Link>
      </div>
      <div className="space-y-2">
        {recent.map((n) => (
          <div key={n.id} className="flex items-start gap-2 text-xs">
            <span className={`font-bold shrink-0 ${TYPE_COLORS[n.type] || 'text-gray-400'}`}>
              {n.type === 'error' ? '!' : n.type === 'trade' ? '$' : 'i'}
            </span>
            <span className="text-gray-300 truncate flex-1">{n.message}</span>
            <span className="text-gray-600 shrink-0">
              {timeAgo(n.timestamp)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function timeAgo(timestamp: string): string {
  const seconds = Math.floor((Date.now() - new Date(timestamp).getTime()) / 1000);
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  return `${Math.floor(hours / 24)}d`;
}

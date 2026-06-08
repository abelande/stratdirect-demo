export function TimestampLabel({ timestamp }: { timestamp: string | null }) {
  if (!timestamp) return <span className="text-gray-500 text-xs">Never run</span>;

  const date = new Date(timestamp);
  const formatted = date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
  });

  return <span className="text-gray-400 text-xs">Last success: {formatted}</span>;
}

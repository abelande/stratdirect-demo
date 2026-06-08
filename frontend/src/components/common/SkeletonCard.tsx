interface SkeletonCardProps {
  height?: string;
  width?: string;
}

export function SkeletonCard({ height = 'h-32', width = 'w-full' }: SkeletonCardProps) {
  return (
    <div
      className={`${height} ${width} rounded-xl overflow-hidden`}
      style={{
        background: 'rgba(255,255,255,0.03)',
        border: '1px solid rgba(255,255,255,0.06)',
      }}
    >
      <div className="p-4 space-y-3">
        <div className="skeleton h-4 rounded w-3/4" />
        <div className="skeleton h-4 rounded w-1/2" />
        <div className="skeleton h-4 rounded w-5/6" />
      </div>
    </div>
  );
}

import type { ReactNode } from 'react';

interface EmptyStateProps {
  icon: string;
  title: string;
  subtitle: string;
  actionButton?: ReactNode;
}

export function EmptyState({ icon, title, subtitle, actionButton }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center py-12 px-4 text-center">
      <div className="text-6xl mb-4" style={{ fontSize: '4rem' }}>
        {icon}
      </div>
      <h3 className="text-xl font-semibold text-white mb-2">{title}</h3>
      <p className="text-gray-400 max-w-md mb-6">{subtitle}</p>
      {actionButton && <div>{actionButton}</div>}
    </div>
  );
}

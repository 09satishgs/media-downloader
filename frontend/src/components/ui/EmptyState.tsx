import React from 'react';

export interface EmptyStateProps {
  icon: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon,
  title,
  description,
  action,
}) => {
  return (
    <div className="flex flex-col items-center justify-center text-center py-6 px-4 border border-dashed border-gray-border rounded-md bg-slate-dark">
      <div className="p-2.5 rounded-full bg-slate-surface text-gray-muted mb-2">{icon}</div>
      <h3 className="text-xs font-semibold text-white">{title}</h3>
      {description && <p className="mt-1 text-[11px] text-gray-muted max-w-md">{description}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
};

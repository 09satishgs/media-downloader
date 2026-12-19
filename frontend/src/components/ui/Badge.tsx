import React from 'react';

export type BadgeVariant = 'neutral' | 'info' | 'success' | 'warning' | 'danger';

export interface BadgeProps {
  variant?: BadgeVariant;
  children: React.ReactNode;
  className?: string;
}

const VARIANT_CLASSES: Record<BadgeVariant, string> = {
  neutral: 'bg-slate-surface text-gray-muted border-gray-border',
  info: 'bg-gray-hover text-white border-gray-border',
  success: 'bg-success-bg/60 text-success border-success-border/60',
  warning: 'bg-warning-bg/60 text-warning border-warning-border/60',
  danger: 'bg-danger/20 text-danger-text border-danger/50',
};

export const Badge: React.FC<BadgeProps> = ({
  variant = 'neutral',
  children,
  className = '',
}) => {
  return (
    <span
      className={`inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] font-medium rounded border ${VARIANT_CLASSES[variant]} ${className}`}
    >
      {children}
    </span>
  );
};

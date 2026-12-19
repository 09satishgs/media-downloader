import React from 'react';

export interface ProgressBarProps {
  percent: number;
  variant?: 'primary' | 'success' | 'warning' | 'danger';
  className?: string;
}

const BAR_COLORS = {
  primary: 'bg-white',
  success: 'bg-success',
  warning: 'bg-warning',
  danger: 'bg-danger',
};

export const ProgressBar: React.FC<ProgressBarProps> = ({
  percent,
  variant = 'primary',
  className = '',
}) => {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(percent) ? percent : 0));

  return (
    <div className={`w-full h-1.5 bg-gray-hover rounded-full overflow-hidden ${className}`}>
      <div
        className={`h-full transition-all duration-300 ease-out rounded-full ${BAR_COLORS[variant]}`}
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
};

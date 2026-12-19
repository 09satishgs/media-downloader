import React from 'react';

export interface CardProps {
  children: React.ReactNode;
  className?: string;
  padding?: 'none' | 'sm' | 'md' | 'lg';
}

const PADDING_CLASSES = {
  none: '',
  sm: 'p-2.5',
  md: 'p-3.5',
  lg: 'p-4',
};

export const Card: React.FC<CardProps> = ({
  children,
  className = '',
  padding = 'md',
}) => {
  return (
    <div
      className={`bg-slate-dark border border-gray-border rounded-md ${PADDING_CLASSES[padding]} ${className}`}
    >
      {children}
    </div>
  );
};

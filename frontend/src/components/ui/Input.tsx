import React from 'react';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  helperText?: string;
  leftIcon?: React.ReactNode;
  inputSize?: 'md' | 'lg';
  pill?: boolean;
}

export const Input: React.FC<InputProps> = ({
  label,
  error,
  helperText,
  leftIcon,
  inputSize = 'md',
  pill = false,
  className = '',
  id,
  ...rest
}) => {
  const inputId = id ?? (label ? label.toLowerCase().replace(/\s+/g, '-') : undefined);
  const sizeClass =
    inputSize === 'lg'
      ? leftIcon
        ? 'py-2.5 pl-10 pr-4 text-sm'
        : 'py-2.5 px-4 text-sm'
      : leftIcon
        ? 'py-2 pl-9 pr-3 text-xs'
        : 'py-2 px-3 text-xs';

  return (
    <div className="w-full">
      {label && (
        <label htmlFor={inputId} className="block text-xs font-medium text-gray-muted mb-1.5">
          {label}
        </label>
      )}
      <div className="relative">
        {leftIcon && (
          <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-gray-muted">
            {leftIcon}
          </div>
        )}
        <input
          id={inputId}
          className={`w-full bg-bg-black border ${pill ? 'rounded-full' : 'rounded'} text-white placeholder:text-gray-muted/60 focus:outline-none focus:ring-1 transition-colors ${sizeClass} ${
            error
              ? 'border-danger focus:ring-danger/60'
              : 'border-gray-border focus:border-white focus:ring-white/30'
          } ${className}`}
          {...rest}
        />
      </div>
      {error && <p className="mt-1 text-[11px] text-danger-text">{error}</p>}
      {!error && helperText && <p className="mt-1 text-[11px] text-gray-muted">{helperText}</p>}
    </div>
  );
};

import React from 'react';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  helperText?: string;
  leftIcon?: React.ReactNode;
}

export const Input: React.FC<InputProps> = ({
  label,
  error,
  helperText,
  leftIcon,
  className = '',
  id,
  ...rest
}) => {
  const inputId = id ?? (label ? label.toLowerCase().replace(/\s+/g, '-') : undefined);

  return (
    <div className="w-full">
      {label && (
        <label htmlFor={inputId} className="block text-[11px] font-medium text-gray-muted mb-1">
          {label}
        </label>
      )}
      <div className="relative">
        {leftIcon && (
          <div className="absolute inset-y-0 left-0 pl-2.5 flex items-center pointer-events-none text-gray-muted">
            {leftIcon}
          </div>
        )}
        <input
          id={inputId}
          className={`w-full bg-bg-black border rounded py-1.5 text-xs text-white placeholder:text-gray-muted/60 focus:outline-none focus:ring-1 transition-colors ${
            leftIcon ? 'pl-8 pr-2.5' : 'px-2.5'
          } ${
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

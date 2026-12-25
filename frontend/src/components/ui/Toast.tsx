import React from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';

export type ToastType = 'success' | 'error' | 'info';

export interface ToastItem {
  id: string;
  type: ToastType;
  message: string;
}

export interface ToastContainerProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

const TOAST_STYLES: Record<ToastType, { border: string; icon: React.ReactNode }> = {
  success: {
    border: 'border-success-border/60 bg-slate-surface text-white',
    icon: <CheckCircle2 className="h-4 w-4 text-success shrink-0" />,
  },
  error: {
    border: 'border-danger/80 bg-slate-surface text-white',
    icon: <AlertCircle className="h-4 w-4 text-danger shrink-0" />,
  },
  info: {
    border: 'border-gray-border bg-slate-surface text-white',
    icon: <Info className="h-4 w-4 text-gray-muted shrink-0" />,
  },
};

export const ToastContainer: React.FC<ToastContainerProps> = ({ toasts, onDismiss }) => {
  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-20 right-5 z-50 flex flex-col gap-1.5 max-w-sm w-full pointer-events-none">
      {toasts.map((toast) => {
        const style = TOAST_STYLES[toast.type];
        return (
          <div
            key={toast.id}
            className={`pointer-events-auto flex items-start gap-2 px-3 py-2 rounded-md border shadow-xl text-xs ${style.border}`}
          >
            <div className="mt-0.5">{style.icon}</div>
            <p className="flex-1 leading-relaxed">{toast.message}</p>
            <button
              onClick={() => onDismiss(toast.id)}
              className="text-gray-muted hover:text-white transition-colors cursor-pointer"
              aria-label="Dismiss notification"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};

import React, { createContext, useCallback, useContext, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';

export type ToastVariant = 'info' | 'success' | 'error';

interface ToastItem {
  id: string;
  message: string;
  variant: ToastVariant;
}

interface ToastContextValue {
  showToast: (message: string, variant?: ToastVariant) => void;
}

const ToastContext = createContext<ToastContextValue | undefined>(undefined);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (message: string, variant: ToastVariant = 'info') => {
      const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev, { id, message, variant }]);
      window.setTimeout(() => {
        dismiss(id);
      }, 4200);
    },
    [dismiss]
  );

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      {typeof document !== 'undefined' &&
        createPortal(
          <div
            aria-live="polite"
            aria-atomic="false"
            className="pointer-events-none fixed bottom-20 sm:bottom-6 right-4 sm:right-6 z-50 flex flex-col gap-2.5 max-w-[360px] w-[calc(100vw-2rem)]"
          >
            {toasts.map((toast) => {
              const Icon =
                toast.variant === 'success'
                  ? CheckCircle2
                  : toast.variant === 'error'
                  ? AlertCircle
                  : Info;
              const accentColor =
                toast.variant === 'success'
                  ? 'var(--color-success)'
                  : toast.variant === 'error'
                  ? 'var(--color-error)'
                  : 'var(--color-link)';

              return (
                <div
                  key={toast.id}
                  role="status"
                  style={{
                    backgroundColor: 'var(--color-popover-bg)',
                    borderColor: 'var(--color-card-border)',
                    color: 'var(--color-text)',
                    boxShadow: 'var(--shadow-inset), var(--shadow-popover)',
                    backdropFilter: 'var(--backdrop-card)',
                    WebkitBackdropFilter: 'var(--backdrop-card)',
                  }}
                  className="pointer-events-auto flex items-center gap-3 rounded-[16px] border px-4 py-3 text-[14px] leading-[1.4]"
                >
                  <span style={{ color: accentColor }} className="shrink-0">
                    <Icon className="h-4.5 w-4.5" />
                  </span>
                  <span className="flex-1 font-medium">{toast.message}</span>
                  <button
                    type="button"
                    onClick={() => dismiss(toast.id)}
                    aria-label="Dismiss notification"
                    style={{ color: 'var(--color-text-secondary)' }}
                    className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full hover:bg-[var(--color-border-subtle)] cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>,
          document.body
        )}
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return ctx;
}

import React from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info } from 'lucide-react';

export type AlertVariant = 'info' | 'success' | 'warning' | 'error';

interface AlertProps {
  variant?: AlertVariant;
  title?: string;
  children: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}

const ALERT_STYLES: Record<
  AlertVariant,
  { bg: string; fg: string; border: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  info: {
    bg: 'var(--color-accent-tint)',
    fg: 'var(--color-link)',
    border: 'rgba(31, 155, 182, 0.28)',
    Icon: Info,
  },
  success: {
    bg: 'var(--color-success-tint)',
    fg: 'var(--color-success)',
    border: 'rgba(29, 143, 62, 0.28)',
    Icon: CheckCircle2,
  },
  warning: {
    bg: 'var(--color-warning-tint)',
    fg: 'var(--color-warning)',
    border: 'rgba(178, 94, 0, 0.28)',
    Icon: AlertTriangle,
  },
  error: {
    bg: 'var(--color-error-tint)',
    fg: 'var(--color-error)',
    border: 'rgba(215, 0, 21, 0.28)',
    Icon: AlertCircle,
  },
};

export function Alert({
  variant = 'info',
  title,
  children,
  action,
  className = '',
}: AlertProps) {
  const { bg, fg, border, Icon } = ALERT_STYLES[variant];
  const isUrgent = variant === 'error' || variant === 'warning';

  return (
    <div
      role={isUrgent ? 'alert' : 'status'}
      aria-live={isUrgent ? 'assertive' : 'polite'}
      style={{
        backgroundColor: bg,
        borderColor: border,
        color: 'var(--color-text)',
      }}
      className={`flex items-start gap-3 rounded-[14px] border px-4 py-3 text-[14px] leading-[1.45] ${className}`}
    >
      <span style={{ color: fg }} className="mt-0.5 shrink-0">
        <Icon className="h-4.5 w-4.5" />
      </span>
      <div className="flex-1 min-w-0">
        {title && (
          <p style={{ color: fg }} className="font-semibold mb-0.5">
            {title}
          </p>
        )}
        <div style={{ color: 'var(--color-text)' }}>{children}</div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

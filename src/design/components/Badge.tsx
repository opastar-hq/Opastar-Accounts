import React from 'react';

export type BadgeVariant = 'neutral' | 'accent' | 'success' | 'warning' | 'error';

interface BadgeProps {
  children: React.ReactNode;
  variant?: BadgeVariant;
  className?: string;
}

const VARIANT_STYLES: Record<BadgeVariant, React.CSSProperties> = {
  neutral: {
    backgroundColor: 'var(--color-border-subtle)',
    color: 'var(--color-text-secondary)',
  },
  accent: {
    backgroundColor: 'var(--color-accent-tint)',
    color: 'var(--color-link)',
  },
  success: {
    backgroundColor: 'var(--color-success-tint)',
    color: 'var(--color-success)',
  },
  warning: {
    backgroundColor: 'var(--color-warning-tint)',
    color: 'var(--color-warning)',
  },
  error: {
    backgroundColor: 'var(--color-error-tint)',
    color: 'var(--color-error)',
  },
};

export function Badge({ children, variant = 'neutral', className = '' }: BadgeProps) {
  return (
    <span
      style={VARIANT_STYLES[variant]}
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[12px] leading-[1.4] font-semibold whitespace-nowrap shrink-0 ${className}`}
    >
      {children}
    </span>
  );
}

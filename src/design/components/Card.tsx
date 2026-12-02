import React from 'react';

export type CardVariant = 'surface' | 'surface-2' | 'dark';
export type CardPadding = 'none' | 'md' | 'lg';

interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: CardVariant;
  padding?: CardPadding;
  hoverable?: boolean;
}

const PADDING_CLASSES: Record<CardPadding, string> = {
  none: '',
  md: 'p-4 sm:p-5',
  lg: 'p-5 sm:p-6',
};

export function Card({
  variant = 'surface',
  padding = 'lg',
  hoverable = false,
  className = '',
  style,
  children,
  ...rest
}: CardProps) {
  const variantStyles: Record<CardVariant, React.CSSProperties> = {
    surface: {
      backgroundColor: 'var(--color-card-bg)',
      borderColor: 'var(--color-card-border)',
      color: 'var(--color-text)',
      boxShadow: 'var(--shadow-inset), var(--shadow-card)',
      backdropFilter: 'var(--backdrop-card)',
      WebkitBackdropFilter: 'var(--backdrop-card)',
    },
    'surface-2': {
      backgroundColor: 'var(--color-card-2-bg)',
      borderColor: 'var(--color-card-border)',
      color: 'var(--color-text)',
      boxShadow: 'var(--shadow-inset), var(--shadow-card)',
      backdropFilter: 'var(--backdrop-card)',
      WebkitBackdropFilter: 'var(--backdrop-card)',
    },
    dark: {
      backgroundColor: 'rgba(6, 33, 52, 0.88)',
      borderColor: 'rgba(172, 218, 228, 0.15)',
      color: '#f7fbfc',
      boxShadow: 'inset 0 1px 0 rgba(172, 218, 228, 0.1), 0 10px 28px rgba(1, 10, 18, 0.28)',
      backdropFilter: 'var(--backdrop-card)',
      WebkitBackdropFilter: 'var(--backdrop-card)',
    },
  };

  return (
    <div
      style={{
        ...variantStyles[variant],
        ...style,
      }}
      className={[
        'rounded-[18px] sm:rounded-[20px] border',
        PADDING_CLASSES[padding],
        hoverable ? 'opastar-transition hover:shadow-[var(--shadow-hover)]' : '',
        className,
      ].join(' ')}
      {...rest}
    >
      {children}
    </div>
  );
}

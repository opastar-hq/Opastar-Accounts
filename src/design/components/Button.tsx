import React from 'react';
import { Spinner } from './Spinner';

export type ButtonVariant = 'primary' | 'secondary' | 'text' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  fullWidth?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
}

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'min-h-[36px] px-4 py-1.5 text-[14px]',
  md: 'min-h-[42px] px-5 py-2 text-[15px]',
  lg: 'min-h-[48px] px-6 py-2.5 text-[17px]',
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      variant = 'primary',
      size = 'md',
      loading = false,
      fullWidth = false,
      leftIcon,
      rightIcon,
      disabled,
      children,
      className = '',
      type = 'button',
      ...rest
    },
    ref
  ) => {
    const isDisabled = disabled || loading;

    const getVariantClasses = () => {
      switch (variant) {
        case 'primary':
          return [
            'bg-[var(--color-primary-bg)] text-[var(--color-primary-text)]',
            'hover:bg-[var(--color-primary-bg-hover)]',
            'shadow-[var(--shadow-card)]',
          ].join(' ');
        case 'secondary':
          return [
            'bg-[var(--color-card-2-bg)] text-[var(--color-text)]',
            'border border-[var(--color-border)]',
            'shadow-[var(--shadow-inset)]',
            'hover:border-[var(--color-accent)]',
          ].join(' ');
        case 'danger':
          return [
            'bg-[var(--color-error-tint)] text-[var(--color-error)]',
            'border border-[var(--color-error)]/25',
            'hover:bg-[var(--color-error)] hover:text-white',
          ].join(' ');
        case 'text':
          return [
            'bg-transparent text-[var(--color-link)]',
            'hover:bg-[var(--color-accent-tint)]',
          ].join(' ');
      }
    };

    return (
      <button
        ref={ref}
        type={type}
        disabled={isDisabled}
        aria-busy={loading || undefined}
        className={[
          'opastar-transition inline-flex items-center justify-center gap-2 rounded-full font-semibold',
          'whitespace-nowrap shrink-0 cursor-pointer select-none',
          'disabled:opacity-55 disabled:cursor-not-allowed',
          SIZE_CLASSES[size],
          fullWidth ? 'w-full' : '',
          getVariantClasses(),
          className,
        ].join(' ')}
        {...rest}
      >
        {loading ? (
          <Spinner size="sm" />
        ) : (
          leftIcon && <span className="inline-flex shrink-0">{leftIcon}</span>
        )}
        <span>{children}</span>
        {!loading && rightIcon && <span className="inline-flex shrink-0">{rightIcon}</span>}
      </button>
    );
  }
);

Button.displayName = 'Button';

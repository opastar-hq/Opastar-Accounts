import React from 'react';

interface ListRowProps {
  icon?: React.ReactNode;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  meta?: React.ReactNode;
  trailing?: React.ReactNode;
  onClick?: () => void;
  className?: string;
}

export function ListRow({
  icon,
  title,
  subtitle,
  meta,
  trailing,
  onClick,
  className = '',
}: ListRowProps) {
  const Wrapper = onClick ? 'button' : 'div';

  return (
    <Wrapper
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={[
        'w-full flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4 py-3.5 px-1 text-left',
        onClick
          ? 'opastar-transition rounded-[12px] px-3 -mx-2 hover:bg-[var(--color-border-subtle)] cursor-pointer'
          : '',
        className,
      ].join(' ')}
    >
      <div className="flex items-start sm:items-center gap-3.5 min-w-0 flex-1 w-full">
        {icon && (
          <span
            style={{
              backgroundColor: 'var(--color-accent-tint)',
              color: 'var(--color-link)',
              borderColor: 'var(--color-card-border)',
            }}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] border"
          >
            {icon}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span
              style={{ color: 'var(--color-text)' }}
              className="text-[15px] leading-[1.4] font-semibold break-words"
            >
              {title}
            </span>
            {meta}
          </div>
          {subtitle && (
            <p
              style={{ color: 'var(--color-text-secondary)' }}
              className="text-[14px] leading-[1.45] mt-0.5 break-words"
            >
              {subtitle}
            </p>
          )}
        </div>
      </div>
      {trailing && (
        <div className="w-full sm:w-auto shrink-0 flex flex-wrap items-center gap-2 sm:justify-end">
          {trailing}
        </div>
      )}
    </Wrapper>
  );
}

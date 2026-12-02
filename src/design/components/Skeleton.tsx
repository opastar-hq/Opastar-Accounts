import React from 'react';

interface SkeletonProps {
  className?: string;
  rounded?: 'sm' | 'md' | 'lg' | 'pill';
}

const ROUNDED_MAP = {
  sm: 'rounded-[8px]',
  md: 'rounded-[12px]',
  lg: 'rounded-[18px]',
  pill: 'rounded-full',
} as const;

export function Skeleton({ className = 'h-5 w-full', rounded = 'md' }: SkeletonProps) {
  return (
    <div
      aria-hidden="true"
      style={{ backgroundColor: 'var(--color-border-subtle)' }}
      className={`animate-pulse ${ROUNDED_MAP[rounded]} ${className}`}
    />
  );
}

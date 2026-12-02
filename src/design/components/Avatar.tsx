import React from 'react';

export type AvatarSize = 'sm' | 'md' | 'lg' | 'xl';

interface AvatarProps {
  name: string;
  src?: string | null;
  size?: AvatarSize;
  className?: string;
}

const SIZE_MAP: Record<AvatarSize, { box: string; text: string }> = {
  sm: { box: 'h-8 w-8', text: 'text-[12px]' },
  md: { box: 'h-10 w-10', text: 'text-[14px]' },
  lg: { box: 'h-14 w-14', text: 'text-[18px]' },
  xl: { box: 'h-18 w-18', text: 'text-[22px]' },
};

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'O';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function Avatar({ name, src, size = 'md', className = '' }: AvatarProps) {
  const { box, text } = SIZE_MAP[size];

  if (src) {
    return (
      <img
        src={src}
        alt={name}
        referrerPolicy="no-referrer"
        style={{ borderColor: 'var(--color-border-subtle)' }}
        className={`${box} rounded-full object-cover border shrink-0 ${className}`}
      />
    );
  }

  return (
    <span
      aria-label={name}
      style={{
        backgroundColor: 'var(--color-accent-tint)',
        color: 'var(--color-link)',
        borderColor: 'var(--color-card-border)',
      }}
      className={`${box} ${text} inline-flex items-center justify-center rounded-full border font-semibold select-none shrink-0 ${className}`}
    >
      {getInitials(name)}
    </span>
  );
}

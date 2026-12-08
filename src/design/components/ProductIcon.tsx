import React from 'react';
import { AppWindow, Wallet } from 'lucide-react';
import { Logo } from './Logo';

interface ProductIconProps {
  productId: string;
  domain?: string;
  size?: 'sm' | 'md';
}

export function ProductIcon({ productId, domain = '', size = 'md' }: ProductIconProps) {
  const normalizedId = productId.toLowerCase();
  const normalizedDomain = domain.toLowerCase();
  const boxClass = size === 'sm' ? 'h-9 w-9 rounded-[10px]' : 'h-10 w-10 sm:h-11 sm:w-11 rounded-[12px]';

  const isOpastarCore =
    normalizedId === 'opastar-web' ||
    normalizedId === 'accounts-portal' ||
    normalizedDomain === 'opastar.com' ||
    normalizedDomain === 'accounts.opastar.com';

  return (
    <span
      style={{
        backgroundColor: 'var(--color-accent-tint)',
        color: 'var(--color-link)',
        borderColor: 'var(--color-card-border)',
      }}
      className={`inline-flex ${boxClass} shrink-0 items-center justify-center border`}
    >
      {normalizedId === 'kespend' || normalizedDomain.startsWith('kespend.') ? (
        <Wallet className={size === 'sm' ? 'h-4.5 w-4.5' : 'h-5 w-5'} />
      ) : isOpastarCore ? (
        <Logo size={size === 'sm' ? 20 : 22} />
      ) : (
        <AppWindow className={size === 'sm' ? 'h-4.5 w-4.5' : 'h-5 w-5'} />
      )}
    </span>
  );
}

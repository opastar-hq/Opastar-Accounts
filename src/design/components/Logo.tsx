import React from 'react';
import { useTheme } from '../ThemeContext';
import { productTheme } from '../../theme/theme.product';

export function LogoFilterDefs() {
  return (
    <svg
      width="0"
      height="0"
      aria-hidden="true"
      focusable="false"
      className="pointer-events-none absolute h-0 w-0 overflow-hidden"
    >
      <defs>
        <filter id="opastar-logo-dark" colorInterpolationFilters="sRGB">
          <feColorMatrix
            type="matrix"
            values="1 0 -1.35 0.97 0  0 -0.55 0 0.98 0  0 0 -0.30 0.99 0  0 0 0 1 0"
          />
        </filter>
      </defs>
    </svg>
  );
}

interface LogoProps {
  size?: number;
  showWordmark?: boolean;
  wordmarkSize?: number;
  onDarkBand?: boolean;
  className?: string;
}

export function Logo({
  size = 28,
  showWordmark = false,
  wordmarkSize = 24,
  onDarkBand = false,
  className = '',
}: LogoProps) {
  const { resolvedTheme } = useTheme();
  const useDarkFilter = onDarkBand || resolvedTheme === 'dark';

  return (
    <span className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <img
        src={productTheme.brand.logoSrc}
        alt="Opastar"
        width={size}
        height={size}
        referrerPolicy="no-referrer"
        style={{
          width: `${size}px`,
          height: `${size}px`,
          filter: useDarkFilter ? `url(#${productTheme.brand.darkFilterId})` : 'none',
        }}
        className="shrink-0 object-contain"
      />
      {showWordmark && (
        <span
          style={{
            fontSize: `${wordmarkSize}px`,
            lineHeight: 1.1,
            letterSpacing: 'var(--tracking-heading)',
            color: onDarkBand ? '#f7fbfc' : 'var(--color-text)',
          }}
          className="font-semibold whitespace-nowrap shrink-0"
        >
          {productTheme.brand.name}
        </span>
      )}
    </span>
  );
}

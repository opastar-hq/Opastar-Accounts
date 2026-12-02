import React from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';
import { ThemeMode, useTheme } from '../ThemeContext';
import { contentEn } from '../../content/content.en';

interface ThemeToggleProps {
  showLabels?: boolean;
  className?: string;
}

const OPTIONS: Array<{
  value: ThemeMode;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  { value: 'light', label: contentEn.header.themeLabels.light, Icon: Sun },
  { value: 'dark', label: contentEn.header.themeLabels.dark, Icon: Moon },
  { value: 'auto', label: contentEn.header.themeLabels.auto, Icon: Monitor },
];

export function ThemeToggle({ showLabels = false, className = '' }: ThemeToggleProps) {
  const { theme, setTheme } = useTheme();

  return (
    <div
      role="radiogroup"
      aria-label="Color theme"
      style={{
        backgroundColor: 'var(--color-surface)',
        borderColor: 'var(--color-card-border)',
      }}
      className={`inline-flex items-center gap-0.5 rounded-full border p-1 ${className}`}
    >
      {OPTIONS.map(({ value, label, Icon }) => {
        const active = theme === value;
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={`${label} theme`}
            title={`${label} theme`}
            onClick={() => setTheme(value)}
            style={
              active
                ? {
                    backgroundColor: 'var(--color-surface-2)',
                    color: 'var(--color-text)',
                    boxShadow: 'var(--shadow-card)',
                  }
                : {
                    color: 'var(--color-text-secondary)',
                  }
            }
            className={[
              'opastar-transition inline-flex items-center justify-center gap-1.5 rounded-full cursor-pointer whitespace-nowrap shrink-0',
              showLabels ? 'h-7 px-2.5 text-[12px] font-semibold' : 'h-7 w-7',
              !active ? 'hover:text-[var(--color-text)]' : '',
            ].join(' ')}
          >
            <Icon className="h-3.5 w-3.5 shrink-0" />
            {showLabels && <span>{label}</span>}
          </button>
        );
      })}
    </div>
  );
}

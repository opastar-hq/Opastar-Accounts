import React from 'react';

export interface TabOption {
  id: string;
  label: string;
  count?: number;
}

interface TabsProps {
  items: TabOption[];
  activeId: string;
  onChange: (id: string) => void;
  className?: string;
}

export function Tabs({ items, activeId, onChange, className = '' }: TabsProps) {
  return (
    <div
      role="tablist"
      style={{
        backgroundColor: 'var(--color-surface)',
        borderColor: 'var(--color-card-border)',
      }}
      className={`inline-flex items-center gap-1 rounded-full border p-1 overflow-x-auto max-w-full ${className}`}
    >
      {items.map((item) => {
        const selected = item.id === activeId;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={() => onChange(item.id)}
            style={
              selected
                ? {
                    backgroundColor: 'var(--color-surface-2)',
                    color: 'var(--color-text)',
                    boxShadow: 'var(--shadow-card)',
                  }
                : {
                    color: 'var(--color-text-secondary)',
                  }
            }
            className="opastar-transition inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] font-semibold whitespace-nowrap shrink-0 cursor-pointer hover:text-[var(--color-text)]"
          >
            <span>{item.label}</span>
            {typeof item.count === 'number' && (
              <span className="tabular-nums opacity-75">({item.count})</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

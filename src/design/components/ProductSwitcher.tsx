import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowUpRight, LayoutGrid, Wallet } from 'lucide-react';
import { productTheme } from '../../theme/theme.product';
import { contentEn } from '../../content/content.en';
import { Badge } from './Badge';

export function ProductSwitcher() {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const [coords, setCoords] = useState<{ top: number; right: number }>({ top: 64, right: 24 });

  useEffect(() => {
    if (!open) return;

    const updatePosition = () => {
      if (!triggerRef.current) return;
      const rect = triggerRef.current.getBoundingClientRect();
      setCoords({
        top: rect.bottom + 8,
        right: Math.max(16, window.innerWidth - rect.right),
      });
    };

    updatePosition();

    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        popoverRef.current &&
        !popoverRef.current.contains(target) &&
        triggerRef.current &&
        !triggerRef.current.contains(target)
      ) {
        setOpen(false);
      }
    };

    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleEscape);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [open]);

  const kespend = productTheme.ecosystem.find((p) => p.id === 'kespend')!;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={contentEn.header.ecosystemTitle}
        style={{
          color: 'var(--color-text-secondary)',
          borderColor: open ? 'var(--color-accent)' : 'transparent',
        }}
        className="opastar-transition inline-flex h-9 w-9 items-center justify-center rounded-full border hover:bg-[var(--color-border-subtle)] hover:text-[var(--color-text)] cursor-pointer shrink-0"
      >
        <LayoutGrid className="h-4.5 w-4.5" />
      </button>

      {open &&
        createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label={contentEn.header.ecosystemTitle}
            style={{
              top: `${coords.top}px`,
              right: `${coords.right}px`,
              backgroundColor: 'var(--color-popover-bg)',
              borderColor: 'var(--color-card-border)',
              color: 'var(--color-text)',
              boxShadow: 'var(--shadow-inset), var(--shadow-popover)',
              backdropFilter: 'var(--backdrop-card)',
              WebkitBackdropFilter: 'var(--backdrop-card)',
            }}
            className="fixed z-50 w-[300px] rounded-[20px] border p-4"
          >
            <div className="flex items-center justify-between mb-3">
              <span
                style={{ color: 'var(--color-text-secondary)' }}
                className="text-[12px] font-semibold"
              >
                {contentEn.header.ecosystemTitle}
              </span>
              <a
                href="https://opastar.com"
                target="_blank"
                rel="noopener noreferrer"
                style={{ color: 'var(--color-link)' }}
                className="inline-flex items-center gap-1 text-[12px] font-semibold hover:underline whitespace-nowrap shrink-0"
              >
                <span>{contentEn.header.allProductsLink}</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </a>
            </div>

            <a
              href={kespend.href}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setOpen(false)}
              style={{
                backgroundColor: 'var(--color-surface-2)',
                borderColor: 'var(--color-card-border)',
              }}
              className="opastar-transition block rounded-[14px] border p-3.5 hover:border-[var(--color-accent)]"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    style={{
                      backgroundColor: 'var(--color-accent-tint)',
                      color: 'var(--color-link)',
                    }}
                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px]"
                  >
                    <Wallet className="h-4.5 w-4.5" />
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        style={{ color: 'var(--color-text)' }}
                        className="text-[15px] font-semibold truncate"
                      >
                        {kespend.name}
                      </span>
                      <Badge variant="success">{kespend.status}</Badge>
                    </div>
                    <p
                      style={{ color: 'var(--color-text-secondary)' }}
                      className="text-[12px] truncate"
                    >
                      {kespend.domain}
                    </p>
                  </div>
                </div>
                <ArrowUpRight
                  style={{ color: 'var(--color-text-secondary)' }}
                  className="h-4 w-4 shrink-0 mt-0.5"
                />
              </div>
              <p
                style={{ color: 'var(--color-text-secondary)' }}
                className="text-[13px] leading-[1.4] mt-2.5"
              >
                {kespend.tagline}
              </p>
            </a>
          </div>,
          document.body
        )}
    </>
  );
}

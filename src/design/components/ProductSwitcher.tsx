import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowUpRight, LayoutGrid } from 'lucide-react';
import { Link } from 'react-router-dom';
import { contentEn } from '../../content/content.en';
import { useBackend } from '../../lib/useBackend';
import type { ConnectedProduct } from '../../services/types';
import { Badge } from './Badge';
import { ProductIcon } from './ProductIcon';
import { Skeleton } from './Skeleton';

export function ProductSwitcher() {
  const backend = useBackend();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [products, setProducts] = useState<ConnectedProduct[] | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const [coords, setCoords] = useState<{ top: number; right: number }>({ top: 64, right: 24 });

  useEffect(() => {
    if (!open || products !== null) return;
    let active = true;
    setLoading(true);
    backend.preferences
      .listConnectedProducts()
      .then((list) => {
        if (active) {
          setProducts(list.filter((item) => item.status === 'Active'));
        }
      })
      .catch(() => {
        if (active) setProducts([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, products, backend]);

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
        className="opastar-transition inline-flex h-11 w-11 items-center justify-center rounded-full border hover:bg-[var(--color-border-subtle)] hover:text-[var(--color-text)] cursor-pointer shrink-0"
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
            className="fixed z-50 w-[min(320px,calc(100vw-32px))] rounded-[20px] border p-4"
          >
            <div className="flex items-center justify-between gap-2 mb-3">
              <span
                style={{ color: 'var(--color-text-secondary)' }}
                className="text-[12px] font-semibold"
              >
                {contentEn.header.ecosystemTitle}
              </span>
              <Link
                to="/account/products"
                onClick={() => setOpen(false)}
                style={{ color: 'var(--color-link)' }}
                className="inline-flex items-center gap-1 text-[12px] font-semibold hover:underline whitespace-nowrap shrink-0"
              >
                <span>{contentEn.header.allProductsLink}</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            {loading ? (
              <div className="flex flex-col gap-2.5">
                <Skeleton className="h-20 w-full" rounded="lg" />
                <Skeleton className="h-20 w-full" rounded="lg" />
              </div>
            ) : !products || products.length === 0 ? (
              <div
                style={{
                  backgroundColor: 'var(--color-surface-2)',
                  borderColor: 'var(--color-card-border)',
                  color: 'var(--color-text-secondary)',
                }}
                className="rounded-[14px] border p-3.5 text-[13px]"
              >
                No active connected applications right now.
              </div>
            ) : (
              <div className="flex flex-col gap-2.5 max-h-[320px] overflow-y-auto">
                {products.map((product) => (
                  <a
                    key={product.id}
                    href={product.href}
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
                        <ProductIcon productId={product.id} domain={product.domain} size="sm" />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span
                              style={{ color: 'var(--color-text)' }}
                              className="text-[15px] font-semibold truncate"
                            >
                              {product.name}
                            </span>
                            <Badge variant="success">{product.status}</Badge>
                          </div>
                          <p
                            style={{ color: 'var(--color-text-secondary)' }}
                            className="text-[12px] truncate"
                          >
                            {product.domain}
                          </p>
                        </div>
                      </div>
                      <ArrowUpRight
                        style={{ color: 'var(--color-text-secondary)' }}
                        className="h-4 w-4 shrink-0 mt-0.5"
                      />
                    </div>
                    {product.description && (
                      <p
                        style={{ color: 'var(--color-text-secondary)' }}
                        className="text-[13px] leading-[1.4] mt-2.5 line-clamp-2"
                      >
                        {product.description}
                      </p>
                    )}
                  </a>
                ))}
              </div>
            )}
          </div>,
          document.body
        )}
    </>
  );
}

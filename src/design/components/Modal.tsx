import React, { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  maxWidthClass?: string;
  closeOnBack?: boolean;
}

// Coordinates modal history entries across chained modals (e.g. ReauthModal -> EmailModal)
// so browser/mobile Back button closes the active modal without breaking route history.
let pendingBackTimer: number | null = null;
let pendingBackPath: string | null = null;
let pendingBackModalId: string | null = null;

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  maxWidthClass = 'max-w-[480px]',
  closeOnBack = true,
}: ModalProps) {
  const titleId = useId();
  const descriptionId = useId();
  const modalHistoryId = useId();
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;

    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const focusRaf = window.requestAnimationFrame(() => {
      const panel = dialogRef.current;
      if (!panel) return;
      if (!panel.contains(document.activeElement)) {
        const focusables = panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR);
        if (focusables.length > 0) {
          focusables[0].focus();
        } else {
          panel.focus();
        }
      }
    });

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCloseRef.current();
        return;
      }

      if (e.key === 'Tab' && dialogRef.current) {
        const focusables = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
        ).filter((el) => el.offsetParent !== null || el === document.activeElement);

        if (focusables.length === 0) {
          e.preventDefault();
          dialogRef.current.focus();
          return;
        }

        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement;

        if (e.shiftKey) {
          if (active === first || !dialogRef.current.contains(active)) {
            e.preventDefault();
            last.focus();
          }
        } else if (active === last || !dialogRef.current.contains(active)) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);

    let closedByPopstate = false;
    const openedPath = window.location.pathname + window.location.search;

    if (closeOnBack) {
      const currentState =
        window.history.state && typeof window.history.state === 'object'
          ? (window.history.state as Record<string, unknown>)
          : {};

      if (
        pendingBackTimer !== null &&
        pendingBackPath === openedPath &&
        currentState.opastarModalId === pendingBackModalId
      ) {
        window.clearTimeout(pendingBackTimer);
        pendingBackTimer = null;
        pendingBackPath = null;
        pendingBackModalId = null;
        window.history.replaceState(
          { ...currentState, opastarModalId: modalHistoryId },
          ''
        );
      } else {
        if (pendingBackTimer !== null) {
          window.clearTimeout(pendingBackTimer);
          pendingBackTimer = null;
          pendingBackPath = null;
          pendingBackModalId = null;
        }
        window.history.pushState(
          { ...currentState, opastarModalId: modalHistoryId },
          ''
        );
      }
    }

    const handlePopState = () => {
      if (!closeOnBack) return;
      const activeId =
        window.history.state && typeof window.history.state === 'object'
          ? (window.history.state as Record<string, unknown>).opastarModalId
          : undefined;
      if (activeId !== modalHistoryId) {
        closedByPopstate = true;
        onCloseRef.current();
      }
    };

    if (closeOnBack) {
      window.addEventListener('popstate', handlePopState);
    }

    return () => {
      window.cancelAnimationFrame(focusRaf);
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);

      const previousFocus = previousFocusRef.current;
      previousFocusRef.current = null;
      if (previousFocus && previousFocus.isConnected) {
        window.requestAnimationFrame(() => {
          previousFocus.focus();
        });
      }

      if (closeOnBack) {
        window.removeEventListener('popstate', handlePopState);
        const currentState =
          window.history.state && typeof window.history.state === 'object'
            ? (window.history.state as Record<string, unknown>)
            : null;
        const currentPath = window.location.pathname + window.location.search;
        if (
          !closedByPopstate &&
          currentPath === openedPath &&
          currentState?.opastarModalId === modalHistoryId
        ) {
          pendingBackPath = openedPath;
          pendingBackModalId = modalHistoryId;
          pendingBackTimer = window.setTimeout(() => {
            pendingBackTimer = null;
            pendingBackPath = null;
            pendingBackModalId = null;
            const latestState =
              window.history.state && typeof window.history.state === 'object'
                ? (window.history.state as Record<string, unknown>)
                : null;
            if (
              window.location.pathname + window.location.search === openedPath &&
              latestState?.opastarModalId === modalHistoryId
            ) {
              window.history.back();
            }
          }, 0);
        }
      }
    };
  }, [open, closeOnBack, modalHistoryId]);

  if (!open) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
    >
      <div
        onClick={onClose}
        style={{
          backgroundColor: 'var(--color-overlay-backdrop)',
          backdropFilter: 'blur(8px)',
          WebkitBackdropFilter: 'blur(8px)',
        }}
        className="fixed inset-0 transition-opacity"
        aria-hidden="true"
      />
      <div
        ref={dialogRef}
        tabIndex={-1}
        style={{
          backgroundColor: 'var(--color-popover-bg)',
          borderColor: 'var(--color-card-border)',
          color: 'var(--color-text)',
          boxShadow: 'var(--shadow-inset), var(--shadow-popover)',
          backdropFilter: 'var(--backdrop-card)',
          WebkitBackdropFilter: 'var(--backdrop-card)',
        }}
        className={`relative z-10 w-full ${maxWidthClass} rounded-[24px] border p-5 sm:p-6 max-h-[90dvh] overflow-y-auto focus:outline-none`}
      >
        <div className="flex items-start justify-between gap-4 mb-4">
          <div className="min-w-0">
            <h2
              id={titleId}
              style={{ color: 'var(--color-text)' }}
              className="type-h3 text-[20px] sm:text-[22px]"
            >
              {title}
            </h2>
            {description && (
              <p
                id={descriptionId}
                style={{ color: 'var(--color-text-secondary)' }}
                className="text-[14px] leading-[1.45] mt-1"
              >
                {description}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            style={{ color: 'var(--color-text-secondary)' }}
            className="opastar-transition inline-flex h-11 w-11 -mr-1.5 -mt-1.5 shrink-0 items-center justify-center rounded-full hover:bg-[var(--color-border-subtle)] hover:text-[var(--color-text)] cursor-pointer"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        <div>{children}</div>

        {footer && (
          <div
            style={{ borderColor: 'var(--color-border-subtle)' }}
            className="mt-6 pt-4 border-t flex flex-wrap-reverse items-center justify-end gap-3"
          >
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}

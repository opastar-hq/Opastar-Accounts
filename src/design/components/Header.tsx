import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { LogOut, Shield, SlidersHorizontal, User } from 'lucide-react';
import { Logo } from './Logo';
import { ThemeToggle } from './ThemeToggle';
import { ProductSwitcher } from './ProductSwitcher';
import { Avatar } from './Avatar';
import { Modal } from './Modal';
import { Button } from './Button';
import { Alert } from './Alert';
import { useAuth } from '../../context/AuthContext';
import { contentEn } from '../../content/content.en';

interface HeaderProps {
  variant?: 'auth' | 'account';
}

export function Header({ variant = 'auth' }: HeaderProps) {
  const { user, signingOut, signOut } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const [signOutConfirmOpen, setSignOutConfirmOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [coords, setCoords] = useState<{ top: number; right: number }>({ top: 64, right: 24 });

  useEffect(() => {
    if (!menuOpen) return;

    const updatePosition = () => {
      if (!triggerRef.current) return;
      const rect = triggerRef.current.getBoundingClientRect();
      setCoords({
        top: rect.bottom + 8,
        right: Math.max(16, window.innerWidth - rect.right),
      });
    };

    updatePosition();

    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        menuRef.current &&
        !menuRef.current.contains(target) &&
        triggerRef.current &&
        !triggerRef.current.contains(target)
      ) {
        setMenuOpen(false);
      }
    };

    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        triggerRef.current?.focus();
      }
    };

    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEscape);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [menuOpen]);

  const handleRequestSignOut = () => {
    if (signingOut) return;
    setMenuOpen(false);
    setSignOutConfirmOpen(true);
  };

  const handleConfirmSignOut = async () => {
    if (signingOut) return;
    setSignOutConfirmOpen(false);
    await signOut({ reason: 'user' });
  };

  return (
    <header className="sticky top-0 z-30 h-[56px] w-full">
      {/* Inner -z-10 backdrop blur layer so nested popovers never break backdrop-filter */}
      <div
        aria-hidden="true"
        style={{
          backgroundColor: 'var(--color-header-bg)',
          borderColor: 'var(--color-border-subtle)',
          backdropFilter: 'var(--backdrop-card)',
          WebkitBackdropFilter: 'var(--backdrop-card)',
        }}
        className="pointer-events-none absolute inset-0 -z-10 border-b"
      />

      <div className="mx-auto flex h-full w-full max-w-[1080px] items-center justify-between gap-4 px-4 sm:px-6">
        <Link
          to={variant === 'account' ? '/account' : '/signin'}
          className="inline-flex items-center rounded-[10px] py-1 focus-visible:outline-2 shrink-0"
        >
          <Logo size={28} showWordmark wordmarkSize={24} />
        </Link>

        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <ThemeToggle />

          {variant === 'account' && user && (
            <>
              <ProductSwitcher />

              <button
                ref={triggerRef}
                type="button"
                onClick={() => setMenuOpen((prev) => !prev)}
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                aria-label="Open account menu"
                style={{
                  borderColor: menuOpen ? 'var(--color-accent)' : 'transparent',
                }}
                className="opastar-transition inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border p-0.5 hover:border-[var(--color-border)] cursor-pointer shrink-0"
              >
                <Avatar name={user.name} src={user.avatarUrl} size="sm" />
              </button>
            </>
          )}
        </div>
      </div>

      {menuOpen &&
        user &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            aria-label="Account menu"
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
            className="fixed z-50 w-[264px] rounded-[20px] border p-2"
          >
            <div
              style={{ borderColor: 'var(--color-border-subtle)' }}
              className="flex items-center gap-3 px-3 py-2.5 border-b mb-1.5"
            >
              <Avatar name={user.name} src={user.avatarUrl} size="md" />
              <div className="min-w-0">
                <p className="text-[14px] font-semibold truncate">{user.name}</p>
                <p
                  style={{ color: 'var(--color-text-secondary)' }}
                  className="text-[12px] font-medium truncate"
                >
                  {user.opastarEmail || user.email}
                </p>
                {user.email && user.opastarEmail && user.email !== user.opastarEmail && (
                  <p
                    style={{ color: 'var(--color-text-secondary)' }}
                    className="text-[11px] opacity-85 truncate"
                  >
                    {user.email}
                  </p>
                )}
              </div>
            </div>

            <Link
              to="/account"
              role="menuitem"
              onClick={() => setMenuOpen(false)}
              className="opastar-transition flex min-h-[44px] items-center gap-2.5 rounded-[12px] px-3 py-2 text-[14px] font-medium hover:bg-[var(--color-border-subtle)]"
            >
              <User className="h-4 w-4 shrink-0 opacity-75" />
              <span>{contentEn.header.accountMenu.manageAccount}</span>
            </Link>
            <Link
              to="/account/security"
              role="menuitem"
              onClick={() => setMenuOpen(false)}
              className="opastar-transition flex min-h-[44px] items-center gap-2.5 rounded-[12px] px-3 py-2 text-[14px] font-medium hover:bg-[var(--color-border-subtle)]"
            >
              <Shield className="h-4 w-4 shrink-0 opacity-75" />
              <span>{contentEn.header.accountMenu.security}</span>
            </Link>
            <Link
              to="/account/preferences"
              role="menuitem"
              onClick={() => setMenuOpen(false)}
              className="opastar-transition flex min-h-[44px] items-center gap-2.5 rounded-[12px] px-3 py-2 text-[14px] font-medium hover:bg-[var(--color-border-subtle)]"
            >
              <SlidersHorizontal className="h-4 w-4 shrink-0 opacity-75" />
              <span>{contentEn.header.accountMenu.preferences}</span>
            </Link>

            <div
              style={{ borderColor: 'var(--color-border-subtle)' }}
              className="mt-1.5 pt-1.5 border-t"
            >
              <button
                type="button"
                role="menuitem"
                disabled={signingOut}
                onClick={handleRequestSignOut}
                style={{ color: 'var(--color-error)' }}
                className="opastar-transition w-full flex min-h-[44px] items-center gap-2.5 rounded-[12px] px-3 py-2 text-[14px] font-medium hover:bg-[var(--color-error-tint)] cursor-pointer text-left disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <LogOut className="h-4 w-4 shrink-0" />
                <span>{contentEn.header.accountMenu.signOut}</span>
              </button>
            </div>
          </div>,
          document.body
        )}

      <Modal
        open={signOutConfirmOpen}
        onClose={() => !signingOut && setSignOutConfirmOpen(false)}
        title="Sign out of Opastar?"
        description={
          user
            ? `Active account: ${
                user.opastarEmail && user.email && user.email !== user.opastarEmail
                  ? `${user.opastarEmail} (${user.email})`
                  : user.opastarEmail ?? user.email
              }`
            : undefined
        }
        footer={
          <>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setSignOutConfirmOpen(false)}
              disabled={signingOut}
            >
              Stay signed in
            </Button>
            <Button
              variant="danger"
              size="sm"
              leftIcon={<LogOut className="h-4 w-4" />}
              onClick={handleConfirmSignOut}
              loading={signingOut}
            >
              {contentEn.header.accountMenu.signOut}
            </Button>
          </>
        }
      >
        <Alert variant="warning" title="Session will end on this device">
          You will be signed out of your current Opastar session. Any unsaved changes on open pages
          will be lost, and you will need to sign in again (including two-factor verification if
          enabled) to continue.
        </Alert>
      </Modal>
    </header>
  );
}

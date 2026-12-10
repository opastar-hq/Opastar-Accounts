import React, { useEffect, useRef, useState } from 'react';
import { NavLink, Navigate, useLocation } from 'react-router-dom';
import {
  Database,
  Home,
  Laptop,
  LayoutGrid,
  MoreHorizontal,
  Shield,
  SlidersHorizontal,
  User,
} from 'lucide-react';
import { Header } from '../design/components/Header';
import { Footer } from '../design/components/Footer';
import { SessionTimeoutModal } from '../design/components/SessionTimeoutModal';
import { Skeleton } from '../design/components/Skeleton';
import { Spinner } from '../design/components/Spinner';
import { useAuth } from '../context/AuthContext';
import { contentEn } from '../content/content.en';

const NAV_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  overview: Home,
  profile: User,
  security: Shield,
  devices: Laptop,
  products: LayoutGrid,
  privacy: Database,
  preferences: SlidersHorizontal,
};

const MOBILE_PRIMARY_IDS = new Set(['overview', 'profile', 'security', 'products']);
const MOBILE_MORE_PATHS = new Set(['/account/devices', '/account/privacy', '/account/preferences']);

export function AccountLayout({ children }: { children: React.ReactNode }) {
  const { signedIn, loading, signingOut, revalidatingSession, sessionInvalidated } = useAuth();
  const location = useLocation();
  const [moreOpen, setMoreOpen] = useState(false);
  const moreTriggerRef = useRef<HTMLButtonElement | null>(null);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setMoreOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!moreOpen) return;

    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        moreMenuRef.current &&
        !moreMenuRef.current.contains(target) &&
        moreTriggerRef.current &&
        !moreTriggerRef.current.contains(target)
      ) {
        setMoreOpen(false);
      }
    };

    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMoreOpen(false);
        moreTriggerRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [moreOpen]);

  if (signingOut) {
    return (
      <div
        style={{ backgroundColor: 'var(--color-background)', color: 'var(--color-text-secondary)' }}
        className="min-h-screen flex flex-col items-center justify-center gap-3 text-[15px]"
        role="status"
        aria-live="polite"
      >
        <Spinner size="md" />
        <span>Signing out safely...</span>
      </div>
    );
  }

  if (loading || revalidatingSession) {
    return (
      <div
        style={{ backgroundColor: 'var(--color-background)', color: 'var(--color-text)' }}
        className="min-h-screen flex flex-col relative"
        aria-busy="true"
        aria-label="Loading Opastar Account"
      >
        <Header variant="account" />
        <div className="mx-auto flex w-full max-w-[1080px] flex-1 gap-8 px-4 py-8 sm:px-6 sm:py-10">
          <aside className="hidden md:flex w-[240px] shrink-0 flex-col gap-2">
            {Array.from({ length: 6 }).map((_, idx) => (
              <Skeleton key={idx} className="h-10 w-full" />
            ))}
          </aside>
          <main className="min-w-0 flex-1 flex flex-col gap-5">
            <div className="flex items-center gap-4">
              <Skeleton className="h-16 w-16 shrink-0" rounded="pill" />
              <div className="flex flex-col gap-2 flex-1">
                <Skeleton className="h-7 w-48 max-w-full" />
                <Skeleton className="h-4 w-72 max-w-full" />
              </div>
            </div>
            <Skeleton className="h-44 w-full" rounded="lg" />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Skeleton className="h-24 w-full" rounded="lg" />
              <Skeleton className="h-24 w-full" rounded="lg" />
            </div>
          </main>
        </div>
      </div>
    );
  }

  if (!signedIn) {
    if (sessionInvalidated) {
      return <Navigate to="/session-expired" replace />;
    }
    return <Navigate to="/signin" state={{ from: location.pathname }} replace />;
  }

  const mobilePrimaryItems = contentEn.account.nav.filter((item) =>
    MOBILE_PRIMARY_IDS.has(item.id)
  );
  const mobileMoreItems = contentEn.account.nav.filter(
    (item) => !MOBILE_PRIMARY_IDS.has(item.id)
  );
  const isMoreRouteActive = MOBILE_MORE_PATHS.has(location.pathname);

  return (
    <div
      style={{ backgroundColor: 'var(--color-background)', color: 'var(--color-text)' }}
      className="min-h-screen flex flex-col relative pb-[calc(68px+env(safe-area-inset-bottom))] md:pb-0"
    >
      <a
        href="#main-content"
        style={{
          backgroundColor: 'var(--color-primary-bg)',
          color: 'var(--color-primary-text)',
        }}
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-full focus:px-4 focus:py-2 focus:text-[14px] focus:font-semibold"
      >
        Skip to main content
      </a>

      <div
        aria-hidden="true"
        style={{ background: 'var(--color-hero-glow)' }}
        className="pointer-events-none absolute inset-x-0 top-0 h-[420px]"
      />

      <Header variant="account" />

      <div className="relative z-10 mx-auto flex w-full max-w-[1080px] flex-1 gap-8 px-4 py-8 sm:px-6 sm:py-10">
        {/* Desktop left sidebar */}
        <aside className="hidden md:block w-[240px] shrink-0">
          <nav aria-label="Account navigation" className="sticky top-[80px] flex flex-col gap-1">
            {contentEn.account.nav.map((item) => {
              const Icon = NAV_ICONS[item.id] ?? Home;
              return (
                <NavLink
                  key={item.id}
                  to={item.path}
                  end={item.path === '/account'}
                  style={({ isActive }) =>
                    isActive
                      ? {
                          backgroundColor: 'var(--color-accent-tint)',
                          color: 'var(--color-link)',
                        }
                      : {
                          color: 'var(--color-text-secondary)',
                        }
                  }
                  className="opastar-transition flex min-h-[44px] items-center gap-3 rounded-[12px] px-3.5 py-2.5 text-[15px] font-semibold hover:bg-[var(--color-border-subtle)] hover:text-[var(--color-text)] whitespace-nowrap"
                >
                  <Icon className="h-4.5 w-4.5 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </NavLink>
              );
            })}
          </nav>
        </aside>

        {/* Main content area */}
        <main id="main-content" tabIndex={-1} className="min-w-0 flex-1 focus:outline-none">
          {children}
        </main>
      </div>

      {/* Mobile "More" upward drawer menu */}
      {moreOpen && (
        <div
          ref={moreMenuRef}
          role="menu"
          aria-label="More account sections"
          style={{
            backgroundColor: 'var(--color-popover-bg)',
            borderColor: 'var(--color-card-border)',
            color: 'var(--color-text)',
            boxShadow: 'var(--shadow-inset), var(--shadow-popover)',
            backdropFilter: 'var(--backdrop-card)',
            WebkitBackdropFilter: 'var(--backdrop-card)',
          }}
          className="fixed right-3 bottom-[calc(70px+env(safe-area-inset-bottom))] z-40 w-[220px] rounded-[18px] border p-2 md:hidden"
        >
          {mobileMoreItems.map((item) => {
            const Icon = NAV_ICONS[item.id] ?? Home;
            return (
              <NavLink
                key={item.id}
                to={item.path}
                role="menuitem"
                onClick={() => setMoreOpen(false)}
                style={({ isActive }) =>
                  isActive
                    ? {
                        backgroundColor: 'var(--color-accent-tint)',
                        color: 'var(--color-link)',
                      }
                    : {
                        color: 'var(--color-text)',
                      }
                }
                className="opastar-transition flex min-h-[44px] items-center gap-2.5 rounded-[12px] px-3 py-2 text-[14px] font-medium hover:bg-[var(--color-border-subtle)]"
              >
                <Icon className="h-4 w-4 shrink-0 opacity-80" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </div>
      )}

      {/* Mobile 5-slot bottom tab bar (zero horizontal clipping on small screens) */}
      <nav
        aria-label="Mobile account navigation"
        style={{
          backgroundColor: 'var(--color-header-bg)',
          borderColor: 'var(--color-border-subtle)',
          backdropFilter: 'var(--backdrop-card)',
          WebkitBackdropFilter: 'var(--backdrop-card)',
        }}
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 items-center gap-1 border-t px-2 pt-1 pb-[calc(4px+env(safe-area-inset-bottom))] md:hidden"
      >
        {mobilePrimaryItems.map((item) => {
          const Icon = NAV_ICONS[item.id] ?? Home;
          const shortLabel =
            item.id === 'profile'
              ? 'Info'
              : item.id === 'products'
              ? 'Apps'
              : item.label;

          return (
            <NavLink
              key={item.id}
              to={item.path}
              end={item.path === '/account'}
              style={({ isActive }) => ({
                color: isActive ? 'var(--color-link)' : 'var(--color-text-secondary)',
                backgroundColor: isActive ? 'var(--color-accent-tint)' : 'transparent',
              })}
              className="opastar-transition flex min-h-[46px] min-w-0 flex-col items-center justify-center gap-0.5 rounded-[10px] px-1 py-1 text-[11px] font-semibold"
            >
              <Icon className="h-4.5 w-4.5 shrink-0" />
              <span className="truncate max-w-full">{shortLabel}</span>
            </NavLink>
          );
        })}

        <button
          ref={moreTriggerRef}
          type="button"
          onClick={() => setMoreOpen((prev) => !prev)}
          aria-expanded={moreOpen}
          aria-haspopup="menu"
          aria-label="More account sections"
          style={{
            color:
              moreOpen || isMoreRouteActive
                ? 'var(--color-link)'
                : 'var(--color-text-secondary)',
            backgroundColor:
              moreOpen || isMoreRouteActive ? 'var(--color-accent-tint)' : 'transparent',
          }}
          className="opastar-transition flex min-h-[46px] min-w-0 flex-col items-center justify-center gap-0.5 rounded-[10px] px-1 py-1 text-[11px] font-semibold cursor-pointer"
        >
          <MoreHorizontal className="h-4.5 w-4.5 shrink-0" />
          <span className="truncate max-w-full">More</span>
        </button>
      </nav>

      <Footer />
      <SessionTimeoutModal />
    </div>
  );
}

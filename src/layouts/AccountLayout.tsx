import React from 'react';
import { NavLink, Navigate, useLocation } from 'react-router-dom';
import {
  Database,
  Home,
  Laptop,
  LayoutGrid,
  Shield,
  SlidersHorizontal,
  User,
} from 'lucide-react';
import { Header } from '../design/components/Header';
import { Footer } from '../design/components/Footer';
import { SessionTimeoutModal } from '../design/components/SessionTimeoutModal';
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

export function AccountLayout({ children }: { children: React.ReactNode }) {
  const { signedIn, loading, signingOut, revalidatingSession, sessionInvalidated } = useAuth();
  const location = useLocation();

  if (loading || signingOut || revalidatingSession) {
    return (
      <div
        style={{ backgroundColor: 'var(--color-background)', color: 'var(--color-text-secondary)' }}
        className="min-h-screen flex items-center justify-center text-[15px]"
      >
        {signingOut ? 'Signing out...' : 'Loading account...'}
      </div>
    );
  }

  if (!signedIn) {
    if (sessionInvalidated) {
      return <Navigate to="/session-expired" replace />;
    }
    return <Navigate to="/signin" state={{ from: location.pathname }} replace />;
  }

  return (
    <div
      style={{ backgroundColor: 'var(--color-background)', color: 'var(--color-text)' }}
      className="min-h-screen flex flex-col relative pb-[64px] md:pb-0"
    >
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
                  className="opastar-transition flex items-center gap-3 rounded-[12px] px-3.5 py-2.5 text-[15px] font-semibold hover:bg-[var(--color-border-subtle)] hover:text-[var(--color-text)] whitespace-nowrap"
                >
                  <Icon className="h-4.5 w-4.5 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </NavLink>
              );
            })}
          </nav>
        </aside>

        {/* Main content area */}
        <main className="min-w-0 flex-1">{children}</main>
      </div>

      {/* Mobile bottom tab bar */}
      <nav
        aria-label="Mobile account navigation"
        style={{
          backgroundColor: 'var(--color-header-bg)',
          borderColor: 'var(--color-border-subtle)',
          backdropFilter: 'var(--backdrop-card)',
          WebkitBackdropFilter: 'var(--backdrop-card)',
        }}
        className="fixed inset-x-0 bottom-0 z-30 flex h-[60px] items-center justify-around gap-1 overflow-x-auto border-t px-2 md:hidden"
      >
        {contentEn.account.nav.map((item) => {
          const Icon = NAV_ICONS[item.id] ?? Home;
          const shortLabel =
            item.id === 'profile'
              ? 'Info'
              : item.id === 'products'
              ? 'Apps'
              : item.id === 'privacy'
              ? 'Privacy'
              : item.id === 'preferences'
              ? 'Prefs'
              : item.label;

          return (
            <NavLink
              key={item.id}
              to={item.path}
              end={item.path === '/account'}
              style={({ isActive }) => ({
                color: isActive ? 'var(--color-link)' : 'var(--color-text-secondary)',
              })}
              className="flex min-w-[48px] flex-col items-center justify-center gap-0.5 rounded-[10px] px-1.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0"
            >
              <Icon className="h-4.5 w-4.5" />
              <span>{shortLabel}</span>
            </NavLink>
          );
        })}
      </nav>

      <Footer />
      <SessionTimeoutModal />
    </div>
  );
}

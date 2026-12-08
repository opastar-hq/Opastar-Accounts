import React from 'react';
import { NavLink, Navigate, useLocation, Link } from 'react-router-dom';
import {
  ArrowLeft,
  FileText,
  KeyRound,
  LayoutDashboard,
  Layers,
  PlusCircle,
} from 'lucide-react';
import { Header } from '../design/components/Header';
import { Footer } from '../design/components/Footer';
import { Badge } from '../design/components/Badge';
import { SessionTimeoutModal } from '../design/components/SessionTimeoutModal';
import { useAuth } from '../context/AuthContext';

interface DeveloperLayoutProps {
  children: React.ReactNode;
  title?: string;
  subtitle?: string;
  actions?: React.ReactNode;
  showHeaderBadge?: boolean;
}

const NAV_ITEMS = [
  { id: 'overview', label: 'Overview', shortLabel: 'Overview', path: '/developer', Icon: LayoutDashboard, end: true },
  { id: 'apps', label: 'Applications', shortLabel: 'Apps', path: '/developer/apps', Icon: Layers, end: false },
  { id: 'new', label: 'Register app', shortLabel: 'Register', path: '/developer/apps/new', Icon: PlusCircle, end: true },
  { id: 'audit', label: 'Audit logs', shortLabel: 'Audit', path: '/developer/audit', Icon: FileText, end: false },
] as const;

export function DeveloperLayout({
  children,
  title,
  subtitle,
  actions,
  showHeaderBadge = false,
}: DeveloperLayoutProps) {
  const { signedIn, loading, signingOut, revalidatingSession, sessionInvalidated } = useAuth();
  const location = useLocation();

  if (loading || signingOut || revalidatingSession) {
    return (
      <div
        style={{ backgroundColor: 'var(--color-background)', color: 'var(--color-text-secondary)' }}
        className="min-h-screen flex items-center justify-center text-[15px]"
      >
        {signingOut ? 'Signing out...' : 'Loading developer console...'}
      </div>
    );
  }

  if (!signedIn) {
    if (sessionInvalidated) {
      return <Navigate to="/session-expired" replace />;
    }
    return <Navigate to="/signin" state={{ from: location.pathname }} replace />;
  }

  const isNavItemActive = (path: string, end: boolean) => {
    if (end) return location.pathname === path;
    if (path === '/developer/apps' && location.pathname === '/developer/apps/new') {
      return false;
    }
    return location.pathname === path || location.pathname.startsWith(`${path}/`);
  };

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
        {/* Desktop left sidebar — matches AccountLayout */}
        <aside className="hidden md:block w-[240px] shrink-0">
          <div className="sticky top-[80px] flex flex-col gap-4">
            <div className="flex items-center justify-between px-3.5">
              <span
                style={{ color: 'var(--color-text-secondary)' }}
                className="inline-flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-wider"
              >
                <KeyRound className="h-3.5 w-3.5" />
                Developer
              </span>
              <Badge variant="accent">Owner</Badge>
            </div>

            <nav aria-label="Developer navigation" className="flex flex-col gap-1">
              {NAV_ITEMS.map(({ id, label, path, Icon, end }) => {
                const active = isNavItemActive(path, end);
                return (
                  <NavLink
                    key={id}
                    to={path}
                    end={end}
                    style={() =>
                      active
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
                    <span className="truncate">{label}</span>
                  </NavLink>
                );
              })}
            </nav>

            <div
              style={{ borderColor: 'var(--color-border-subtle)' }}
              className="border-t pt-3"
            >
              <Link
                to="/account"
                style={{ color: 'var(--color-text-secondary)' }}
                className="opastar-transition flex items-center gap-3 rounded-[12px] px-3.5 py-2.5 text-[14px] font-semibold hover:bg-[var(--color-border-subtle)] hover:text-[var(--color-text)] whitespace-nowrap"
              >
                <ArrowLeft className="h-4 w-4 shrink-0" />
                <span>Back to Account</span>
              </Link>
            </div>
          </div>
        </aside>

        {/* Main content area */}
        <main className="min-w-0 flex-1">
          <div className="flex flex-col gap-6">
            {(title || subtitle || actions) && (
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2.5">
                    {title && (
                      <h1 className="type-h2 text-[28px] sm:text-[32px] break-words">
                        {title}
                      </h1>
                    )}
                    {showHeaderBadge && <Badge variant="accent">Owner</Badge>}
                  </div>
                  {subtitle && (
                    <p
                      style={{ color: 'var(--color-text-secondary)' }}
                      className="text-[15px] mt-1 break-words"
                    >
                      {subtitle}
                    </p>
                  )}
                </div>
                {actions && (
                  <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                    {actions}
                  </div>
                )}
              </div>
            )}

            {children}
          </div>
        </main>
      </div>

      {/* Mobile bottom tab bar — matches AccountLayout */}
      <nav
        aria-label="Mobile developer navigation"
        style={{
          backgroundColor: 'var(--color-header-bg)',
          borderColor: 'var(--color-border-subtle)',
          backdropFilter: 'var(--backdrop-card)',
          WebkitBackdropFilter: 'var(--backdrop-card)',
        }}
        className="fixed inset-x-0 bottom-0 z-30 flex h-[60px] items-center justify-around gap-1 overflow-x-auto border-t px-2 md:hidden"
      >
        {NAV_ITEMS.map(({ id, shortLabel, path, Icon, end }) => {
          const active = isNavItemActive(path, end);
          return (
            <NavLink
              key={id}
              to={path}
              end={end}
              style={() => ({
                color: active ? 'var(--color-link)' : 'var(--color-text-secondary)',
              })}
              className="flex min-w-[52px] flex-col items-center justify-center gap-0.5 rounded-[10px] px-1.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0"
            >
              <Icon className="h-4.5 w-4.5" />
              <span>{shortLabel}</span>
            </NavLink>
          );
        })}

        <Link
          to="/account"
          style={{ color: 'var(--color-text-secondary)' }}
          className="flex min-w-[52px] flex-col items-center justify-center gap-0.5 rounded-[10px] px-1.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="h-4.5 w-4.5" />
          <span>Account</span>
        </Link>
      </nav>

      <Footer />
      <SessionTimeoutModal />
    </div>
  );
}

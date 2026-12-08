import React from 'react';
import { NavLink, Navigate, useLocation, Link } from 'react-router-dom';
import {
  ArrowLeft,
  LayoutDashboard,
  Layers,
  FileText,
  KeyRound,
} from 'lucide-react';
import { Header } from '../design/components/Header';
import { Footer } from '../design/components/Footer';
import { Badge } from '../design/components/Badge';
import { useAuth } from '../context/AuthContext';

interface DeveloperLayoutProps {
  children: React.ReactNode;
  title?: string;
  subtitle?: string;
  actions?: React.ReactNode;
}

export function DeveloperLayout({
  children,
  title,
  subtitle,
  actions,
}: DeveloperLayoutProps) {
  const { signedIn, loading, signingOut, revalidatingSession } = useAuth();
  const location = useLocation();

  if (loading || signingOut || revalidatingSession) {
    return (
      <div
        style={{
          backgroundColor: 'var(--color-background)',
          color: 'var(--color-text-secondary)',
        }}
        className="min-h-screen flex items-center justify-center text-[15px]"
      >
        Authenticating Owner console...
      </div>
    );
  }

  if (!signedIn) {
    return <Navigate to="/signin" state={{ from: location.pathname }} replace />;
  }

  const navItems = [
    { label: 'Overview', path: '/developer', icon: LayoutDashboard, exact: true },
    { label: 'Applications', path: '/developer/apps', icon: Layers, exact: false },
    { label: 'Audit Logs', path: '/developer/audit', icon: FileText, exact: false },
  ];

  return (
    <div
      style={{
        backgroundColor: 'var(--color-background)',
        color: 'var(--color-text)',
      }}
      className="min-h-screen flex flex-col relative"
    >
      <div
        aria-hidden="true"
        style={{ background: 'var(--color-hero-glow)' }}
        className="pointer-events-none absolute inset-x-0 top-0 h-[420px]"
      />

      <Header variant="account" />

      {/* Developer Console Sub-Banner */}
      <div
        style={{
          backgroundColor: 'var(--color-header-bg)',
          borderColor: 'var(--color-border-subtle)',
          backdropFilter: 'var(--backdrop-card)',
          WebkitBackdropFilter: 'var(--backdrop-card)',
        }}
        className="relative z-10 border-b"
      >
        <div className="mx-auto flex max-w-[1080px] flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <Link
              to="/account"
              style={{ color: 'var(--color-text-secondary)' }}
              className="opastar-transition inline-flex items-center gap-1.5 text-[13px] font-semibold hover:text-[var(--color-text)]"
              title="Return to Account Settings"
            >
              <ArrowLeft className="h-4 w-4 shrink-0" />
              <span>Account</span>
            </Link>
            <span
              aria-hidden="true"
              style={{ backgroundColor: 'var(--color-border)' }}
              className="h-4 w-[1px]"
            />
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <span
                style={{
                  backgroundColor: 'var(--color-accent-tint)',
                  color: 'var(--color-link)',
                }}
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px]"
              >
                <KeyRound className="h-4 w-4" />
              </span>
              <span className="text-[16px] font-semibold tracking-tight">
                Developer Console
              </span>
              <Badge variant="accent">Owner</Badge>
            </div>
          </div>

          <nav aria-label="Developer console navigation" className="flex items-center gap-1.5 overflow-x-auto pb-0.5 sm:pb-0">
            {navItems.map((item) => {
              const isActive = item.exact
                ? location.pathname === item.path
                : location.pathname.startsWith(item.path);

              const Icon = item.icon;
              return (
                <NavLink
                  key={item.path}
                  to={item.path}
                  style={
                    isActive
                      ? {
                          backgroundColor: 'var(--color-accent-tint)',
                          color: 'var(--color-link)',
                        }
                      : {
                          color: 'var(--color-text-secondary)',
                        }
                  }
                  className="opastar-transition flex items-center gap-2 rounded-[10px] px-3 py-1.5 text-[14px] font-semibold whitespace-nowrap shrink-0 hover:bg-[var(--color-border-subtle)] hover:text-[var(--color-text)]"
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </nav>
        </div>
      </div>

      {/* Main Content Area */}
      <main className="relative z-10 mx-auto w-full max-w-[1080px] flex-1 px-4 py-8 sm:px-6 sm:py-10">
        {(title || subtitle || actions) && (
          <div
            style={{ borderColor: 'var(--color-border-subtle)' }}
            className="mb-6 flex flex-col gap-4 border-b pb-6 sm:flex-row sm:items-end sm:justify-between"
          >
            <div className="min-w-0">
              {title && (
                <h1 className="type-h2 text-[26px] sm:text-[32px] break-words">
                  {title}
                </h1>
              )}
              {subtitle && (
                <p
                  style={{ color: 'var(--color-text-secondary)' }}
                  className="mt-1 text-[15px] leading-[1.5] break-words"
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
      </main>

      <Footer />
    </div>
  );
}

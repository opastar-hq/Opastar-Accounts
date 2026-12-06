import React from 'react';
import { NavLink, Navigate, useLocation, Link } from 'react-router-dom';
import {
  ShieldAlert,
  ArrowLeft,
  LayoutDashboard,
  Layers,
  FileText,
  KeyRound,
  ExternalLink,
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
  const { signedIn, loading, signingOut, revalidatingSession, user } = useAuth();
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
        className="pointer-events-none absolute inset-x-0 top-0 h-[480px]"
      />

      {/* Top Header */}
      <Header variant="account" />

      {/* Developer Console Sub-Banner */}
      <div className="relative z-10 border-b border-[var(--color-border-subtle)] bg-[var(--color-surface)]/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1140px] flex-col gap-4 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              to="/account"
              className="flex items-center gap-1.5 text-[13px] font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-text)] transition-colors mr-2"
              title="Return to Account Settings"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Accounts</span>
            </Link>
            <div className="h-4 w-[1px] bg-[var(--color-border-subtle)]" />
            <div className="flex items-center gap-2">
              <KeyRound className="h-4.5 w-4.5 text-[var(--color-link)]" />
              <h1 className="text-[17px] font-bold text-[var(--color-text)] tracking-tight">
                Developer Console
              </h1>
              <Badge variant="accent" className="font-mono text-[11px] py-0 px-2">
                Owner Only
              </Badge>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <nav className="flex items-center gap-1.5 overflow-x-auto">
              {navItems.map((item) => {
                const isActive = item.exact
                  ? location.pathname === item.path
                  : location.pathname.startsWith(item.path);

                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.path}
                    to={item.path}
                    className={`flex items-center gap-2 px-3 py-1.5 rounded-[10px] text-[13px] font-medium transition-all ${
                      isActive
                        ? 'bg-[var(--color-accent-tint)] text-[var(--color-link)] font-semibold shadow-xs'
                        : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text)] hover:bg-[var(--color-border-subtle)]/50'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}
            </nav>
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      <main className="relative z-10 mx-auto w-full max-w-[1140px] flex-1 px-4 py-8 sm:px-6">
        {(title || subtitle || actions) && (
          <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-[var(--color-border-subtle)] pb-6">
            <div>
              {title && (
                <h2 className="text-[24px] font-bold tracking-tight text-[var(--color-text)]">
                  {title}
                </h2>
              )}
              {subtitle && (
                <p className="mt-1 text-[14px] text-[var(--color-text-secondary)]">
                  {subtitle}
                </p>
              )}
            </div>
            {actions && <div className="flex items-center gap-3 shrink-0">{actions}</div>}
          </div>
        )}

        {children}
      </main>

      <Footer />
    </div>
  );
}

import React from 'react';
import { Link } from 'react-router-dom';
import { Logo } from '../design/components/Logo';
import { ThemeToggle } from '../design/components/ThemeToggle';

interface PublicAuthLayoutProps {
  title?: string;
  subtitle?: React.ReactNode;
  leftExtra?: React.ReactNode;
  badgeIcon?: React.ReactNode;
  children: React.ReactNode;
}

export function PublicAuthLayout({
  title,
  subtitle,
  leftExtra,
  badgeIcon,
  children,
}: PublicAuthLayoutProps) {
  return (
    <div
      style={{ backgroundColor: 'var(--color-background)', color: 'var(--color-text)' }}
      className="min-h-screen flex flex-col relative overflow-x-clip"
    >
      <div
        aria-hidden="true"
        style={{ background: 'var(--color-hero-glow)' }}
        className="pointer-events-none absolute inset-x-0 top-0 h-[480px]"
      />

      {/* Top Header Row with Logo Left and ThemeToggle Right */}
      <header className="relative z-20 flex items-center justify-between px-6 py-4 sm:px-8 sm:py-5 max-w-[1200px] w-full mx-auto">
        <Link
          to="/signin"
          aria-label="Opastar Home"
          className="inline-flex items-center rounded-[10px] focus-visible:outline-2"
        >
          <Logo size={48} />
        </Link>
        <ThemeToggle />
      </header>

      <main className="relative z-10 flex-1 flex items-start md:items-center justify-center px-5 pt-2 pb-12 sm:px-8 md:py-8">
        <div className="w-full max-w-[440px] md:max-w-[900px]">
          {title ? (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-7 md:gap-12 items-start">
              {/* Left Identity & Context Column */}
              <div className="md:col-span-5 flex flex-col gap-4">
                {badgeIcon && <div className="shrink-0">{badgeIcon}</div>}

                <div className="flex flex-col gap-1.5">
                  <h1 className="type-h1 text-[30px] sm:text-[34px] leading-[1.15] font-normal sm:font-semibold">
                    {title}
                  </h1>
                  {subtitle && (
                    <p
                      style={{ color: 'var(--color-text-secondary)' }}
                      className="text-[15px] sm:text-[16px] leading-[1.5]"
                    >
                      {subtitle}
                    </p>
                  )}
                </div>

                {leftExtra && <div className="pt-1">{leftExtra}</div>}
              </div>

              {/* Right Interactive Form / Action Column */}
              <div className="md:col-span-7 flex flex-col justify-center md:pt-4">
                {children}
              </div>
            </div>
          ) : (
            children
          )}
        </div>
      </main>
    </div>
  );
}

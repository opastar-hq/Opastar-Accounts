import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Logo } from './Logo';
import { ThemeToggle } from './ThemeToggle';
import { Modal } from './Modal';
import { Button } from './Button';
import { Badge } from './Badge';
import { Skeleton } from './Skeleton';
import { contentEn } from '../../content/content.en';
import { useBackend } from '../../lib/useBackend';

type LegalKey = keyof typeof contentEn.footer.legalSummaries;

interface HealthResponse {
  status: string;
  databaseLatencyMs?: number;
  capabilities?: {
    databaseConfigured?: boolean;
    databaseConnected?: boolean;
    emailDeliveryConfigured?: boolean;
  };
}

interface FooterProps {
  showThemeToggle?: boolean;
}

export function Footer({ showThemeToggle = true }: FooterProps = {}) {
  const backend = useBackend();
  const [activeLegal, setActiveLegal] = useState<LegalKey | null>(null);
  const [healthLoading, setHealthLoading] = useState(false);
  const [healthData, setHealthData] = useState<HealthResponse | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);

  const summary = activeLegal ? contentEn.footer.legalSummaries[activeLegal] : null;

  useEffect(() => {
    if (activeLegal !== 'status') return;
    let active = true;
    setHealthLoading(true);
    setHealthError(null);
    backend.apiClient
      .request<HealthResponse>({
        method: 'GET',
        path: '/api/v1/health',
        requiresAuth: false,
      })
      .then((res) => {
        if (active) setHealthData(res.data);
      })
      .catch(() => {
        if (active) setHealthError('Unable to reach service status endpoint.');
      })
      .finally(() => {
        if (active) setHealthLoading(false);
      });
    return () => {
      active = false;
    };
  }, [activeLegal, backend]);

  return (
    <footer
      style={{ borderColor: 'var(--color-border-subtle)' }}
      className="w-full border-t py-8 px-4 sm:px-6"
    >
      <div className="mx-auto flex w-full max-w-[1080px] flex-col gap-6">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-1.5">
            <Logo size={24} showWordmark wordmarkSize={20} />
            <p
              style={{ color: 'var(--color-text-secondary)' }}
              className="text-[13px] leading-[1.4]"
            >
              {contentEn.brand.tagline}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            {contentEn.footer.links.map((item) => {
              if (item.type === 'external') {
                return (
                  <a
                    key={item.key}
                    href={item.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ color: 'var(--color-text-secondary)' }}
                    className="opastar-transition text-[14px] hover:text-[var(--color-text)] hover:underline whitespace-nowrap shrink-0"
                  >
                    {item.label}
                  </a>
                );
              }

              if (item.type === 'route') {
                return (
                  <Link
                    key={item.key}
                    to={item.href}
                    style={{ color: 'var(--color-text-secondary)' }}
                    className="opastar-transition text-[14px] hover:text-[var(--color-text)] hover:underline whitespace-nowrap shrink-0"
                  >
                    {item.label}
                  </Link>
                );
              }

              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setActiveLegal(item.key as LegalKey)}
                  style={{ color: 'var(--color-text-secondary)' }}
                  className="opastar-transition text-[14px] hover:text-[var(--color-text)] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>

        <div
          style={{ borderColor: 'var(--color-border-subtle)' }}
          className="flex flex-col-reverse items-center justify-between gap-4 border-t pt-5 sm:flex-row"
        >
          <p
            style={{ color: 'var(--color-text-secondary)' }}
            className="text-[12px] text-center sm:text-left"
          >
            {contentEn.brand.copyright}
          </p>
          {showThemeToggle && <ThemeToggle showLabels />}
        </div>
      </div>

      <Modal
        open={Boolean(summary)}
        onClose={() => setActiveLegal(null)}
        title={summary?.title ?? ''}
        footer={
          <Button variant="primary" size="sm" onClick={() => setActiveLegal(null)}>
            Close
          </Button>
        }
      >
        {activeLegal === 'status' ? (
          healthLoading ? (
            <div className="flex flex-col gap-3">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : healthError ? (
            <p style={{ color: 'var(--color-error)' }} className="text-[14px] leading-[1.5]">
              {healthError}
            </p>
          ) : (
            <div
              style={{ borderColor: 'var(--color-border-subtle)' }}
              className="divide-y text-[14px]"
            >
              <div className="flex items-center justify-between py-2.5">
                <span style={{ color: 'var(--color-text-secondary)' }}>Identity & OAuth API</span>
                <Badge variant={healthData?.status === 'ok' ? 'success' : 'warning'}>
                  {healthData?.status === 'ok' ? 'Operational' : 'Degraded'}
                </Badge>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <span style={{ color: 'var(--color-text-secondary)' }}>PostgreSQL Database</span>
                <Badge variant={healthData?.capabilities?.databaseConnected ? 'success' : 'error'}>
                  {healthData?.capabilities?.databaseConnected
                    ? typeof healthData.databaseLatencyMs === 'number'
                      ? `Connected · ${healthData.databaseLatencyMs} ms`
                      : 'Connected'
                    : 'Unavailable'}
                </Badge>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <span style={{ color: 'var(--color-text-secondary)' }}>Email Verification</span>
                <Badge variant={healthData?.capabilities?.emailDeliveryConfigured ? 'success' : 'warning'}>
                  {healthData?.capabilities?.emailDeliveryConfigured ? 'Configured' : 'Unavailable'}
                </Badge>
              </div>
            </div>
          )
        ) : (
          <p style={{ color: 'var(--color-text-secondary)' }} className="text-[15px] leading-[1.6]">
            {summary?.body}
          </p>
        )}
      </Modal>
    </footer>
  );
}

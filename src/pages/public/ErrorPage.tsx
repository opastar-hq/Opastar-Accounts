import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AlertTriangle, Clock, Lock, SearchX } from 'lucide-react';
import { PublicAuthLayout } from '../../layouts/PublicAuthLayout';
import { Button } from '../../design/components/Button';
import { contentEn } from '../../content/content.en';

export type ErrorPageKind = 'locked' | 'session-expired' | 'unexpected' | 'not-found';

interface ErrorPageProps {
  kind: ErrorPageKind;
}

function formatCountdown(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function ErrorPage({ kind }: ErrorPageProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const state = location.state as { seconds?: number } | null;

  const [secondsRemaining, setSecondsRemaining] = useState<number>(
    kind === 'locked' ? state?.seconds ?? 120 : 0
  );

  useEffect(() => {
    if (kind !== 'locked') return;
    setSecondsRemaining(state?.seconds ?? 120);
  }, [kind, state?.seconds]);

  useEffect(() => {
    if (kind !== 'locked' || secondsRemaining <= 0) return;
    const timer = window.setInterval(() => {
      setSecondsRemaining((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [kind, secondsRemaining]);

  if (kind === 'locked') {
    const copy = contentEn.auth.errors.locked;
    return (
      <PublicAuthLayout
        title={copy.title}
        subtitle={secondsRemaining > 0 ? copy.body : copy.retryReady}
        badgeIcon={
          <span
            style={{
              backgroundColor: 'var(--color-error-tint)',
              color: 'var(--color-error)',
            }}
            className="inline-flex h-9 w-9 items-center justify-center rounded-full"
          >
            <Lock className="h-4.5 w-4.5" />
          </span>
        }
      >
        <div className="flex flex-col gap-5">
          {secondsRemaining > 0 && (
            <div
              style={{
                backgroundColor: 'var(--color-surface-2)',
                borderColor: 'var(--color-card-border)',
              }}
              className="w-full rounded-[14px] border px-4 py-3.5 flex items-center justify-between"
            >
              <span
                style={{ color: 'var(--color-text-secondary)' }}
                className="text-[14px] font-medium"
              >
                {copy.remainingLabel}
              </span>
              <span className="tabular-nums text-[20px] font-semibold">
                {formatCountdown(secondsRemaining)}
              </span>
            </div>
          )}

          <div className="flex justify-end">
            <Button
              variant="primary"
              size="lg"
              disabled={secondsRemaining > 0}
              onClick={() => navigate('/signin', { replace: true })}
            >
              {copy.returnSignIn}
            </Button>
          </div>
        </div>
      </PublicAuthLayout>
    );
  }

  if (kind === 'session-expired') {
    const copy = contentEn.auth.errors.sessionExpired;
    return (
      <PublicAuthLayout
        title={copy.title}
        subtitle={copy.body}
        badgeIcon={
          <span
            style={{
              backgroundColor: 'var(--color-warning-tint)',
              color: 'var(--color-warning)',
            }}
            className="inline-flex h-9 w-9 items-center justify-center rounded-full"
          >
            <Clock className="h-4.5 w-4.5" />
          </span>
        }
      >
        <div className="flex flex-col items-start gap-4">
          <p style={{ color: 'var(--color-text-secondary)' }} className="text-[14px] leading-[1.5]">
            Your unsaved changes were protected and your session was closed safely.
          </p>
          <Button variant="primary" size="lg" onClick={() => navigate('/signin', { replace: true })}>
            {copy.signInCta}
          </Button>
        </div>
      </PublicAuthLayout>
    );
  }

  if (kind === 'unexpected') {
    const copy = contentEn.auth.errors.unexpected;
    return (
      <PublicAuthLayout
        title={copy.title}
        subtitle={copy.body}
        badgeIcon={
          <span
            style={{
              backgroundColor: 'var(--color-error-tint)',
              color: 'var(--color-error)',
            }}
            className="inline-flex h-9 w-9 items-center justify-center rounded-full"
          >
            <AlertTriangle className="h-4.5 w-4.5" />
          </span>
        }
      >
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="secondary" size="lg" onClick={() => navigate('/signin', { replace: true })}>
            {copy.homeButton}
          </Button>
          <Button variant="primary" size="lg" onClick={() => window.location.reload()}>
            {copy.retryButton}
          </Button>
        </div>
      </PublicAuthLayout>
    );
  }

  const copy = contentEn.auth.errors.notFound;
  return (
    <PublicAuthLayout
      title={copy.title}
      subtitle={copy.body}
      badgeIcon={
        <span
          style={{
            backgroundColor: 'var(--color-accent-tint)',
            color: 'var(--color-link)',
          }}
          className="inline-flex h-9 w-9 items-center justify-center rounded-full"
        >
          <SearchX className="h-4.5 w-4.5" />
        </span>
      }
    >
      <div className="flex flex-col items-start gap-4">
        <p style={{ color: 'var(--color-text-secondary)' }} className="text-[14px] leading-[1.5]">
          Check the web address or return to Opastar Account sign-in.
        </p>
        <Button variant="primary" size="lg" onClick={() => navigate('/signin', { replace: true })}>
          {copy.homeButton}
        </Button>
      </div>
    </PublicAuthLayout>
  );
}

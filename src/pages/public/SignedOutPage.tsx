import React, { useEffect, useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { CheckCircle2 } from 'lucide-react';
import { PublicAuthLayout } from '../../layouts/PublicAuthLayout';
import { Button } from '../../design/components/Button';
import { Spinner } from '../../design/components/Spinner';
import { contentEn } from '../../content/content.en';

function resolveValidPostLogoutRedirect(search: string): string | null {
  const params = new URLSearchParams(search);
  const rawUri = params.get('post_logout_redirect_uri')?.trim();
  if (!rawUri) return null;

  try {
    const parsed = new URL(rawUri);
    const isDevLocal =
      import.meta.env.DEV &&
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
    const isOpastarOrigin =
      parsed.protocol === 'https:' &&
      (parsed.hostname === 'opastar.com' ||
        parsed.hostname === 'www.opastar.com' ||
        parsed.hostname.endsWith('.opastar.com')) &&
      parsed.hostname !== 'accounts.opastar.com';

    if (!isOpastarOrigin && !isDevLocal) {
      return null;
    }

    const state = params.get('state')?.trim();
    if (state && !parsed.searchParams.has('state')) {
      parsed.searchParams.set('state', state);
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function SignedOutPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const copy = contentEn.auth.signedOut;

  const autoRedirectUri = useMemo(
    () => resolveValidPostLogoutRedirect(location.search),
    [location.search]
  );

  useEffect(() => {
    if (!autoRedirectUri) return;
    window.location.replace(autoRedirectUri);
  }, [autoRedirectUri]);

  if (autoRedirectUri) {
    return (
      <div
        style={{ backgroundColor: 'var(--color-background)', color: 'var(--color-text-secondary)' }}
        className="min-h-screen flex flex-col items-center justify-center gap-3 text-[15px]"
        role="status"
        aria-live="polite"
      >
        <Spinner size="md" />
        <span>Returning to Opastar...</span>
      </div>
    );
  }

  return (
    <PublicAuthLayout
      title={copy.title}
      subtitle={copy.subtitle}
      badgeIcon={
        <span
          style={{
            backgroundColor: 'var(--color-success-tint)',
            color: 'var(--color-success)',
          }}
          className="inline-flex h-9 w-9 items-center justify-center rounded-full"
        >
          <CheckCircle2 className="h-4.5 w-4.5" />
        </span>
      }
    >
      <div className="flex flex-col gap-5">
        <p style={{ color: 'var(--color-text-secondary)' }} className="text-[15px] leading-[1.5]">
          You can close this window or sign back into your Opastar Account to continue using your
          connected apps.
        </p>

        <div className="flex flex-wrap-reverse items-center justify-between gap-3 pt-1">
          <a
            href="https://opastar.com"
            style={{ color: 'var(--color-link)' }}
            className="inline-flex min-h-[44px] items-center text-[14px] font-semibold hover:underline px-1"
          >
            {copy.returnHome}
          </a>

          <Button variant="primary" size="lg" onClick={() => navigate('/signin', { replace: true })}>
            {copy.signInAgain}
          </Button>
        </div>
      </div>
    </PublicAuthLayout>
  );
}

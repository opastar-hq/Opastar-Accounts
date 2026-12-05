import React, { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AppWindow, Check, Info } from 'lucide-react';
import { PublicAuthLayout } from '../../layouts/PublicAuthLayout';
import { Button } from '../../design/components/Button';
import { Alert } from '../../design/components/Alert';
import { contentEn } from '../../content/content.en';

const DEFAULT_SCOPES = [
  {
    id: 'name',
    title: 'Your full name and profile photo',
    detail: 'Used to personalize your profile inside the application.',
  },
  {
    id: 'email',
    title: 'Your verified email address',
    detail: 'Used to identify your account and send app notifications.',
  },
];

export function AuthorizePage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const copy = contentEn.auth.authorize;

  const appName = searchParams.get('app') || 'Connected App';
  const [cancelled, setCancelled] = useState(false);
  const [serviceNotice, setServiceNotice] = useState('');

  const handleContinue = () => {
    setServiceNotice(
      'App authorization is not available yet. Opastar Accounts authentication services are not connected.'
    );
  };

  if (cancelled) {
    return (
      <PublicAuthLayout title={copy.cancelledTitle} subtitle={copy.cancelledBody}>
        <div className="flex flex-col items-start gap-4">
          <p style={{ color: 'var(--color-text-secondary)' }} className="text-[14px] leading-[1.5]">
            You can grant access later by signing in from {appName} again.
          </p>
          <Button variant="primary" size="lg" onClick={() => navigate('/signin', { replace: true })}>
            Return to sign in
          </Button>
        </div>
      </PublicAuthLayout>
    );
  }

  return (
    <PublicAuthLayout
      title={`${copy.titlePrefix} ${appName}`}
      subtitle={copy.subtitle}
      badgeIcon={
        <span
          style={{
            backgroundColor: 'var(--color-accent-tint)',
            color: 'var(--color-link)',
            borderColor: 'var(--color-card-border)',
          }}
          className="inline-flex h-9 w-9 items-center justify-center rounded-[10px] border"
        >
          <AppWindow className="h-4.5 w-4.5" />
        </span>
      }
      leftExtra={
        <div
          style={{
            backgroundColor: 'var(--color-surface-2)',
            borderColor: 'var(--color-card-border)',
          }}
          className="flex items-start gap-2.5 rounded-[12px] border px-3.5 py-2.5 text-[12px] leading-[1.45]"
        >
          <Info className="h-4 w-4 shrink-0 mt-0.5 text-[var(--color-link)]" />
          <span style={{ color: 'var(--color-text-secondary)' }}>{copy.firstPartyNote}</span>
        </div>
      }
    >
      <div className="flex flex-col gap-5">
        {serviceNotice && (
          <Alert variant="info" title="Authorization unavailable">
            {serviceNotice}
          </Alert>
        )}

        <div>
          <p style={{ color: 'var(--color-text)' }} className="text-[14px] font-semibold mb-2.5">
            {copy.scopesHeading}
          </p>
          <ul
            style={{
              backgroundColor: 'var(--color-surface-2)',
              borderColor: 'var(--color-card-border)',
            }}
            className="flex flex-col divide-y rounded-[14px] border"
          >
            {DEFAULT_SCOPES.map((scope) => (
              <li
                key={scope.id}
                style={{ borderColor: 'var(--color-border-subtle)' }}
                className="flex items-start gap-3 px-4 py-3"
              >
                <span style={{ color: 'var(--color-link)' }} className="mt-0.5 shrink-0">
                  <Check className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-[14px] font-semibold">{scope.title}</p>
                  <p style={{ color: 'var(--color-text-secondary)' }} className="text-[13px]">
                    {scope.detail}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <div className="flex flex-wrap-reverse items-center justify-end gap-3 pt-1">
          <Button variant="secondary" size="lg" onClick={() => setCancelled(true)}>
            {copy.cancelButton}
          </Button>
          <Button variant="primary" size="lg" onClick={handleContinue}>
            {copy.continueButton}
          </Button>
        </div>
      </div>
    </PublicAuthLayout>
  );
}

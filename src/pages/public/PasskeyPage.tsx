import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Fingerprint } from 'lucide-react';
import { PublicAuthLayout } from '../../layouts/PublicAuthLayout';
import { Button } from '../../design/components/Button';
import { Alert } from '../../design/components/Alert';
import { contentEn } from '../../content/content.en';
import { extractRawReturnPath } from '../../lib/navigationPolicy';

export function PasskeyPage() {
  const location = useLocation();
  const copy = contentEn.auth.passkey;
  const [notice, setNotice] = useState('');
  const rawFrom = extractRawReturnPath(location);

  const handlePasskeyContinue = () => {
    setNotice(
      'Passkey sign-in is not available yet. Opastar Accounts authentication services are not connected.'
    );
  };

  return (
    <PublicAuthLayout
      title={copy.title}
      subtitle={copy.subtitle}
      badgeIcon={
        <span
          style={{
            backgroundColor: 'var(--color-accent-tint)',
            color: 'var(--color-link)',
          }}
          className="inline-flex h-9 w-9 items-center justify-center rounded-full"
        >
          <Fingerprint className="h-4.5 w-4.5" />
        </span>
      }
    >
      <div className="flex flex-col gap-5">
        {notice && (
          <Alert variant="info" title="Passkey sign-in unavailable">
            {notice}
          </Alert>
        )}

        <div
          style={{
            backgroundColor: 'var(--color-surface-2)',
            borderColor: 'var(--color-card-border)',
          }}
          className="rounded-[16px] border p-4 text-[14px] leading-[1.5]"
        >
          <p className="font-semibold mb-1">Passwordless & phishing-resistant</p>
          <p style={{ color: 'var(--color-text-secondary)' }}>
            Your biometric or security key stays on your device and never leaves it during sign-in.
          </p>
        </div>

        <div className="flex flex-wrap-reverse items-center justify-between gap-3 pt-1">
          <Link
            to="/signin"
            replace
            state={rawFrom ? { from: rawFrom } : undefined}
            style={{ color: 'var(--color-link)' }}
            className="text-[14px] font-semibold hover:underline px-1 py-2"
          >
            {copy.fallbackPassword}
          </Link>

          <Button variant="primary" size="lg" onClick={handlePasskeyContinue}>
            {copy.continueButton}
          </Button>
        </div>
      </div>
    </PublicAuthLayout>
  );
}

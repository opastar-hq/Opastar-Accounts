import React from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2 } from 'lucide-react';
import { PublicAuthLayout } from '../../layouts/PublicAuthLayout';
import { Button } from '../../design/components/Button';
import { contentEn } from '../../content/content.en';

export function SignedOutPage() {
  const navigate = useNavigate();
  const copy = contentEn.auth.signedOut;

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
          You can close this window or sign back into your Opastar Account to continue using kespend
          and connected apps.
        </p>

        <div className="flex flex-wrap-reverse items-center justify-between gap-3 pt-1">
          <a
            href="https://opastar.com"
            target="_blank"
            rel="noopener noreferrer"
            style={{ color: 'var(--color-link)' }}
            className="text-[14px] font-semibold hover:underline px-1 py-2"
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

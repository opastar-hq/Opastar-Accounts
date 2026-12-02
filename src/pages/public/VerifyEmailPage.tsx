import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { MailCheck } from 'lucide-react';
import { PublicAuthLayout } from '../../layouts/PublicAuthLayout';
import { OtpInput } from '../../design/components/OtpInput';
import { Button } from '../../design/components/Button';
import { Alert } from '../../design/components/Alert';
import { contentEn } from '../../content/content.en';

export function VerifyEmailPage() {
  const copy = contentEn.auth.verifyEmail;

  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [serviceNotice, setServiceNotice] = useState('');

  const handleVerify = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setServiceNotice('');

    if (code.length !== 6) {
      setError('Enter all 6 digits from your verification email.');
      return;
    }

    setServiceNotice(
      'Email verification is not available yet. Opastar Accounts email services are not connected.'
    );
  };

  const handleResend = () => {
    setError('');
    setServiceNotice(
      'Email verification is not available yet. Opastar Accounts email services are not connected.'
    );
  };

  return (
    <PublicAuthLayout
      title={copy.title}
      subtitle="Enter the 6-digit verification code sent to your email address."
      badgeIcon={
        <span
          style={{
            backgroundColor: 'var(--color-accent-tint)',
            color: 'var(--color-link)',
          }}
          className="inline-flex h-9 w-9 items-center justify-center rounded-full"
        >
          <MailCheck className="h-4.5 w-4.5" />
        </span>
      }
    >
      <div className="flex flex-col gap-5">
        {error && <Alert variant="error">{error}</Alert>}
        {serviceNotice && (
          <Alert variant="info" title="Verification unavailable">
            {serviceNotice}
          </Alert>
        )}

        <form onSubmit={handleVerify} className="flex flex-col gap-5">
          <OtpInput
            label={copy.otpLabel}
            value={code}
            onChange={(val) => {
              setCode(val);
              if (error) setError('');
              if (serviceNotice) setServiceNotice('');
            }}
            autoFocus
          />

          <div className="flex flex-wrap items-center justify-end gap-3">
            <Button type="submit" variant="primary" size="lg">
              {copy.verifyButton}
            </Button>
          </div>
        </form>

        <div
          style={{ borderColor: 'var(--color-border-subtle)' }}
          className="flex flex-wrap items-center justify-between gap-2 border-t pt-4 text-[14px]"
        >
          <button
            type="button"
            onClick={handleResend}
            style={{ color: 'var(--color-link)' }}
            className="font-semibold hover:underline cursor-pointer"
          >
            {copy.resendButton}
          </button>

          <Link
            to="/register"
            style={{ color: 'var(--color-link)' }}
            className="font-semibold hover:underline"
          >
            Back to registration
          </Link>
        </div>
      </div>
    </PublicAuthLayout>
  );
}

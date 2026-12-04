import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { MailCheck } from 'lucide-react';
import { PublicAuthLayout } from '../../layouts/PublicAuthLayout';
import { Button } from '../../design/components/Button';
import { Alert } from '../../design/components/Alert';
import { contentEn } from '../../content/content.en';
import { useAuth } from '../../context/AuthContext';
import { useBackend } from '../../lib/useBackend';
import { ServiceError } from '../../services/types';

export function VerifyEmailPage() {
  const backend = useBackend();
  const copy = contentEn.auth.verifyEmail;
  const navigate = useNavigate();
  const location = useLocation();
  const { setSignedInUser } = useAuth();
  const navState = location.state as { email?: string; opastarEmail?: string } | null;

  const pendingEmail = navState?.email || backend.auth.getPendingEmail();

  const [checking, setChecking] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [error, setError] = useState('');
  const [infoNotice, setInfoNotice] = useState('');

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  const handleCheckVerified = async () => {
    setError('');
    setInfoNotice('');
    setChecking(true);

    try {
      const result = await backend.verification.checkEmailVerificationStatus();
      if (result.verified && result.user) {
        setSignedInUser(result.user);
        navigate('/account', { replace: true });
        return;
      }
      setError(
        'Your email is not verified yet. Open the verification link sent to your inbox, then click Continue.'
      );
    } catch (err) {
      if (err instanceof ServiceError && err.code === 'SERVICE_UNAVAILABLE') {
        setInfoNotice(err.message);
      } else {
        setError(err instanceof Error ? err.message : 'Unable to check verification status.');
      }
    } finally {
      setChecking(false);
    }
  };

  const handleResend = async () => {
    if (cooldown > 0 || resending) return;
    setError('');
    setInfoNotice('');
    setResending(true);

    try {
      await backend.verification.resendVerificationEmail();
      setInfoNotice('A new verification link has been sent to your email address.');
      setCooldown(30);
    } catch (err) {
      if (err instanceof ServiceError && err.code === 'SERVICE_UNAVAILABLE') {
        setInfoNotice(err.message);
      } else {
        setError(err instanceof Error ? err.message : 'Unable to resend verification email.');
      }
    } finally {
      setResending(false);
    }
  };

  return (
    <PublicAuthLayout
      title={copy.title}
      subtitle={
        pendingEmail
          ? `We sent a verification link to ${pendingEmail}. Open the link in your inbox to activate your Opastar Account.`
          : 'Open the verification link sent to your recovery email address to activate your Opastar Account.'
      }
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
        {infoNotice && (
          <Alert variant="info" title="Email verification">
            {infoNotice}
          </Alert>
        )}

        <div
          style={{
            backgroundColor: 'var(--color-surface-2)',
            borderColor: 'var(--color-card-border)',
          }}
          className="rounded-[14px] border p-4 text-[14px] leading-[1.55]"
        >
          <p className="font-semibold mb-1">Check your inbox</p>
          <p style={{ color: 'var(--color-text-secondary)' }}>
            Click the confirmation link inside the email from Opastar Accounts (also check Spam or
            Promotions), then click <strong>Continue</strong> below.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-3">
          <Button
            type="button"
            variant="primary"
            size="lg"
            loading={checking}
            onClick={handleCheckVerified}
          >
            Continue
          </Button>
        </div>

        <div
          style={{ borderColor: 'var(--color-border-subtle)' }}
          className="flex flex-wrap items-center justify-between gap-2 border-t pt-4 text-[14px]"
        >
          <button
            type="button"
            disabled={cooldown > 0 || resending}
            onClick={handleResend}
            style={{ color: cooldown > 0 ? 'var(--color-text-secondary)' : 'var(--color-link)' }}
            className="font-semibold hover:underline cursor-pointer disabled:cursor-not-allowed"
          >
            {cooldown > 0 ? `Resend link in ${cooldown}s` : 'Resend verification link'}
          </button>

          <Link
            to="/signin"
            style={{ color: 'var(--color-link)' }}
            className="font-semibold hover:underline"
          >
            Back to sign in
          </Link>
        </div>
      </div>
    </PublicAuthLayout>
  );
}

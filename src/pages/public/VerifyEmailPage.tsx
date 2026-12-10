import React, { useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { MailCheck } from 'lucide-react';
import { PublicAuthLayout } from '../../layouts/PublicAuthLayout';
import { Button } from '../../design/components/Button';
import { Alert } from '../../design/components/Alert';
import { OtpInput } from '../../design/components/OtpInput';
import { contentEn } from '../../content/content.en';
import { useAuth } from '../../context/AuthContext';
import { useBackend } from '../../lib/useBackend';
import { RESEND_COOLDOWN_SECONDS, useResendCooldown } from '../../lib/resendCooldown';
import {
  extractRawReturnPath,
  extractSafeReturnPath,
  isServerOAuthNavigationPath,
  shouldRedirectFromVerifyEmail,
} from '../../lib/navigationPolicy';
import { ServiceError } from '../../services/types';

export function VerifyEmailPage() {
  const backend = useBackend();
  const copy = contentEn.auth.verifyEmail;
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { loading, signedIn, user, setSignedInUser } = useAuth();
  const navState = location.state as {
    email?: string;
    opastarEmail?: string;
    emailChange?: boolean;
    emailSent?: boolean;
  } | null;

  const pendingEmail = navState?.email || backend.auth.getPendingEmail();
  const linkToken = searchParams.get('token')?.trim() ?? '';
  const initialEmailDeliveryFailed = navState?.emailSent === false;

  const [otpCode, setOtpCode] = useState('');
  const [verifyingCode, setVerifyingCode] = useState(false);
  const [checking, setChecking] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState('');
  const [infoNotice, setInfoNotice] = useState(() =>
    initialEmailDeliveryFailed
      ? 'Your account has been created, but the verification email could not be delivered right now. Click "Resend verification email" below to try again.'
      : ''
  );

  const {
    isActive: cooldownActive,
    formattedTime,
    startCooldown,
    ensureStarted,
    clearCooldown,
  } = useResendCooldown('verify-email', pendingEmail);

  useEffect(() => {
    if (!linkToken && pendingEmail && !initialEmailDeliveryFailed) {
      ensureStarted(RESEND_COOLDOWN_SECONDS);
    }
  }, [linkToken, pendingEmail, initialEmailDeliveryFailed, ensureStarted]);

  useEffect(() => {
    if (!linkToken) return;
    let active = true;
    setChecking(true);
    setError('');
    setInfoNotice('Confirming your verification link...');

    backend.verification
      .confirmEmailVerificationToken(linkToken)
      .then((res) => {
        if (!active) return;
        if (res.verified && res.hasSession && res.user) {
          clearCooldown();
          setSignedInUser(res.user);
          if (res.purpose === 'email_change') {
            navigate('/account/profile', { replace: true });
          } else {
            const returnTo = extractSafeReturnPath(location, '/account');
            if (isServerOAuthNavigationPath(returnTo)) {
              window.location.assign(returnTo);
            } else {
              navigate(returnTo, { replace: true });
            }
          }
          return;
        }
        if (res.verified) {
          clearCooldown();
          setInfoNotice(
            'Your email address has been verified! You can now sign in or return to your previous tab and click "I clicked the link".'
          );
        }
      })
      .catch((err) => {
        if (!active) return;
        setInfoNotice('');
        setError(
          err instanceof Error
            ? err.message
            : 'This verification link is invalid or expired. Enter your 6-digit code or request a new email.'
        );
      })
      .finally(() => {
        if (active) setChecking(false);
      });

    return () => {
      active = false;
    };
  }, [backend, clearCooldown, linkToken, navigate, setSignedInUser]);

  const submitOtpCode = async (rawCode: string) => {
    if (verifyingCode || checking) return;
    setError('');
    setInfoNotice('');

    const code = rawCode.trim();
    if (!/^\d{6}$/.test(code)) {
      setError('Enter the 6-digit verification code sent to your email.');
      return;
    }

    setVerifyingCode(true);
    let redirecting = false;
    try {
      const result = await backend.verification.verifyEmailOtp(code);
      if (result.verified && result.user) {
        clearCooldown();
        setSignedInUser(result.user);
        const returnTo = extractSafeReturnPath(location, '/account');
        if (isServerOAuthNavigationPath(returnTo)) {
          redirecting = true;
          window.location.assign(returnTo);
        } else {
          navigate(returnTo, { replace: true });
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to verify code.');
    } finally {
      if (!redirecting) {
        setVerifyingCode(false);
      }
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitOtpCode(otpCode);
  };

  const handleCheckVerified = async () => {
    setError('');
    setInfoNotice('');
    setChecking(true);

    let redirecting = false;
    try {
      const result = await backend.verification.checkEmailVerificationStatus();
      if (result.verified && result.user) {
        clearCooldown();
        setSignedInUser(result.user);
        const returnTo = extractSafeReturnPath(location, '/account');
        if (isServerOAuthNavigationPath(returnTo)) {
          redirecting = true;
          window.location.assign(returnTo);
        } else {
          navigate(returnTo, { replace: true });
        }
        return;
      }
      setError(
        'Your email is not verified yet. Enter the 6-digit code or open the verification link sent to your inbox.'
      );
    } catch (err) {
      if (err instanceof ServiceError && err.code === 'SERVICE_UNAVAILABLE') {
        setInfoNotice(err.message);
      } else {
        setError(err instanceof Error ? err.message : 'Unable to check verification status.');
      }
    } finally {
      if (!redirecting) {
        setChecking(false);
      }
    }
  };

  const handleResend = async () => {
    if (cooldownActive || resending) return;
    setError('');
    setInfoNotice('');
    setResending(true);

    try {
      await backend.verification.resendVerificationEmail();
      setInfoNotice('A new verification code and link have been sent to your email address.');
      startCooldown(RESEND_COOLDOWN_SECONDS);
    } catch (err) {
      if (err instanceof ServiceError && err.code === 'RATE_LIMITED') {
        startCooldown(err.retryAfterSeconds ?? RESEND_COOLDOWN_SECONDS);
        setError(err.message);
      } else if (err instanceof ServiceError && err.code === 'SERVICE_UNAVAILABLE') {
        setInfoNotice(err.message);
      } else {
        setError(err instanceof Error ? err.message : 'Unable to resend verification email.');
      }
    } finally {
      setResending(false);
    }
  };

  if (
    !loading &&
    shouldRedirectFromVerifyEmail({
      signedIn,
      emailVerified: Boolean(user?.emailVerified),
      hasTokenParam: Boolean(linkToken),
      isEmailChangeFlow: Boolean(navState?.emailChange),
    })
  ) {
    const returnTo = extractSafeReturnPath(location, '/account');
    if (isServerOAuthNavigationPath(returnTo)) {
      window.location.assign(returnTo);
      return null;
    }
    return <Navigate to={returnTo} replace />;
  }

  return (
    <PublicAuthLayout
      title={copy.title}
      subtitle={
        pendingEmail
          ? initialEmailDeliveryFailed
            ? `Verification is pending for ${pendingEmail}.`
            : `We sent a 6-digit verification code and confirmation link to ${pendingEmail}.`
          : 'Enter the 6-digit verification code or open the confirmation link sent to your recovery email address.'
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
        {infoNotice && (
          <Alert variant="info" title="Email verification">
            {infoNotice}
          </Alert>
        )}

        <form onSubmit={handleVerifyOtp} className="flex flex-col gap-4">
          <OtpInput
            label="6-digit verification code"
            value={otpCode}
            error={error}
            disabled={verifyingCode || checking}
            onChange={(val) => {
              setOtpCode(val);
              if (error) setError('');
            }}
            onComplete={(completedCode) => {
              void submitOtpCode(completedCode);
            }}
            autoFocus={!linkToken}
          />

          <div className="flex flex-wrap-reverse items-center justify-end gap-3 pt-1">
            <Button
              type="button"
              variant="secondary"
              size="lg"
              loading={checking}
              disabled={verifyingCode}
              onClick={handleCheckVerified}
            >
              I clicked the link
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="lg"
              loading={verifyingCode}
              disabled={checking}
            >
              Verify email
            </Button>
          </div>
        </form>

        <div
          style={{ borderColor: 'var(--color-border-subtle)' }}
          className="flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-[14px]"
        >
          <button
            type="button"
            disabled={cooldownActive || resending}
            onClick={handleResend}
            style={{ color: cooldownActive ? 'var(--color-text-secondary)' : 'var(--color-link)' }}
            className="inline-flex min-h-[44px] items-center font-semibold hover:underline cursor-pointer disabled:cursor-not-allowed"
          >
            {cooldownActive ? `Resend verification email in ${formattedTime}` : 'Resend verification email'}
          </button>

          <Link
            to="/signin"
            replace
            state={
              extractRawReturnPath(location)
                ? { from: extractRawReturnPath(location) }
                : undefined
            }
            style={{ color: 'var(--color-link)' }}
            className="inline-flex min-h-[44px] items-center font-semibold hover:underline"
          >
            Back to sign in
          </Link>
        </div>
      </div>
    </PublicAuthLayout>
  );
}

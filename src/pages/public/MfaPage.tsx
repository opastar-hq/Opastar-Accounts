import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import { PublicAuthLayout } from '../../layouts/PublicAuthLayout';
import { OtpInput } from '../../design/components/OtpInput';
import { Input } from '../../design/components/Input';
import { Button } from '../../design/components/Button';
import { Alert } from '../../design/components/Alert';
import { contentEn } from '../../content/content.en';
import { useAuth } from '../../context/AuthContext';
import { useBackend } from '../../lib/useBackend';
import {
  extractRawReturnPath,
  extractSafeReturnPath,
  isServerOAuthNavigationPath,
} from '../../lib/navigationPolicy';
import { ServiceError } from '../../services/types';

export function MfaPage() {
  const backend = useBackend();
  const navigate = useNavigate();
  const location = useLocation();
  const { setSignedInUser } = useAuth();
  const copy = contentEn.auth.mfa;

  const [useBackup, setUseBackup] = useState(false);
  const [otp, setOtp] = useState('');
  const [backupCode, setBackupCode] = useState('');
  const [error, setError] = useState('');
  const [serviceNotice, setServiceNotice] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const submitChallenge = async (rawCode: string, usingBackup: boolean) => {
    if (submitting) return;
    setError('');
    setServiceNotice('');

    const code = usingBackup ? rawCode.trim() : rawCode;
    if (!usingBackup && !/^\d{6}$/.test(code)) {
      setError('Enter all 6 digits from your authenticator app.');
      return;
    }
    if (usingBackup && code.length < 6) {
      setError('Enter a valid backup code.');
      return;
    }

    setSubmitting(true);
    let redirecting = false;
    try {
      const verified = await backend.auth.verifyMfaChallenge(code, usingBackup);
      setSignedInUser(verified.user);
      const returnTo = extractSafeReturnPath(location, '/account');
      if (isServerOAuthNavigationPath(returnTo)) {
        redirecting = true;
        window.location.assign(returnTo);
      } else {
        navigate(returnTo, { replace: true });
      }
    } catch (err) {
      if (err instanceof ServiceError && err.code === 'REAUTH_REQUIRED') {
        const rawFrom = extractRawReturnPath(location);
        navigate('/signin', {
          replace: true,
          state: rawFrom ? { from: rawFrom } : undefined,
        });
        return;
      }
      if (err instanceof ServiceError && err.code === 'SERVICE_UNAVAILABLE') {
        setServiceNotice(err.message);
      } else {
        setError(err instanceof Error ? err.message : 'Unable to verify code.');
      }
    } finally {
      if (!redirecting) {
        setSubmitting(false);
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitChallenge(useBackup ? backupCode : otp, useBackup);
  };

  return (
    <PublicAuthLayout
      title={copy.title}
      subtitle={useBackup ? copy.subtitleBackup : copy.subtitleAuthenticator}
      badgeIcon={
        <span
          style={{
            backgroundColor: 'var(--color-accent-tint)',
            color: 'var(--color-link)',
          }}
          className="inline-flex h-9 w-9 items-center justify-center rounded-full"
        >
          <ShieldCheck className="h-4.5 w-4.5" />
        </span>
      }
    >
      <div className="flex flex-col gap-5">
        {serviceNotice && (
          <Alert variant="info" title="Verification unavailable">
            {serviceNotice}
          </Alert>
        )}

        <form onSubmit={handleSubmit} className="flex flex-col gap-5">
          {useBackup ? (
            <Input
              label={copy.backupLabel}
              placeholder={copy.backupPlaceholder}
              value={backupCode}
              disabled={submitting}
              error={error}
              onChange={(e) => {
                setBackupCode(e.target.value);
                if (error) setError('');
                if (serviceNotice) setServiceNotice('');
              }}
              autoComplete="one-time-code"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="go"
              autoFocus
            />
          ) : (
            <OtpInput
              label={copy.otpLabel}
              value={otp}
              error={error}
              disabled={submitting}
              onChange={(val) => {
                setOtp(val);
                if (error) setError('');
                if (serviceNotice) setServiceNotice('');
              }}
              onComplete={(completedCode) => {
                void submitChallenge(completedCode, false);
              }}
              autoFocus
            />
          )}

          <div className="flex flex-wrap-reverse items-center justify-between gap-3 pt-1">
            <button
              type="button"
              disabled={submitting}
              onClick={() => {
                setUseBackup((prev) => !prev);
                setError('');
                setServiceNotice('');
              }}
              style={{ color: 'var(--color-link)' }}
              className="inline-flex min-h-[44px] items-center text-[14px] font-semibold hover:underline cursor-pointer disabled:opacity-50"
            >
              {useBackup ? copy.useAuthenticatorLink : copy.useBackupLink}
            </button>

            <Button type="submit" variant="primary" size="lg" loading={submitting}>
              {copy.verifyButton}
            </Button>
          </div>
        </form>

        <div
          style={{ borderColor: 'var(--color-border-subtle)' }}
          className="border-t pt-3 text-[14px]"
        >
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

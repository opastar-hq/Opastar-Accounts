import React, { useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertTriangle } from 'lucide-react';
import { PublicAuthLayout } from '../../layouts/PublicAuthLayout';
import { PasswordInput } from '../../design/components/PasswordInput';
import { Button } from '../../design/components/Button';
import { Alert } from '../../design/components/Alert';
import { contentEn } from '../../content/content.en';
import { evaluateRegistrationPassword } from '../../services/registrationValidation';
import { useAuth } from '../../context/AuthContext';
import { useBackend } from '../../lib/useBackend';
import { shouldRedirectFromResetPassword } from '../../lib/navigationPolicy';
import { ServiceError } from '../../services/types';

export function ResetPasswordPage() {
  const backend = useBackend();
  const { loading, signedIn } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const copy = contentEn.auth.resetPassword;

  const token = searchParams.get('token')?.trim() ?? '';
  const isExpiredFlag = searchParams.get('expired') === '1';
  const [expiredOrInvalid, setExpiredOrInvalid] = useState(
    () => isExpiredFlag || !token
  );

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [confirmError, setConfirmError] = useState('');
  const [serviceNotice, setServiceNotice] = useState('');
  const [resetDone, setResetDone] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [attempted, setAttempted] = useState(false);

  const handlePasswordChange = (val: string) => {
    setPassword(val);
    setServiceNotice('');
    if (attempted || passwordError) {
      setPasswordError(evaluateRegistrationPassword(val).error);
    }
    if (attempted || confirmError) {
      if (!confirmPassword) {
        setConfirmError(attempted ? 'Confirm your password.' : '');
      } else {
        setConfirmError(val !== confirmPassword ? 'Passwords do not match.' : '');
      }
    }
  };

  const handleConfirmChange = (val: string) => {
    setConfirmPassword(val);
    setServiceNotice('');
    if (attempted || confirmError) {
      if (!val) {
        setConfirmError('Confirm your password.');
      } else {
        setConfirmError(password !== val ? 'Passwords do not match.' : '');
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAttempted(true);
    setServiceNotice('');

    const evalResult = evaluateRegistrationPassword(password);
    const nextPasswordError = evalResult.error;
    let nextConfirmError = '';
    if (!confirmPassword) {
      nextConfirmError = 'Confirm your password.';
    } else if (password !== confirmPassword) {
      nextConfirmError = 'Passwords do not match.';
    }

    setPasswordError(nextPasswordError);
    setConfirmError(nextConfirmError);

    if (nextPasswordError || nextConfirmError) {
      return;
    }

    setSubmitting(true);
    try {
      await backend.verification.resetPassword(password, token);
      setResetDone(true);
    } catch (err) {
      if (err instanceof ServiceError && err.code === 'EXPIRED_TOKEN') {
        setExpiredOrInvalid(true);
        return;
      }
      setServiceNotice(
        err instanceof Error
          ? err.message
          : 'Password reset could not be completed right now.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (
    !loading &&
    shouldRedirectFromResetPassword({
      signedIn,
      hasTokenParam: Boolean(token),
      isExpiredFlag,
    })
  ) {
    return <Navigate to="/account" replace />;
  }

  if (expiredOrInvalid) {
    return (
      <PublicAuthLayout
        title={copy.invalidTitle}
        subtitle={copy.invalidBody}
        badgeIcon={
          <span
            style={{
              backgroundColor: 'var(--color-warning-tint)',
              color: 'var(--color-warning)',
            }}
            className="inline-flex h-9 w-9 items-center justify-center rounded-full"
          >
            <AlertTriangle className="h-4.5 w-4.5" />
          </span>
        }
      >
        <div className="flex flex-col items-start gap-4">
          <p style={{ color: 'var(--color-text-secondary)' }} className="text-[14px] leading-[1.5]">
            Password reset links expire after 30 minutes or once used to protect your account.
          </p>
          <Button
            variant="primary"
            size="lg"
            onClick={() => navigate('/forgot-password', { replace: true })}
          >
            {copy.requestNewLink}
          </Button>
        </div>
      </PublicAuthLayout>
    );
  }

  return (
    <PublicAuthLayout title={copy.title} subtitle={copy.subtitle}>
      <div className="flex flex-col gap-5">
        {resetDone && (
          <Alert variant="success" title="Password updated">
            Your password has been reset. You can now sign in with your new password.
          </Alert>
        )}

        {serviceNotice && (
          <Alert variant="info" title="Password reset unavailable">
            {serviceNotice}
          </Alert>
        )}

        {resetDone ? (
          <div className="flex justify-end">
            <Button variant="primary" size="lg" onClick={() => navigate('/signin', { replace: true })}>
              Back to sign in
            </Button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
            <PasswordInput
              appearance="outlined"
              name="new-password"
              autoComplete="new-password"
              label={copy.passwordLabel}
              value={password}
              onChange={(e) => handlePasswordChange(e.target.value)}
              error={passwordError}
              showStrengthMeter
              autoFocus
            />

            <PasswordInput
              appearance="outlined"
              name="confirm-password"
              autoComplete="new-password"
              label={copy.confirmLabel}
              value={confirmPassword}
              onChange={(e) => handleConfirmChange(e.target.value)}
              error={confirmError}
            />

            <div className="flex items-center justify-between gap-3 pt-2">
              <Link
                to="/signin"
                replace
                style={{ color: 'var(--color-link)' }}
                className="text-[14px] font-semibold hover:underline py-2"
              >
                Back to sign in
              </Link>
              <Button type="submit" variant="primary" size="lg" loading={submitting}>
                {copy.submitButton}
              </Button>
            </div>
          </form>
        )}
      </div>
    </PublicAuthLayout>
  );
}

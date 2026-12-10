import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { PublicAuthLayout } from '../../layouts/PublicAuthLayout';
import { Input } from '../../design/components/Input';
import { Button } from '../../design/components/Button';
import { Alert } from '../../design/components/Alert';
import { validateRecoveryEmail } from '../../services/registrationValidation';
import { useBackend } from '../../lib/useBackend';
import { RESEND_COOLDOWN_SECONDS, useResendCooldown } from '../../lib/resendCooldown';
import { ServiceError } from '../../services/types';

export function RecoverUsernamePage() {
  const backend = useBackend();
  const location = useLocation();
  const navigate = useNavigate();
  const navState = location.state as { identifier?: string; fromSignIn?: boolean } | null;

  const [recoveryEmail, setRecoveryEmail] = useState(() => navState?.identifier?.trim() ?? '');
  const [error, setError] = useState('');
  const [serviceNotice, setServiceNotice] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const {
    isActive: cooldownActive,
    formattedTime,
    startCooldown,
  } = useResendCooldown('username-recovery', recoveryEmail);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setServiceNotice('');
    setSubmitted(false);

    const validation = validateRecoveryEmail(recoveryEmail);
    if (!validation.valid) {
      setError(validation.error);
      return;
    }
    setError('');
    if (cooldownActive) return;

    setSubmitting(true);
    try {
      await backend.auth.recoverUsername(validation.normalized ?? recoveryEmail.trim());
      setSubmitted(true);
      startCooldown(RESEND_COOLDOWN_SECONDS);
    } catch (err) {
      if (err instanceof ServiceError && err.code === 'RATE_LIMITED') {
        startCooldown(err.retryAfterSeconds ?? RESEND_COOLDOWN_SECONDS);
      }
      setServiceNotice(
        err instanceof Error
          ? err.message
          : 'Account recovery is not available right now.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PublicAuthLayout
      title="Find your account"
      subtitle="Enter your recovery email address to look up your Opastar Account."
    >
      <div className="flex flex-col gap-5">
        {submitted && (
          <Alert variant="success" title="Check your inbox">
            If an Opastar Account is linked to {recoveryEmail.trim().toLowerCase()}, we sent your username details to that email address.
          </Alert>
        )}

        {serviceNotice && (
          <Alert variant="info" title="Account recovery unavailable">
            {serviceNotice}
          </Alert>
        )}

        <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
          <Input
            appearance="outlined"
            initialVisualFocus
            type="email"
            name="recoveryEmail"
            autoComplete="email"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="send"
            label="Recovery email address"
            value={recoveryEmail}
            onChange={(e) => {
              setRecoveryEmail(e.target.value);
              if (error) setError('');
              if (serviceNotice) setServiceNotice('');
              if (submitted) setSubmitted(false);
            }}
            error={error}
          />

          <div className="flex items-center justify-between gap-3 pt-2">
            <Link
              to="/signin"
              onClick={(e) => {
                if (navState?.fromSignIn) {
                  e.preventDefault();
                  navigate(-1);
                }
              }}
              style={{ color: 'var(--color-link)' }}
              className="inline-flex min-h-[44px] items-center text-[14px] font-semibold hover:underline"
            >
              Back to sign in
            </Link>

            <Button
              type="submit"
              variant="primary"
              size="md"
              loading={submitting}
              disabled={cooldownActive}
            >
              {cooldownActive
                ? `Resend email in ${formattedTime}`
                : submitted
                  ? 'Resend email'
                  : 'Continue'}
            </Button>
          </div>
        </form>
      </div>
    </PublicAuthLayout>
  );
}

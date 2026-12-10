import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { PublicAuthLayout } from '../../layouts/PublicAuthLayout';
import { Input } from '../../design/components/Input';
import { Button } from '../../design/components/Button';
import { Alert } from '../../design/components/Alert';
import { contentEn } from '../../content/content.en';
import { validateRecoveryEmail } from '../../services/registrationValidation';
import { useBackend } from '../../lib/useBackend';
import { RESEND_COOLDOWN_SECONDS, useResendCooldown } from '../../lib/resendCooldown';
import { ServiceError } from '../../services/types';

export function ForgotPasswordPage() {
  const backend = useBackend();
  const copy = contentEn.auth.forgotPassword;
  const location = useLocation();
  const navigate = useNavigate();
  const navState = location.state as { identifier?: string; fromSignIn?: boolean } | null;

  const [email, setEmail] = useState(() => navState?.identifier?.trim() ?? '');
  const [emailError, setEmailError] = useState('');
  const [serviceNotice, setServiceNotice] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const {
    isActive: cooldownActive,
    formattedTime,
    startCooldown,
  } = useResendCooldown('password-reset', email);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setServiceNotice('');
    setSubmitted(false);

    const validation = validateRecoveryEmail(email);
    if (!validation.valid) {
      setEmailError(
        email.trim() ? 'Enter a valid email address.' : 'Enter your email address.'
      );
      return;
    }
    setEmailError('');
    if (cooldownActive) return;

    setSubmitting(true);
    try {
      await backend.verification.requestPasswordReset(email);
      setSubmitted(true);
      startCooldown(RESEND_COOLDOWN_SECONDS);
    } catch (err) {
      if (err instanceof ServiceError && err.code === 'RATE_LIMITED') {
        startCooldown(err.retryAfterSeconds ?? RESEND_COOLDOWN_SECONDS);
      }
      setServiceNotice(
        err instanceof Error
          ? err.message
          : 'Password reset is not available right now.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PublicAuthLayout title={copy.title} subtitle={copy.subtitle}>
      <div className="flex flex-col gap-5">
        {submitted && (
          <Alert variant="success" title="Reset link sent">
            If an account exists for {email.trim().toLowerCase()}, a password reset link has been sent to that email address.
          </Alert>
        )}

        {serviceNotice && (
          <Alert variant="info" title="Password reset unavailable">
            {serviceNotice}
          </Alert>
        )}

        <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-5">
          <Input
            appearance="outlined"
            initialVisualFocus
            type="email"
            name="email"
            autoComplete="email"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="send"
            label={copy.emailLabel}
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              if (emailError) setEmailError('');
              if (serviceNotice) setServiceNotice('');
              if (submitted) setSubmitted(false);
            }}
            error={emailError}
          />

          <div className="flex flex-wrap-reverse items-center justify-between gap-3 pt-1">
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
              {copy.backToSignIn}
            </Link>

            <Button
              type="submit"
              variant="primary"
              size="lg"
              loading={submitting}
              disabled={cooldownActive}
            >
              {cooldownActive
                ? `Resend link in ${formattedTime}`
                : submitted
                  ? 'Resend reset link'
                  : copy.submitButton}
            </Button>
          </div>
        </form>
      </div>
    </PublicAuthLayout>
  );
}

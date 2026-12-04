import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { PublicAuthLayout } from '../../layouts/PublicAuthLayout';
import { Input } from '../../design/components/Input';
import { Button } from '../../design/components/Button';
import { Alert } from '../../design/components/Alert';
import { contentEn } from '../../content/content.en';
import { validateRecoveryEmail } from '../../services/registrationValidation';
import { useBackend } from '../../lib/useBackend';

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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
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

    setSubmitting(true);
    try {
      await backend.verification.requestPasswordReset(email);
      setSubmitted(true);
    } catch (err) {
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
            label={copy.emailLabel}
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              if (emailError) setEmailError('');
              if (serviceNotice) setServiceNotice('');
              if (submitted) setSubmitted(false);
            }}
            error={emailError}
            autoFocus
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
              className="text-[14px] font-semibold hover:underline px-1 py-2"
            >
              {copy.backToSignIn}
            </Link>

            <Button type="submit" variant="primary" size="lg" loading={submitting}>
              {copy.submitButton}
            </Button>
          </div>
        </form>
      </div>
    </PublicAuthLayout>
  );
}

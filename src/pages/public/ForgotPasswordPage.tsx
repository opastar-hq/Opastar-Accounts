import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { PublicAuthLayout } from '../../layouts/PublicAuthLayout';
import { Input } from '../../design/components/Input';
import { Button } from '../../design/components/Button';
import { Alert } from '../../design/components/Alert';
import { contentEn } from '../../content/content.en';
import { validateRecoveryEmail } from '../../services/registrationValidation';

export function ForgotPasswordPage() {
  const copy = contentEn.auth.forgotPassword;
  const location = useLocation();
  const navigate = useNavigate();
  const navState = location.state as { identifier?: string; fromSignIn?: boolean } | null;

  const [email, setEmail] = useState(() => navState?.identifier?.trim() ?? '');
  const [emailError, setEmailError] = useState('');
  const [serviceNotice, setServiceNotice] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setServiceNotice('');

    const validation = validateRecoveryEmail(email);
    if (!validation.valid) {
      setEmailError(
        email.trim() ? 'Enter a valid email address.' : 'Enter your email address.'
      );
      return;
    }
    setEmailError('');

    // No email delivery or backend service connected yet
    setServiceNotice(
      'Password reset emails are not available yet. Opastar Accounts email services are not connected.'
    );
  };

  return (
    <PublicAuthLayout title={copy.title} subtitle={copy.subtitle}>
      <div className="flex flex-col gap-5">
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

            <Button type="submit" variant="primary" size="lg">
              {copy.submitButton}
            </Button>
          </div>
        </form>
      </div>
    </PublicAuthLayout>
  );
}

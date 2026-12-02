import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertTriangle } from 'lucide-react';
import { PublicAuthLayout } from '../../layouts/PublicAuthLayout';
import { PasswordInput } from '../../design/components/PasswordInput';
import { Button } from '../../design/components/Button';
import { Alert } from '../../design/components/Alert';
import { contentEn } from '../../content/content.en';
import { evaluateRegistrationPassword } from '../../services/registrationValidation';

export function ResetPasswordPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const copy = contentEn.auth.resetPassword;

  const isExpiredParam = searchParams.get('expired') === '1';

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [confirmError, setConfirmError] = useState('');
  const [serviceNotice, setServiceNotice] = useState('');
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

  const handleSubmit = (e: React.FormEvent) => {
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

    setServiceNotice(
      'Password reset is not available yet. Opastar Accounts authentication services are not connected.'
    );
  };

  if (isExpiredParam) {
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
          <Button variant="primary" size="lg" onClick={() => navigate('/forgot-password')}>
            {copy.requestNewLink}
          </Button>
        </div>
      </PublicAuthLayout>
    );
  }

  return (
    <PublicAuthLayout title={copy.title} subtitle={copy.subtitle}>
      <div className="flex flex-col gap-5">
        {serviceNotice && (
          <Alert variant="info" title="Password reset unavailable">
            {serviceNotice}
          </Alert>
        )}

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
              style={{ color: 'var(--color-link)' }}
              className="text-[14px] font-semibold hover:underline py-2"
            >
              Back to sign in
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

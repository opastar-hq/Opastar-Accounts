import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { PublicAuthLayout } from '../../layouts/PublicAuthLayout';
import { Input } from '../../design/components/Input';
import { Button } from '../../design/components/Button';
import { Alert } from '../../design/components/Alert';
import { validateRecoveryEmail } from '../../services/registrationValidation';

export function RecoverUsernamePage() {
  const location = useLocation();
  const navigate = useNavigate();
  const navState = location.state as { identifier?: string; fromSignIn?: boolean } | null;

  const [recoveryEmail, setRecoveryEmail] = useState(() => navState?.identifier?.trim() ?? '');
  const [error, setError] = useState('');
  const [serviceNotice, setServiceNotice] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setServiceNotice('');

    const validation = validateRecoveryEmail(recoveryEmail);
    if (!validation.valid) {
      setError(validation.error);
      return;
    }
    setError('');

    // Never simulate OTP delivery or show fake account results
    setServiceNotice(
      'Account recovery is not available yet. Opastar Accounts recovery services are not connected.'
    );
  };

  return (
    <PublicAuthLayout
      title="Find your account"
      subtitle="Enter your recovery email address to look up your Opastar Account."
    >
      <div className="flex flex-col gap-5">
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
            label="Recovery email address"
            value={recoveryEmail}
            onChange={(e) => {
              setRecoveryEmail(e.target.value);
              if (error) setError('');
              if (serviceNotice) setServiceNotice('');
            }}
            error={error}
          />

          <div className="flex items-center justify-between gap-3 pt-4">
            <Link
              to="/signin"
              onClick={(e) => {
                if (navState?.fromSignIn) {
                  e.preventDefault();
                  navigate(-1);
                }
              }}
              style={{ color: 'var(--color-link)' }}
              className="text-[14px] font-semibold hover:underline py-2"
            >
              Back to sign in
            </Link>

            <Button type="submit" variant="primary" size="md">
              Continue
            </Button>
          </div>
        </form>
      </div>
    </PublicAuthLayout>
  );
}

import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import { PublicAuthLayout } from '../../layouts/PublicAuthLayout';
import { OtpInput } from '../../design/components/OtpInput';
import { Input } from '../../design/components/Input';
import { Button } from '../../design/components/Button';
import { Alert } from '../../design/components/Alert';
import { contentEn } from '../../content/content.en';

export function MfaPage() {
  const copy = contentEn.auth.mfa;

  const [useBackup, setUseBackup] = useState(false);
  const [otp, setOtp] = useState('');
  const [backupCode, setBackupCode] = useState('');
  const [error, setError] = useState('');
  const [serviceNotice, setServiceNotice] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setServiceNotice('');

    const code = useBackup ? backupCode.trim() : otp;
    if (!useBackup && code.length !== 6) {
      setError('Enter all 6 digits from your authenticator app.');
      return;
    }
    if (useBackup && code.length < 6) {
      setError('Enter a valid backup code.');
      return;
    }

    setServiceNotice(
      'Two-step verification is not available yet. Opastar Accounts authentication services are not connected.'
    );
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
        {error && <Alert variant="error">{error}</Alert>}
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
              onChange={(e) => {
                setBackupCode(e.target.value);
                if (error) setError('');
                if (serviceNotice) setServiceNotice('');
              }}
              autoComplete="one-time-code"
              autoFocus
            />
          ) : (
            <OtpInput
              label={copy.otpLabel}
              value={otp}
              onChange={(val) => {
                setOtp(val);
                if (error) setError('');
                if (serviceNotice) setServiceNotice('');
              }}
              autoFocus
            />
          )}

          <div className="flex flex-wrap-reverse items-center justify-between gap-3 pt-1">
            <button
              type="button"
              onClick={() => {
                setUseBackup((prev) => !prev);
                setError('');
                setServiceNotice('');
              }}
              style={{ color: 'var(--color-link)' }}
              className="text-[14px] font-semibold hover:underline cursor-pointer"
            >
              {useBackup ? copy.useAuthenticatorLink : copy.useBackupLink}
            </button>

            <Button type="submit" variant="primary" size="lg">
              {copy.verifyButton}
            </Button>
          </div>
        </form>

        <div
          style={{ borderColor: 'var(--color-border-subtle)' }}
          className="border-t pt-4 text-[14px]"
        >
          <Link
            to="/passkey"
            style={{ color: 'var(--color-link)' }}
            className="font-semibold hover:underline"
          >
            {copy.usePasskeyLink}
          </Link>
        </div>
      </div>
    </PublicAuthLayout>
  );
}

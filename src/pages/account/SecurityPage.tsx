import React, { useCallback, useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  Copy,
  Download,
  KeyRound,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import { AccountLayout } from '../../layouts/AccountLayout';
import { Card } from '../../design/components/Card';
import { Badge } from '../../design/components/Badge';
import { Button } from '../../design/components/Button';
import { ListRow } from '../../design/components/ListRow';
import { Modal } from '../../design/components/Modal';
import { PasswordInput } from '../../design/components/PasswordInput';
import { OtpInput } from '../../design/components/OtpInput';
import { Alert } from '../../design/components/Alert';
import { ReauthModal } from '../../design/components/ReauthModal';
import { Skeleton } from '../../design/components/Skeleton';
import { useToast } from '../../design/components/Toast';
import { contentEn } from '../../content/content.en';
import { useBackend } from '../../lib/useBackend';
import { SecurityState } from '../../services/types';
import { evaluatePasswordStrength } from '../../services/registrationValidation';

export function SecurityPage() {
  const { showToast } = useToast();
  const backend = useBackend();
  const copy = contentEn.account.security;

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [state, setState] = useState<SecurityState | null>(null);

  // Re-auth gate state
  const [reauthAction, setReauthAction] = useState<
    | null
    | { type: 'password' }
    | { type: 'disable-mfa' }
  >(null);

  // Change password modal
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [passwordSaving, setPasswordSaving] = useState(false);

  // MFA setup modal
  const [mfaModalOpen, setMfaModalOpen] = useState(false);
  const [mfaSecret, setMfaSecret] = useState('');
  const [mfaQrDataUrl, setMfaQrDataUrl] = useState('');
  const [mfaCode, setMfaCode] = useState('');
  const [mfaError, setMfaError] = useState('');
  const [mfaSaving, setMfaSaving] = useState(false);

  // Backup codes modal
  const [backupModalOpen, setBackupModalOpen] = useState(false);
  const [copiedCodes, setCopiedCodes] = useState(false);
  const [regeneratingCodes, setRegeneratingCodes] = useState(false);

  const loadSecurity = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const res = await backend.security.getSecurityState();
      setState(res);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Unable to load security settings.'
      );
    } finally {
      setLoading(false);
    }
  }, [backend]);

  useEffect(() => {
    void loadSecurity();
  }, [loadSecurity]);

  const handlePasswordChangeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (passwordSaving) return;
    setPasswordError('');
    if (!evaluatePasswordStrength(newPassword).minLength) {
      setPasswordError('New password must be at least 12 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('Passwords do not match.');
      return;
    }
    setPasswordSaving(true);
    try {
      const updated = await backend.security.changePassword(newPassword);
      setState(updated);
      setPasswordModalOpen(false);
      setNewPassword('');
      setConfirmPassword('');
      showToast('Password updated.', 'success');
    } catch (err) {
      setPasswordError(err instanceof Error ? err.message : 'Unable to update password.');
    } finally {
      setPasswordSaving(false);
    }
  };

  const openMfaSetup = async () => {
    try {
      const setup = await backend.security.startMfaSetup();
      setMfaSecret(setup.secretKey);
      setMfaCode('');
      setMfaError('');
      try {
        const dataUrl = await QRCode.toDataURL(setup.otpauthUri, {
          width: 240,
          margin: 1,
          color: {
            dark: '#031726',
            light: '#ffffff',
          },
        });
        setMfaQrDataUrl(dataUrl);
      } catch {
        setMfaQrDataUrl('');
      }
      setMfaModalOpen(true);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to start authenticator setup.', 'error');
    }
  };

  const handleConfirmMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mfaSaving) return;
    setMfaError('');
    const code = mfaCode.trim();
    if (!/^\d{6}$/.test(code)) {
      setMfaError('Enter all 6 digits from your authenticator app.');
      return;
    }
    setMfaSaving(true);
    try {
      const updated = await backend.security.confirmMfaSetup(code);
      setState(updated);
      setMfaModalOpen(false);
      setBackupModalOpen(true);
      showToast('Two-step verification enabled.', 'success');
    } catch (err) {
      setMfaError(err instanceof Error ? err.message : 'Invalid verification code.');
    } finally {
      setMfaSaving(false);
    }
  };

  const handleCopyBackupCodes = async () => {
    if (!state) return;
    try {
      await navigator.clipboard?.writeText(state.backupCodes.join('\n'));
      setCopiedCodes(true);
      showToast('Backup codes copied to clipboard.', 'success');
      window.setTimeout(() => setCopiedCodes(false), 2000);
    } catch {
      showToast('Unable to copy backup codes to clipboard.', 'error');
    }
  };

  const handleDownloadBackupCodes = () => {
    if (!state) return;
    const blob = new Blob(
      [
        `Opastar Account Backup Codes\nKeep these single-use codes in a safe place.\n\n${state.backupCodes.join(
          '\n'
        )}\n`,
      ],
      { type: 'text/plain;charset=utf-8' }
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'opastar-backup-codes.txt';
    a.click();
    URL.revokeObjectURL(url);
    showToast('Backup codes downloaded.', 'info');
  };

  const handleVerifiedReauth = async () => {
    const action = reauthAction;
    setReauthAction(null);
    if (!action) return;

    if (action.type === 'password') {
      setNewPassword('');
      setConfirmPassword('');
      setPasswordError('');
      setPasswordModalOpen(true);
    } else if (action.type === 'disable-mfa') {
      try {
        const updated = await backend.security.disableMfa();
        setState(updated);
        showToast('Two-step verification turned off.', 'info');
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : 'Unable to turn off two-step verification.',
          'error'
        );
      }
    }
  };

  return (
    <AccountLayout>
      <div className="flex flex-col gap-6">
        <div>
          <h1 className="type-h2 text-[28px] sm:text-[32px]">{copy.title}</h1>
          <p style={{ color: 'var(--color-text-secondary)' }} className="text-[15px] mt-1">
            {copy.subtitle}
          </p>
        </div>

        {loadError && (
          <Alert variant="error" title="Could not load security details">
            <div className="flex flex-wrap items-center justify-between gap-3 mt-1">
              <span>{loadError}</span>
              <Button variant="secondary" size="sm" onClick={() => void loadSecurity()}>
                Retry
              </Button>
            </div>
          </Alert>
        )}

        {/* Password, 2-Step & Passkeys Card */}
        <Card variant="surface" padding="lg">
          {loading ? (
            <div className="flex flex-col gap-4">
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
            </div>
          ) : !state ? (
            <p style={{ color: 'var(--color-text-secondary)' }} className="text-[14px]">
              Security settings are unavailable right now.
            </p>
          ) : (
            <div style={{ borderColor: 'var(--color-border-subtle)' }} className="divide-y">
              <ListRow
                icon={<Lock className="h-4.5 w-4.5" />}
                title={copy.passwordTitle}
                subtitle={`Last updated ${state.passwordLastUpdated}`}
                trailing={
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setReauthAction({ type: 'password' })}
                  >
                    Change password
                  </Button>
                }
              />

              <ListRow
                icon={<ShieldCheck className="h-4.5 w-4.5" />}
                title={copy.mfaTitle}
                meta={
                  state.mfaEnabled ? (
                    <Badge variant="success">Active · Authenticator</Badge>
                  ) : (
                    <Badge variant="warning">Off</Badge>
                  )
                }
                subtitle={
                  state.mfaEnabled
                    ? `${state.backupCodesRemaining} backup codes remaining`
                    : 'Require a 6-digit authenticator code when signing in from an unrecognized device.'
                }
                trailing={
                  state.mfaEnabled ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => setBackupModalOpen(true)}
                      >
                        {copy.manageBackupButton}
                      </Button>
                      <Button
                        variant="text"
                        size="sm"
                        onClick={() => setReauthAction({ type: 'disable-mfa' })}
                      >
                        Turn off
                      </Button>
                    </div>
                  ) : (
                    <Button variant="primary" size="sm" onClick={openMfaSetup}>
                      {copy.setupMfaButton}
                    </Button>
                  )
                }
              />

              <ListRow
                icon={<KeyRound className="h-4.5 w-4.5" />}
                title="Passkeys"
                meta={<Badge variant="neutral">Not yet supported</Badge>}
                subtitle={
                  state.passkeys.length > 0
                    ? `${state.passkeys.length} registered key${state.passkeys.length === 1 ? '' : 's'} · WebAuthn self-service is unavailable`
                    : 'Hardware and platform passkey enrollment requires server WebAuthn support and is not yet available.'
                }
              />
            </div>
          )}
        </Card>

        {/* Recent Security Activity */}
        <Card variant="surface" padding="lg">
          <h2 className="type-h3 text-[19px] mb-3">{copy.activityTitle}</h2>
          {loading ? (
            <div className="flex flex-col gap-3">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : !state || state.recentActivity.length === 0 ? (
            <p style={{ color: 'var(--color-text-secondary)' }} className="text-[14px]">
              No recent security events recorded.
            </p>
          ) : (
            <>
              {/* Mobile stacked activity list */}
              <div style={{ borderColor: 'var(--color-border-subtle)' }} className="divide-y md:hidden">
                {state.recentActivity.map((evt) => (
                  <div key={evt.id} className="flex flex-col gap-1.5 py-3.5 first:pt-1 last:pb-1">
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-[14px] font-semibold break-words">{evt.action}</span>
                      <Badge
                        variant={
                          evt.outcome === 'Success'
                            ? 'success'
                            : evt.outcome === 'Blocked'
                            ? 'error'
                            : 'warning'
                        }
                      >
                        {evt.outcome}
                      </Badge>
                    </div>
                    <p style={{ color: 'var(--color-text-secondary)' }} className="text-[13px] tabular-nums">
                      {evt.date} · {evt.device}
                    </p>
                    <p style={{ color: 'var(--color-text-secondary)' }} className="text-[12px] break-words">
                      {evt.location}
                    </p>
                  </div>
                ))}
              </div>

              {/* Desktop table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr
                      style={{
                        color: 'var(--color-text-secondary)',
                        borderColor: 'var(--color-border-subtle)',
                      }}
                      className="border-b text-[12px] font-semibold"
                    >
                      <th className="py-2.5 pr-4">Event</th>
                      <th className="py-2.5 pr-4">Date</th>
                      <th className="py-2.5 pr-4">Device</th>
                      <th className="py-2.5 pr-4">Location</th>
                      <th className="py-2.5 text-right">Outcome</th>
                    </tr>
                  </thead>
                  <tbody style={{ borderColor: 'var(--color-border-subtle)' }} className="divide-y">
                    {state.recentActivity.map((evt) => (
                      <tr key={evt.id} className="text-[14px]">
                        <td className="py-3 pr-4 font-semibold whitespace-nowrap">{evt.action}</td>
                        <td
                          style={{ color: 'var(--color-text-secondary)' }}
                          className="py-3 pr-4 tabular-nums whitespace-nowrap"
                        >
                          {evt.date}
                        </td>
                        <td
                          style={{ color: 'var(--color-text-secondary)' }}
                          className="py-3 pr-4 whitespace-nowrap"
                        >
                          {evt.device}
                        </td>
                        <td
                          style={{ color: 'var(--color-text-secondary)' }}
                          className="py-3 pr-4 whitespace-nowrap"
                        >
                          {evt.location}
                        </td>
                        <td className="py-3 text-right whitespace-nowrap">
                          <Badge
                            variant={
                              evt.outcome === 'Success'
                                ? 'success'
                                : evt.outcome === 'Blocked'
                                ? 'error'
                                : 'warning'
                            }
                          >
                            {evt.outcome}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </Card>
      </div>

      {/* Re-auth modal */}
      <ReauthModal
        open={Boolean(reauthAction)}
        onClose={() => setReauthAction(null)}
        onVerified={handleVerifiedReauth}
      />

      {/* Change Password Modal */}
      <Modal
        open={passwordModalOpen}
        onClose={() => !passwordSaving && setPasswordModalOpen(false)}
        title="Change password"
        description="Choose a strong password at least 12 characters long."
      >
        <form onSubmit={handlePasswordChangeSubmit} className="flex flex-col gap-4">
          {passwordError && <Alert variant="error">{passwordError}</Alert>}
          <PasswordInput
            label="New password"
            autoComplete="new-password"
            value={newPassword}
            onChange={(e) => {
              setNewPassword(e.target.value);
              if (passwordError) setPasswordError('');
            }}
            showStrengthMeter
            autoFocus
          />
          <PasswordInput
            label="Confirm new password"
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(e) => {
              setConfirmPassword(e.target.value);
              if (passwordError) setPasswordError('');
            }}
          />
          <div className="flex flex-wrap-reverse justify-end gap-3 pt-2">
            <Button
              variant="secondary"
              disabled={passwordSaving}
              onClick={() => setPasswordModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={passwordSaving}>
              Update password
            </Button>
          </div>
        </form>
      </Modal>

      {/* Authenticator Setup Modal */}
      <Modal
        open={mfaModalOpen}
        onClose={() => !mfaSaving && setMfaModalOpen(false)}
        title="Set up two-step verification"
        description="Scan this QR code with your authenticator app or enter the setup key manually."
      >
        <form onSubmit={handleConfirmMfa} className="flex flex-col gap-4">
          <div
            style={{
              backgroundColor: 'var(--color-surface-2)',
              borderColor: 'var(--color-card-border)',
            }}
            className="flex flex-col items-center gap-3 rounded-[16px] border p-4"
          >
            {mfaQrDataUrl ? (
              <div className="flex h-40 w-40 items-center justify-center rounded-[12px] bg-white p-2 shadow-xs">
                <img
                  src={mfaQrDataUrl}
                  alt="Authenticator QR code"
                  className="h-full w-full object-contain"
                />
              </div>
            ) : null}
            <div className="text-center w-full">
              <p style={{ color: 'var(--color-text-secondary)' }} className="text-[12px]">
                Manual setup key
              </p>
              <code className="block mt-1 text-[14px] font-semibold tracking-wider select-all break-all">
                {mfaSecret}
              </code>
            </div>
          </div>

          <OtpInput
            label="Enter 6-digit code from your app"
            value={mfaCode}
            error={mfaError}
            disabled={mfaSaving}
            onChange={(val) => {
              setMfaCode(val);
              if (mfaError) setMfaError('');
            }}
          />

          <div className="flex flex-wrap-reverse justify-end gap-3 pt-2">
            <Button
              variant="secondary"
              disabled={mfaSaving}
              onClick={() => setMfaModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={mfaSaving}>
              Verify and enable
            </Button>
          </div>
        </form>
      </Modal>

      {/* Backup Codes Modal */}
      <Modal
        open={backupModalOpen}
        onClose={() => !regeneratingCodes && setBackupModalOpen(false)}
        title="One-time backup codes"
        description="Store these single-use recovery codes securely in case you lose access to your authenticator."
      >
        <div className="flex flex-col gap-4">
          {state?.backupCodes && state.backupCodes.length > 0 ? (
            <div
              style={{
                backgroundColor: 'var(--color-surface-2)',
                borderColor: 'var(--color-card-border)',
              }}
              className="grid grid-cols-2 gap-2.5 rounded-[14px] border p-4"
            >
              {state.backupCodes.map((code) => (
                <code
                  key={code}
                  className="tabular-nums text-center text-[14px] sm:text-[15px] font-semibold tracking-wider py-1"
                >
                  {code}
                </code>
              ))}
            </div>
          ) : (
            <Alert variant="info" title="Backup codes are hidden">
              For security, existing backup codes cannot be viewed after initial setup. Generate a new set below if you need fresh codes.
            </Alert>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-2">
              {state?.backupCodes && state.backupCodes.length > 0 && (
                <>
                  <Button
                    variant="secondary"
                    size="sm"
                    leftIcon={copiedCodes ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    onClick={handleCopyBackupCodes}
                  >
                    {copiedCodes ? 'Copied' : 'Copy'}
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    leftIcon={<Download className="h-3.5 w-3.5" />}
                    onClick={handleDownloadBackupCodes}
                  >
                    Download
                  </Button>
                </>
              )}
            </div>
            <Button
              variant="text"
              size="sm"
              loading={regeneratingCodes}
              onClick={async () => {
                setRegeneratingCodes(true);
                try {
                  const updated = await backend.security.regenerateBackupCodes();
                  setState(updated);
                  showToast('New backup codes generated.', 'success');
                } catch (err) {
                  showToast(
                    err instanceof Error ? err.message : 'Unable to regenerate backup codes.',
                    'error'
                  );
                } finally {
                  setRegeneratingCodes(false);
                }
              }}
            >
              Regenerate codes
            </Button>
          </div>
        </div>
      </Modal>
    </AccountLayout>
  );
}

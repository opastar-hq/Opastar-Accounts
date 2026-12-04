import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Fingerprint,
  KeyRound,
  Lock,
  Pencil,
  QrCode,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { AccountLayout } from '../../layouts/AccountLayout';
import { Card } from '../../design/components/Card';
import { Badge } from '../../design/components/Badge';
import { Button } from '../../design/components/Button';
import { ListRow } from '../../design/components/ListRow';
import { Modal } from '../../design/components/Modal';
import { Input } from '../../design/components/Input';
import { PasswordInput } from '../../design/components/PasswordInput';
import { OtpInput } from '../../design/components/OtpInput';
import { Alert } from '../../design/components/Alert';
import { ReauthModal } from '../../design/components/ReauthModal';
import { Skeleton } from '../../design/components/Skeleton';
import { useToast } from '../../design/components/Toast';
import { contentEn } from '../../content/content.en';
import { useBackend } from '../../lib/useBackend';
import { PasskeyItem, SecurityState } from '../../services/types';
import { evaluatePasswordStrength } from '../../services/registrationValidation';

export function SecurityPage() {
  const { showToast } = useToast();
  const backend = useBackend();
  const copy = contentEn.account.security;

  const [loading, setLoading] = useState(true);
  const [state, setState] = useState<SecurityState | null>(null);

  // Re-auth gate state
  const [reauthAction, setReauthAction] = useState<
    | null
    | { type: 'password' }
    | { type: 'remove-passkey'; passkey: PasskeyItem }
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
  const [mfaCode, setMfaCode] = useState('');
  const [mfaError, setMfaError] = useState('');
  const [mfaSaving, setMfaSaving] = useState(false);

  // Backup codes modal
  const [backupModalOpen, setBackupModalOpen] = useState(false);
  const [copiedCodes, setCopiedCodes] = useState(false);

  // Passkey add/rename modals
  const [addPasskeyOpen, setAddPasskeyOpen] = useState(false);
  const [passkeyNameInput, setPasskeyNameInput] = useState('');
  const [passkeySaving, setPasskeySaving] = useState(false);
  const [renamePasskeyTarget, setRenamePasskeyTarget] = useState<PasskeyItem | null>(null);

  useEffect(() => {
    let active = true;
    backend.security
      .getSecurityState()
      .then((res) => {
        if (active) setState(res);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [backend]);

  const handlePasswordChangeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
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
    const setup = await backend.security.startMfaSetup();
    setMfaSecret(setup.secretKey);
    setMfaCode('');
    setMfaError('');
    setMfaModalOpen(true);
  };

  const handleConfirmMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    setMfaError('');
    setMfaSaving(true);
    try {
      const updated = await backend.security.confirmMfaSetup(mfaCode);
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
    await navigator.clipboard?.writeText(state.backupCodes.join('\n'));
    setCopiedCodes(true);
    showToast('Backup codes copied to clipboard.', 'success');
    window.setTimeout(() => setCopiedCodes(false), 2000);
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

  const handleAddPasskey = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasskeySaving(true);
    try {
      const updatedPasskeys = await backend.security.addPasskey(passkeyNameInput);
      setState((prev) => (prev ? { ...prev, passkeys: updatedPasskeys } : prev));
      setAddPasskeyOpen(false);
      setPasskeyNameInput('');
      showToast('Passkey registered.', 'success');
    } finally {
      setPasskeySaving(false);
    }
  };

  const handleRenamePasskey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renamePasskeyTarget) return;
    setPasskeySaving(true);
    try {
      const updatedPasskeys = await backend.security.renamePasskey(
        renamePasskeyTarget.id,
        passkeyNameInput
      );
      setState((prev) => (prev ? { ...prev, passkeys: updatedPasskeys } : prev));
      setRenamePasskeyTarget(null);
      setPasskeyNameInput('');
      showToast('Passkey renamed.', 'success');
    } finally {
      setPasskeySaving(false);
    }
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
    } else if (action.type === 'remove-passkey') {
      const updated = await backend.security.removePasskey(action.passkey.id);
      setState((prev) => (prev ? { ...prev, passkeys: updated } : prev));
      showToast(`Removed passkey "${action.passkey.name}".`, 'info');
    } else if (action.type === 'disable-mfa') {
      const updated = await backend.security.disableMfa();
      setState(updated);
      showToast('Two-step verification turned off.', 'info');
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

        {/* Password & 2-Step Card */}
        <Card variant="surface" padding="lg">
          {loading || !state ? (
            <div className="flex flex-col gap-4">
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
            </div>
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
            </div>
          )}
        </Card>

        {/* Passkeys Card */}
        <Card variant="surface" padding="lg">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
            <div>
              <h2 className="type-h3 text-[19px]">{copy.passkeysTitle}</h2>
              <p style={{ color: 'var(--color-text-secondary)' }} className="text-[14px]">
                Sign in faster with biometrics or hardware security keys.
              </p>
            </div>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<KeyRound className="h-3.5 w-3.5" />}
              onClick={() => {
                setPasskeyNameInput('');
                setAddPasskeyOpen(true);
              }}
            >
              {copy.addPasskeyButton}
            </Button>
          </div>

          {loading || !state ? (
            <Skeleton className="h-16 w-full" />
          ) : state.passkeys.length === 0 ? (
            <div
              style={{
                backgroundColor: 'var(--color-surface-2)',
                borderColor: 'var(--color-card-border)',
              }}
              className="rounded-[14px] border p-5 text-center"
            >
              <p className="text-[15px] font-semibold">No passkeys registered</p>
              <p style={{ color: 'var(--color-text-secondary)' }} className="text-[14px] mt-1">
                Add a passkey on this device for phishing-resistant sign-in.
              </p>
            </div>
          ) : (
            <div style={{ borderColor: 'var(--color-border-subtle)' }} className="divide-y">
              {state.passkeys.map((pk) => (
                <ListRow
                  key={pk.id}
                  icon={<Fingerprint className="h-4.5 w-4.5" />}
                  title={pk.name}
                  subtitle={`${pk.deviceType} · Created ${pk.createdAt} · Last used ${pk.lastUsedAt}`}
                  trailing={
                    <div className="flex items-center gap-1.5">
                      <Button
                        variant="text"
                        size="sm"
                        aria-label={`Rename ${pk.name}`}
                        onClick={() => {
                          setRenamePasskeyTarget(pk);
                          setPasskeyNameInput(pk.name);
                        }}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="text"
                        size="sm"
                        aria-label={`Remove ${pk.name}`}
                        onClick={() => setReauthAction({ type: 'remove-passkey', passkey: pk })}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-[var(--color-error)]" />
                      </Button>
                    </div>
                  }
                />
              ))}
            </div>
          )}
        </Card>

        {/* Recent Security Activity */}
        <Card variant="surface" padding="lg">
          <h2 className="type-h3 text-[19px] mb-3">{copy.activityTitle}</h2>
          {loading || !state ? (
            <div className="flex flex-col gap-3">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : state.recentActivity.length === 0 ? (
            <p style={{ color: 'var(--color-text-secondary)' }} className="text-[14px]">
              No recent security events recorded.
            </p>
          ) : (
            <div className="overflow-x-auto">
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
        onClose={() => setPasswordModalOpen(false)}
        title="Change password"
        description="Choose a strong password at least 12 characters long."
      >
        <form onSubmit={handlePasswordChangeSubmit} className="flex flex-col gap-4">
          {passwordError && <Alert variant="error">{passwordError}</Alert>}
          <PasswordInput
            label="New password"
            autoComplete="new-password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            showStrengthMeter
            autoFocus
          />
          <PasswordInput
            label="Confirm new password"
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
          />
          <div className="flex justify-end gap-3 pt-2">
            <Button variant="secondary" onClick={() => setPasswordModalOpen(false)}>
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
        onClose={() => setMfaModalOpen(false)}
        title="Set up two-step verification"
        description="Scan this QR code with your authenticator app or enter the setup key manually."
      >
        <form onSubmit={handleConfirmMfa} className="flex flex-col gap-4">
          {mfaError && <Alert variant="error">{mfaError}</Alert>}

          <div
            style={{
              backgroundColor: 'var(--color-surface)',
              borderColor: 'var(--color-card-border)',
            }}
            className="flex flex-col items-center gap-3 rounded-[16px] border p-4"
          >
            <div className="flex h-36 w-36 items-center justify-center rounded-[12px] bg-white p-3 text-[#1d1d1f]">
              <QrCode className="h-28 w-28 stroke-[1.5]" />
            </div>
            <div className="text-center">
              <p style={{ color: 'var(--color-text-secondary)' }} className="text-[12px]">
                Manual setup key
              </p>
              <code className="text-[14px] font-semibold tracking-wider select-all">
                {mfaSecret}
              </code>
            </div>
          </div>

          <OtpInput
            label="Enter 6-digit code from your app"
            value={mfaCode}
            onChange={setMfaCode}
          />

          <div className="flex justify-end gap-3 pt-2">
            <Button variant="secondary" onClick={() => setMfaModalOpen(false)}>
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
        onClose={() => setBackupModalOpen(false)}
        title="One-time backup codes"
        description="Store these single-use recovery codes securely in case you lose access to your authenticator."
      >
        <div className="flex flex-col gap-4">
          <div
            style={{
              backgroundColor: 'var(--color-surface)',
              borderColor: 'var(--color-card-border)',
            }}
            className="grid grid-cols-2 gap-2.5 rounded-[14px] border p-4"
          >
            {state?.backupCodes.map((code) => (
              <code
                key={code}
                className="tabular-nums text-center text-[15px] font-semibold tracking-wider py-1"
              >
                {code}
              </code>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-2">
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
            </div>
            <Button
              variant="text"
              size="sm"
              onClick={async () => {
                const updated = await backend.security.regenerateBackupCodes();
                setState(updated);
                showToast('New backup codes generated.', 'success');
              }}
            >
              Regenerate codes
            </Button>
          </div>
        </div>
      </Modal>

      {/* Add Passkey Modal */}
      <Modal
        open={addPasskeyOpen}
        onClose={() => setAddPasskeyOpen(false)}
        title="Register a new passkey"
        description="Give this passkey a recognizable label so you know which device holds it."
      >
        <form onSubmit={handleAddPasskey} className="flex flex-col gap-4">
          <Input
            label="Passkey name"
            placeholder="e.g. Work MacBook Pro"
            value={passkeyNameInput}
            onChange={(e) => setPasskeyNameInput(e.target.value)}
            autoFocus
          />
          <div className="flex justify-end gap-3 pt-2">
            <Button variant="secondary" onClick={() => setAddPasskeyOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={passkeySaving}>
              Create passkey
            </Button>
          </div>
        </form>
      </Modal>

      {/* Rename Passkey Modal */}
      <Modal
        open={Boolean(renamePasskeyTarget)}
        onClose={() => setRenamePasskeyTarget(null)}
        title="Rename passkey"
      >
        <form onSubmit={handleRenamePasskey} className="flex flex-col gap-4">
          <Input
            label="Passkey name"
            value={passkeyNameInput}
            onChange={(e) => setPasskeyNameInput(e.target.value)}
            autoFocus
          />
          <div className="flex justify-end gap-3 pt-2">
            <Button variant="secondary" onClick={() => setRenamePasskeyTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={passkeySaving}>
              Save
            </Button>
          </div>
        </form>
      </Modal>
    </AccountLayout>
  );
}

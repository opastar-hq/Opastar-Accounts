import React, { useEffect, useRef, useState } from 'react';
import { Camera, Mail, Phone, User } from 'lucide-react';
import { AccountLayout } from '../../layouts/AccountLayout';
import { Card } from '../../design/components/Card';
import { Avatar } from '../../design/components/Avatar';
import { Badge } from '../../design/components/Badge';
import { Button } from '../../design/components/Button';
import { ListRow } from '../../design/components/ListRow';
import { Modal } from '../../design/components/Modal';
import { Input } from '../../design/components/Input';
import { OtpInput } from '../../design/components/OtpInput';
import { Alert } from '../../design/components/Alert';
import { ReauthModal } from '../../design/components/ReauthModal';
import { Skeleton } from '../../design/components/Skeleton';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../design/components/Toast';
import { contentEn } from '../../content/content.en';
import { useBackend } from '../../lib/useBackend';
import { RESEND_COOLDOWN_SECONDS, useResendCooldown } from '../../lib/resendCooldown';
import { ServiceError } from '../../services/types';

export function ProfilePage() {
  const backend = useBackend();
  const { user, setSignedInUser } = useAuth();
  const { showToast } = useToast();
  const copy = contentEn.account.profile;
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [pageLoading, setPageLoading] = useState(true);
  const [nameModalOpen, setNameModalOpen] = useState(false);
  const [nameInput, setNameInput] = useState(user?.name ?? '');
  const [nameSaving, setNameSaving] = useState(false);
  const [nameError, setNameError] = useState('');

  // Email change + re-auth
  const [reauthForEmailOpen, setReauthForEmailOpen] = useState(false);
  const [emailModalOpen, setEmailModalOpen] = useState(false);
  const [emailStep, setEmailStep] = useState<'input' | 'verify'>('input');
  const [newEmail, setNewEmail] = useState('');
  const [emailError, setEmailError] = useState('');
  const [emailInfoNotice, setEmailInfoNotice] = useState('');
  const [emailSaving, setEmailSaving] = useState(false);
  const [emailResending, setEmailResending] = useState(false);
  const {
    isActive: emailCooldownActive,
    formattedTime: emailCooldownFormatted,
    startCooldown: startEmailCooldown,
    clearCooldown: clearEmailCooldown,
  } = useResendCooldown('email-change', newEmail);

  // Phone verification modal
  const [phoneModalOpen, setPhoneModalOpen] = useState(false);
  const [phoneStep, setPhoneStep] = useState<'input' | 'verify'>('input');
  const [phoneInput, setPhoneInput] = useState(user?.phone ?? '');
  const [phoneCode, setPhoneCode] = useState('');
  const [phoneError, setPhoneError] = useState('');
  const [phoneSaving, setPhoneSaving] = useState(false);

  useEffect(() => {
    let active = true;
    backend.users
      .getProfile()
      .then((profile) => {
        if (!active) return;
        setSignedInUser(profile);
        setNameInput(profile.name);
      })
      .finally(() => {
        if (active) setPageLoading(false);
      });
    return () => {
      active = false;
    };
  }, [backend, setSignedInUser]);

  const handleAvatarFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      if (typeof reader.result === 'string') {
        const updated = await backend.users.updateAvatar(reader.result);
        setSignedInUser(updated);
        showToast('Profile photo updated.', 'success');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleRemoveAvatar = async () => {
    const updated = await backend.users.updateAvatar(null);
    setSignedInUser(updated);
    showToast('Profile photo removed.', 'info');
  };

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    setNameError('');
    if (!nameInput.trim()) {
      setNameError('Display name cannot be empty.');
      return;
    }
    setNameSaving(true);
    try {
      const updated = await backend.users.updateDisplayName(nameInput);
      setSignedInUser(updated);
      setNameModalOpen(false);
      showToast('Display name updated.', 'success');
    } catch (err) {
      setNameError(err instanceof Error ? err.message : 'Unable to update name.');
    } finally {
      setNameSaving(false);
    }
  };

  const handleEmailRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setEmailError('');
    setEmailInfoNotice('');
    if (!newEmail.trim() || !newEmail.includes('@')) {
      setEmailError('Enter a valid email address.');
      return;
    }
    setEmailSaving(true);
    try {
      const result = await backend.verification.requestEmailChange(newEmail);
      setNewEmail(result.pendingEmail);
      startEmailCooldown(RESEND_COOLDOWN_SECONDS);
      setEmailStep('verify');
    } catch (err) {
      if (err instanceof ServiceError && err.code === 'REAUTH_REQUIRED') {
        setEmailModalOpen(false);
        setReauthForEmailOpen(true);
        return;
      }
      if (err instanceof ServiceError && err.code === 'RATE_LIMITED') {
        startEmailCooldown(err.retryAfterSeconds ?? RESEND_COOLDOWN_SECONDS);
      }
      setEmailError(err instanceof Error ? err.message : 'Unable to send verification link.');
    } finally {
      setEmailSaving(false);
    }
  };

  const handleResendEmailVerification = async () => {
    if (emailCooldownActive || emailResending || emailSaving) return;
    setEmailError('');
    setEmailInfoNotice('');
    setEmailResending(true);
    try {
      const result = await backend.verification.requestEmailChange(newEmail);
      setNewEmail(result.pendingEmail);
      startEmailCooldown(RESEND_COOLDOWN_SECONDS);
      setEmailInfoNotice(
        `A new verification link has been sent to ${result.pendingEmail}. Check your Spam or Junk folder if you do not see it.`
      );
    } catch (err) {
      if (err instanceof ServiceError && err.code === 'REAUTH_REQUIRED') {
        setEmailModalOpen(false);
        setReauthForEmailOpen(true);
        return;
      }
      if (err instanceof ServiceError && err.code === 'RATE_LIMITED') {
        startEmailCooldown(err.retryAfterSeconds ?? RESEND_COOLDOWN_SECONDS);
      }
      setEmailError(err instanceof Error ? err.message : 'Unable to resend verification email.');
    } finally {
      setEmailResending(false);
    }
  };

  const handleEmailVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setEmailError('');
    setEmailInfoNotice('');
    setEmailSaving(true);
    try {
      const updated = await backend.verification.confirmEmailChange(newEmail);
      clearEmailCooldown();
      setSignedInUser(updated);
      setEmailModalOpen(false);
      setEmailStep('input');
      setNewEmail('');
      showToast('Primary email updated and verified.', 'success');
    } catch (err) {
      if (err instanceof ServiceError && err.code === 'RATE_LIMITED') {
        startEmailCooldown(err.retryAfterSeconds ?? RESEND_COOLDOWN_SECONDS);
      }
      setEmailError(err instanceof Error ? err.message : 'Email verification is not complete yet.');
    } finally {
      setEmailSaving(false);
    }
  };

  const handlePhoneRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setPhoneError('');
    setPhoneSaving(true);
    try {
      await backend.verification.requestPhoneVerification(phoneInput);
      setPhoneStep('verify');
    } catch (err) {
      setPhoneError(err instanceof Error ? err.message : 'Enter a valid phone number.');
    } finally {
      setPhoneSaving(false);
    }
  };

  const handlePhoneVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setPhoneError('');
    setPhoneSaving(true);
    try {
      const updated = await backend.verification.confirmPhoneVerification(phoneInput, phoneCode);
      setSignedInUser(updated);
      setPhoneModalOpen(false);
      setPhoneStep('input');
      setPhoneCode('');
      showToast('Phone number verified.', 'success');
    } catch (err) {
      setPhoneError(err instanceof Error ? err.message : 'Invalid verification code.');
    } finally {
      setPhoneSaving(false);
    }
  };

  const handleRemovePhone = async () => {
    setPhoneSaving(true);
    try {
      const updated = await backend.verification.removePhone();
      setSignedInUser(updated);
      setPhoneModalOpen(false);
      setPhoneInput('');
      showToast('Phone number removed.', 'info');
    } finally {
      setPhoneSaving(false);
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

        <Card variant="surface" padding="lg">
          {pageLoading ? (
            <div className="flex flex-col gap-4">
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
            </div>
          ) : (
            <div style={{ borderColor: 'var(--color-border-subtle)' }} className="divide-y">
              {/* Avatar row */}
              <div className="flex flex-wrap items-center justify-between gap-4 py-4 first:pt-0">
                <div className="flex items-center gap-4 min-w-0">
                  <Avatar name={user?.name ?? 'Opastar'} src={user?.avatarUrl} size="lg" />
                  <div>
                    <p className="text-[15px] font-semibold">{copy.photoLabel}</p>
                    <p style={{ color: 'var(--color-text-secondary)' }} className="text-[14px]">
                      {copy.photoDescription}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleAvatarFile}
                    className="hidden"
                    aria-label="Upload profile photo"
                  />
                  <Button
                    variant="secondary"
                    size="sm"
                    leftIcon={<Camera className="h-3.5 w-3.5" />}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    {copy.uploadPhoto}
                  </Button>
                  {user?.avatarUrl && (
                    <Button variant="text" size="sm" onClick={handleRemoveAvatar}>
                      {copy.removePhoto}
                    </Button>
                  )}
                </div>
              </div>

              {/* Display Name */}
              <ListRow
                icon={<User className="h-4.5 w-4.5" />}
                title={copy.nameLabel}
                subtitle={user?.name}
                trailing={
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setNameInput(user?.name ?? '');
                      setNameError('');
                      setNameModalOpen(true);
                    }}
                  >
                    {copy.editAction}
                  </Button>
                }
              />

              {/* Primary Email */}
              <ListRow
                icon={<Mail className="h-4.5 w-4.5" />}
                title={copy.emailLabel}
                meta={
                  user?.emailVerified ? (
                    <Badge variant="success">{copy.emailVerified}</Badge>
                  ) : (
                    <Badge variant="warning">Pending verification</Badge>
                  )
                }
                subtitle={user?.email}
                trailing={
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setReauthForEmailOpen(true)}
                  >
                    {copy.editAction}
                  </Button>
                }
              />

              {/* Optional Phone */}
              <ListRow
                icon={<Phone className="h-4.5 w-4.5" />}
                title={copy.phoneLabel}
                meta={
                  user?.phone ? (
                    <Badge variant="success">Verified</Badge>
                  ) : null
                }
                subtitle={user?.phone ?? copy.phoneEmpty}
                trailing={
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setPhoneInput(user?.phone ?? '');
                      setPhoneStep('input');
                      setPhoneError('');
                      setPhoneCode('');
                      setPhoneModalOpen(true);
                    }}
                  >
                    {user?.phone ? copy.editAction : copy.addAction}
                  </Button>
                }
              />
            </div>
          )}
        </Card>
      </div>

      {/* Edit Name Modal */}
      <Modal
        open={nameModalOpen}
        onClose={() => setNameModalOpen(false)}
        title="Edit display name"
        description="This name appears across your Opastar Account and connected products like kespend."
      >
        <form onSubmit={handleSaveName} className="flex flex-col gap-4">
          <Input
            label="Full name"
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
            error={nameError}
            autoComplete="name"
            autoFocus
          />
          <div className="flex justify-end gap-3 pt-2">
            <Button variant="secondary" onClick={() => setNameModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={nameSaving}>
              Save name
            </Button>
          </div>
        </form>
      </Modal>

      {/* Re-auth before email change */}
      <ReauthModal
        open={reauthForEmailOpen}
        onClose={() => setReauthForEmailOpen(false)}
        title="Verify it is you"
        description="Changing your primary Opastar email requires confirming your current password."
        onVerified={() => {
          setReauthForEmailOpen(false);
          setEmailStep('input');
          setNewEmail('');
          setEmailError('');
          setEmailInfoNotice('');
          setEmailModalOpen(true);
        }}
      />

      {/* Email Change + Link Verification Modal */}
      <Modal
        open={emailModalOpen}
        onClose={() => setEmailModalOpen(false)}
        title={emailStep === 'input' ? 'Change primary email' : 'Verification email sent'}
        description={
          emailStep === 'input'
            ? 'We will send a verification link to your new email address before updating your account.'
            : `Follow the link sent to ${newEmail.trim().toLowerCase()} to confirm your new address.`
        }
      >
        {emailStep === 'input' ? (
          <form onSubmit={handleEmailRequest} className="flex flex-col gap-4">
            {emailError && <Alert variant="error">{emailError}</Alert>}
            <Input
              type="email"
              label="New email address"
              placeholder="name@example.com"
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              autoComplete="email"
              autoFocus
            />
            <div className="flex justify-end gap-3 pt-2">
              <Button variant="secondary" onClick={() => setEmailModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" loading={emailSaving}>
                Send verification link
              </Button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleEmailVerify} className="flex flex-col gap-4">
            {emailError && <Alert variant="error">{emailError}</Alert>}
            {emailInfoNotice && <Alert variant="info">{emailInfoNotice}</Alert>}

            <div
              style={{
                backgroundColor: 'var(--color-surface-2)',
                borderColor: 'var(--color-card-border)',
              }}
              className="rounded-[14px] border p-4 text-[14px] leading-[1.55] flex flex-col gap-2"
            >
              <p className="font-semibold">Check your inbox</p>
              <p style={{ color: 'var(--color-text-secondary)' }}>
                Open the verification email sent to{' '}
                <strong style={{ color: 'var(--color-text)' }} className="break-all">
                  {newEmail.trim().toLowerCase()}
                </strong>{' '}
                and click the confirmation link inside, then click <strong>Confirm email</strong> below.
              </p>
              <p style={{ color: 'var(--color-text-secondary)' }} className="text-[13px]">
                If you do not see it within a couple of minutes, check your Spam or Junk folder.
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <button
                type="button"
                disabled={emailCooldownActive || emailResending || emailSaving}
                onClick={handleResendEmailVerification}
                style={{
                  color:
                    emailCooldownActive || emailResending
                      ? 'var(--color-text-secondary)'
                      : 'var(--color-link)',
                }}
                className="text-[14px] font-semibold hover:underline cursor-pointer disabled:cursor-not-allowed"
              >
                {emailResending
                  ? 'Sending verification email...'
                  : emailCooldownActive
                    ? `Resend verification email in ${emailCooldownFormatted}`
                    : 'Resend verification email'}
              </button>

              <div className="flex items-center gap-3">
                <Button
                  variant="secondary"
                  disabled={emailSaving || emailResending}
                  onClick={() => {
                    setEmailError('');
                    setEmailInfoNotice('');
                    setEmailStep('input');
                  }}
                >
                  Back
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  disabled={emailResending}
                  loading={emailSaving}
                >
                  Confirm email
                </Button>
              </div>
            </div>
          </form>
        )}
      </Modal>

      {/* Phone Modal */}
      <Modal
        open={phoneModalOpen}
        onClose={() => setPhoneModalOpen(false)}
        title={phoneStep === 'input' ? 'Recovery phone number' : 'Verify phone number'}
        description={
          phoneStep === 'input'
            ? 'Optional phone number used only for account recovery notifications.'
            : `Enter the 6-digit SMS code sent to ${phoneInput}.`
        }
      >
        {phoneStep === 'input' ? (
          <form onSubmit={handlePhoneRequest} className="flex flex-col gap-4">
            {phoneError && <Alert variant="error">{phoneError}</Alert>}
            <Input
              type="tel"
              label="Phone number"
              placeholder="+1 (415) 555-0194"
              value={phoneInput}
              onChange={(e) => setPhoneInput(e.target.value)}
              autoComplete="tel"
              autoFocus
            />
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              {user?.phone ? (
                <Button variant="danger" size="sm" onClick={handleRemovePhone} loading={phoneSaving}>
                  Remove phone
                </Button>
              ) : (
                <span />
              )}
              <div className="flex gap-3">
                <Button variant="secondary" onClick={() => setPhoneModalOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" variant="primary" loading={phoneSaving}>
                  Send SMS code
                </Button>
              </div>
            </div>
          </form>
        ) : (
          <form onSubmit={handlePhoneVerify} className="flex flex-col gap-4">
            {phoneError && <Alert variant="error">{phoneError}</Alert>}
            <OtpInput label="SMS code" value={phoneCode} onChange={setPhoneCode} autoFocus />
            <div className="flex justify-end gap-3 pt-2">
              <Button variant="secondary" onClick={() => setPhoneStep('input')}>
                Back
              </Button>
              <Button type="submit" variant="primary" loading={phoneSaving}>
                Verify phone
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </AccountLayout>
  );
}

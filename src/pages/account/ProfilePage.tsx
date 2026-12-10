import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AtSign, Camera, Mail, Phone, User } from 'lucide-react';
import { AccountLayout } from '../../layouts/AccountLayout';
import { Card } from '../../design/components/Card';
import { Avatar } from '../../design/components/Avatar';
import { Badge } from '../../design/components/Badge';
import { Button } from '../../design/components/Button';
import { ListRow } from '../../design/components/ListRow';
import { Modal } from '../../design/components/Modal';
import { Input } from '../../design/components/Input';
import { Alert } from '../../design/components/Alert';
import { ReauthModal } from '../../design/components/ReauthModal';
import { Skeleton } from '../../design/components/Skeleton';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../design/components/Toast';
import { contentEn } from '../../content/content.en';
import { useBackend } from '../../lib/useBackend';
import { RESEND_COOLDOWN_SECONDS, useResendCooldown } from '../../lib/resendCooldown';
import { ServiceError } from '../../services/types';

async function compactImageToDataUri(file: File): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Selected file could not be loaded as an image.'));
      el.src = objectUrl;
    });

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Image processing is not supported in this browser.');
    }

    for (const size of [48, 32, 24]) {
      canvas.width = size;
      canvas.height = size;
      ctx.clearRect(0, 0, size, size);
      const minSide = Math.min(img.naturalWidth || size, img.naturalHeight || size);
      const sx = Math.max(0, ((img.naturalWidth || size) - minSide) / 2);
      const sy = Math.max(0, ((img.naturalHeight || size) - minSide) / 2);
      ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);

      for (const quality of [0.75, 0.55, 0.35]) {
        const webp = canvas.toDataURL('image/webp', quality);
        if (webp.startsWith('data:image/webp;base64,') && webp.length <= 512) {
          return webp;
        }
        const jpeg = canvas.toDataURL('image/jpeg', quality);
        if (jpeg.startsWith('data:image/jpeg;base64,') && jpeg.length <= 512) {
          return jpeg;
        }
      }
    }

    throw new Error(
      'This image is too detailed to store inline (512-character limit). Enter a hosted HTTPS image URL instead.'
    );
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function ProfilePage() {
  const backend = useBackend();
  const { user, setSignedInUser } = useAuth();
  const { showToast } = useToast();
  const copy = contentEn.account.profile;
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [pageLoading, setPageLoading] = useState(true);
  const [pageError, setPageError] = useState('');

  // Photo modal
  const [photoModalOpen, setPhotoModalOpen] = useState(false);
  const [photoUrlInput, setPhotoUrlInput] = useState('');
  const [photoSaving, setPhotoSaving] = useState(false);
  const [photoError, setPhotoError] = useState('');

  // Name modal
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

  const loadProfile = useCallback(async () => {
    setPageLoading(true);
    setPageError('');
    try {
      const profile = await backend.users.getProfile();
      setSignedInUser(profile);
      setNameInput(profile.name);
    } catch (err) {
      setPageError(err instanceof Error ? err.message : 'Unable to load profile.');
    } finally {
      setPageLoading(false);
    }
  }, [backend, setSignedInUser]);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  const handleAvatarFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPhotoError('');
    setPhotoSaving(true);
    try {
      const compactDataUri = await compactImageToDataUri(file);
      const updated = await backend.users.updateAvatar(compactDataUri);
      setSignedInUser(updated);
      setPhotoModalOpen(false);
      showToast('Profile photo updated.', 'success');
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : 'Unable to update profile photo.');
    } finally {
      setPhotoSaving(false);
    }
  };

  const handleSavePhotoUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    setPhotoError('');
    const trimmed = photoUrlInput.trim();
    if (!trimmed) {
      setPhotoError('Enter an HTTPS image URL or upload an image file.');
      return;
    }
    if (!/^https:\/\//i.test(trimmed)) {
      setPhotoError('Photo URL must begin with https://.');
      return;
    }
    if (trimmed.length > 512) {
      setPhotoError('Photo URL must be 512 characters or fewer.');
      return;
    }

    setPhotoSaving(true);
    try {
      const updated = await backend.users.updateAvatar(trimmed);
      setSignedInUser(updated);
      setPhotoModalOpen(false);
      showToast('Profile photo updated.', 'success');
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : 'Unable to update profile photo.');
    } finally {
      setPhotoSaving(false);
    }
  };

  const handleRemoveAvatar = async () => {
    if (photoSaving) return;
    setPhotoSaving(true);
    try {
      const updated = await backend.users.updateAvatar(null);
      setSignedInUser(updated);
      setPhotoModalOpen(false);
      showToast('Profile photo removed.', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to remove profile photo.', 'error');
    } finally {
      setPhotoSaving(false);
    }
  };

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (nameSaving) return;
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
    if (emailSaving) return;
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
    if (emailSaving) return;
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

  return (
    <AccountLayout>
      <div className="flex flex-col gap-6">
        <div>
          <h1 className="type-h2 text-[28px] sm:text-[32px]">{copy.title}</h1>
          <p style={{ color: 'var(--color-text-secondary)' }} className="text-[15px] mt-1">
            {copy.subtitle}
          </p>
        </div>

        {pageError && (
          <Alert variant="error" title="Could not load personal info">
            <div className="flex flex-wrap items-center justify-between gap-3 mt-1">
              <span>{pageError}</span>
              <Button variant="secondary" size="sm" onClick={() => void loadProfile()}>
                Retry
              </Button>
            </div>
          </Alert>
        )}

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
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 py-4 first:pt-0">
                <div className="flex items-center gap-4 min-w-0">
                  <Avatar name={user?.name ?? 'Opastar'} src={user?.avatarUrl} size="lg" />
                  <div className="min-w-0">
                    <p className="text-[15px] font-semibold">{copy.photoLabel}</p>
                    <p style={{ color: 'var(--color-text-secondary)' }} className="text-[14px] break-words">
                      {copy.photoDescription}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <Button
                    variant="secondary"
                    size="sm"
                    leftIcon={<Camera className="h-3.5 w-3.5" />}
                    onClick={() => {
                      setPhotoError('');
                      setPhotoUrlInput(
                        user?.avatarUrl && /^https:\/\//i.test(user.avatarUrl) ? user.avatarUrl : ''
                      );
                      setPhotoModalOpen(true);
                    }}
                  >
                    {copy.uploadPhoto}
                  </Button>
                  {user?.avatarUrl && (
                    <Button
                      variant="text"
                      size="sm"
                      disabled={photoSaving}
                      onClick={() => void handleRemoveAvatar()}
                    >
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

              {/* Opastar Email & Username */}
              {(user?.username || user?.opastarEmail) && (
                <ListRow
                  icon={<AtSign className="h-4.5 w-4.5" />}
                  title="Opastar email"
                  meta={user.username ? <Badge variant="neutral">@{user.username}</Badge> : <Badge variant="neutral">Account ID</Badge>}
                  subtitle={user.opastarEmail || `@${user.username}`}
                />
              )}

              {/* Primary / Recovery Email */}
              <ListRow
                icon={<Mail className="h-4.5 w-4.5" />}
                title={
                  user?.opastarEmail && user.email !== user.opastarEmail
                    ? 'Primary & recovery email'
                    : copy.emailLabel
                }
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

              {/* Show phone only if already recorded on the account */}
              {user?.phone && (
                <ListRow
                  icon={<Phone className="h-4.5 w-4.5" />}
                  title={copy.phoneLabel}
                  meta={<Badge variant="success">Verified</Badge>}
                  subtitle={user.phone}
                />
              )}
            </div>
          )}
        </Card>
      </div>

      {/* Edit Photo Modal */}
      <Modal
        open={photoModalOpen}
        onClose={() => !photoSaving && setPhotoModalOpen(false)}
        title="Change profile photo"
        description="Use a hosted HTTPS image URL or upload a compact image from your device."
      >
        <div className="flex flex-col gap-4">
          {photoError && <Alert variant="error">{photoError}</Alert>}

          <div className="flex items-center gap-4">
            <Avatar name={user?.name ?? 'Opastar'} src={user?.avatarUrl} size="lg" />
            <div className="flex flex-col gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleAvatarFile}
                className="hidden"
                aria-label="Upload profile photo"
              />
              <Button
                variant="secondary"
                size="sm"
                loading={photoSaving}
                leftIcon={<Camera className="h-3.5 w-3.5" />}
                onClick={() => fileInputRef.current?.click()}
              >
                Upload image file
              </Button>
              <p style={{ color: 'var(--color-text-secondary)' }} className="text-[12px]">
                Automatically resized for compact avatar storage.
              </p>
            </div>
          </div>

          <form onSubmit={handleSavePhotoUrl} className="flex flex-col gap-4 border-t pt-4" style={{ borderColor: 'var(--color-border-subtle)' }}>
            <Input
              type="url"
              label="Or paste an HTTPS image URL"
              placeholder="https://example.com/avatar.png"
              value={photoUrlInput}
              disabled={photoSaving}
              onChange={(e) => {
                setPhotoUrlInput(e.target.value);
                if (photoError) setPhotoError('');
              }}
            />
            <div className="flex flex-wrap-reverse justify-end gap-3">
              <Button
                variant="secondary"
                disabled={photoSaving}
                onClick={() => setPhotoModalOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" variant="primary" loading={photoSaving}>
                Save photo URL
              </Button>
            </div>
          </form>
        </div>
      </Modal>

      {/* Edit Name Modal */}
      <Modal
        open={nameModalOpen}
        onClose={() => !nameSaving && setNameModalOpen(false)}
        title="Edit display name"
        description="This name appears across your Opastar Account and connected apps."
      >
        <form onSubmit={handleSaveName} className="flex flex-col gap-4">
          <Input
            label="Full name"
            value={nameInput}
            onChange={(e) => {
              setNameInput(e.target.value);
              if (nameError) setNameError('');
            }}
            error={nameError}
            autoComplete="name"
            autoFocus
          />
          <div className="flex flex-wrap-reverse justify-end gap-3 pt-2">
            <Button variant="secondary" disabled={nameSaving} onClick={() => setNameModalOpen(false)}>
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
        onClose={() => !emailSaving && setEmailModalOpen(false)}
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
              onChange={(e) => {
                setNewEmail(e.target.value);
                if (emailError) setEmailError('');
              }}
              autoComplete="email"
              autoFocus
            />
            <div className="flex flex-wrap-reverse justify-end gap-3 pt-2">
              <Button variant="secondary" disabled={emailSaving} onClick={() => setEmailModalOpen(false)}>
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
                className="inline-flex min-h-[44px] items-center text-[14px] font-semibold hover:underline cursor-pointer disabled:cursor-not-allowed"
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
    </AccountLayout>
  );
}

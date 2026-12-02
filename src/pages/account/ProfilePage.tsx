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
import { profileService } from '../../services/profileService';

export function ProfilePage() {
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
  const [emailCode, setEmailCode] = useState('');
  const [emailError, setEmailError] = useState('');
  const [emailSaving, setEmailSaving] = useState(false);

  // Phone verification modal
  const [phoneModalOpen, setPhoneModalOpen] = useState(false);
  const [phoneStep, setPhoneStep] = useState<'input' | 'verify'>('input');
  const [phoneInput, setPhoneInput] = useState(user?.phone ?? '');
  const [phoneCode, setPhoneCode] = useState('');
  const [phoneError, setPhoneError] = useState('');
  const [phoneSaving, setPhoneSaving] = useState(false);

  useEffect(() => {
    let active = true;
    profileService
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
  }, [setSignedInUser]);

  const handleAvatarFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      if (typeof reader.result === 'string') {
        const updated = await profileService.updateAvatar(reader.result);
        setSignedInUser(updated);
        showToast('Profile photo updated.', 'success');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleRemoveAvatar = async () => {
    const updated = await profileService.updateAvatar(null);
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
      const updated = await profileService.updateDisplayName(nameInput);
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
    if (!newEmail.trim() || !newEmail.includes('@')) {
      setEmailError('Enter a valid email address.');
      return;
    }
    setEmailSaving(true);
    try {
      await profileService.requestEmailChange(newEmail);
      setEmailStep('verify');
    } catch (err) {
      setEmailError(err instanceof Error ? err.message : 'Unable to send verification code.');
    } finally {
      setEmailSaving(false);
    }
  };

  const handleEmailVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setEmailError('');
    setEmailSaving(true);
    try {
      const updated = await profileService.confirmEmailChange(emailCode);
      setSignedInUser(updated);
      setEmailModalOpen(false);
      setEmailStep('input');
      setNewEmail('');
      setEmailCode('');
      showToast('Primary email updated and verified.', 'success');
    } catch (err) {
      setEmailError(err instanceof Error ? err.message : 'Invalid verification code.');
    } finally {
      setEmailSaving(false);
    }
  };

  const handlePhoneRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setPhoneError('');
    setPhoneSaving(true);
    try {
      await profileService.requestPhoneVerification(phoneInput);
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
      const updated = await profileService.confirmPhoneVerification(phoneInput, phoneCode);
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
      const updated = await profileService.removePhone();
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
          setEmailCode('');
          setEmailError('');
          setEmailModalOpen(true);
        }}
      />

      {/* Email Change + Re-verification Modal */}
      <Modal
        open={emailModalOpen}
        onClose={() => setEmailModalOpen(false)}
        title={emailStep === 'input' ? 'Change primary email' : 'Verify your new email'}
        description={
          emailStep === 'input'
            ? 'We will send a 6-digit verification code to your new email address before applying the change.'
            : `Enter the 6-digit code sent to ${newEmail}.`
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
                Send code
              </Button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleEmailVerify} className="flex flex-col gap-4">
            {emailError && <Alert variant="error">{emailError}</Alert>}
            <OtpInput label="Verification code" value={emailCode} onChange={setEmailCode} autoFocus />
            <div className="flex justify-end gap-3 pt-2">
              <Button variant="secondary" onClick={() => setEmailStep('input')}>
                Back
              </Button>
              <Button type="submit" variant="primary" loading={emailSaving}>
                Confirm email
              </Button>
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

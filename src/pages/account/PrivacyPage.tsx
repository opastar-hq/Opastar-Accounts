import React, { useEffect, useState } from 'react';
import { AlertTriangle, Download, FileArchive, Trash2 } from 'lucide-react';
import { AccountLayout } from '../../layouts/AccountLayout';
import { Card } from '../../design/components/Card';
import { Badge } from '../../design/components/Badge';
import { Button } from '../../design/components/Button';
import { Modal } from '../../design/components/Modal';
import { Input } from '../../design/components/Input';
import { PasswordInput } from '../../design/components/PasswordInput';
import { Alert } from '../../design/components/Alert';
import { Skeleton } from '../../design/components/Skeleton';
import { useToast } from '../../design/components/Toast';
import { contentEn } from '../../content/content.en';
import { useBackend } from '../../lib/useBackend';
import { AccountDeletionState, DataExportState } from '../../services/types';

export function PrivacyPage() {
  const backend = useBackend();
  const { showToast } = useToast();
  const copy = contentEn.account.privacy;

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [dataExport, setDataExport] = useState<DataExportState>({
    status: 'idle',
    requestedAt: null,
    fileSizeLabel: null,
  });
  const [deletion, setDeletion] = useState<AccountDeletionState>({
    scheduled: false,
    graceEndsAt: null,
  });
  const [exportLoading, setExportLoading] = useState(false);

  // 3-step account deletion modal
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteStep, setDeleteStep] = useState<1 | 2 | 3>(1);
  const [passwordInput, setPasswordInput] = useState('');
  const [confirmWord, setConfirmWord] = useState('');
  const [deleteError, setDeleteError] = useState('');
  const [deleteBusy, setDeleteBusy] = useState(false);

  const loadPrivacy = React.useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const res = await backend.preferences.getPrivacyState();
      setDataExport(res.dataExport);
      setDeletion(res.deletion);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Unable to load privacy settings.'
      );
    } finally {
      setLoading(false);
    }
  }, [backend]);

  useEffect(() => {
    void loadPrivacy();
  }, [loadPrivacy]);

  const handleRequestExport = async () => {
    setExportLoading(true);
    try {
      const ready = await backend.preferences.requestDataExport();
      setDataExport(ready);
      showToast('Your Opastar data archive is ready to download.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to prepare archive.', 'error');
    } finally {
      setExportLoading(false);
    }
  };

  const handleDownloadArchive = async () => {
    setExportLoading(true);
    try {
      const payload = await backend.preferences.downloadDataExport();
      const blob = new Blob([payload], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'opastar-account-export.json';
      a.click();
      URL.revokeObjectURL(url);
      showToast('Archive downloaded.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to download archive.', 'error');
    } finally {
      setExportLoading(false);
    }
  };

  const openDeleteFlow = () => {
    setDeleteStep(1);
    setPasswordInput('');
    setConfirmWord('');
    setDeleteError('');
    setDeleteOpen(true);
  };

  const handleVerifyPasswordStep = async (e: React.FormEvent) => {
    e.preventDefault();
    setDeleteError('');
    if (!passwordInput.trim()) {
      setDeleteError('Enter your current password to continue.');
      return;
    }
    setDeleteBusy(true);
    try {
      await backend.auth.reauthenticate(passwordInput);
      setDeleteStep(3);
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Password verification failed.');
    } finally {
      setDeleteBusy(false);
    }
  };

  const handleConfirmDeletion = async (e: React.FormEvent) => {
    e.preventDefault();
    setDeleteError('');
    if (confirmWord.trim() !== 'DELETE') {
      setDeleteError('Type DELETE in uppercase to confirm.');
      return;
    }
    setDeleteBusy(true);
    try {
      const updated = await backend.preferences.scheduleAccountDeletion();
      setDeletion(updated);
      setDeleteOpen(false);
      showToast('Account deletion scheduled with a 30-day grace period.', 'info');
    } catch (err) {
      setDeleteError(
        err instanceof Error ? err.message : 'Unable to schedule account deletion.'
      );
    } finally {
      setDeleteBusy(false);
    }
  };

  const handleCancelDeletion = async () => {
    setDeleteBusy(true);
    try {
      const updated = await backend.preferences.cancelAccountDeletion();
      setDeletion(updated);
      showToast('Account deletion cancelled.', 'success');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Unable to cancel scheduled deletion.',
        'error'
      );
    } finally {
      setDeleteBusy(false);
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
          <Alert variant="error" title="Could not load privacy settings">
            <div className="flex flex-wrap items-center justify-between gap-3 mt-1">
              <span>{loadError}</span>
              <Button variant="secondary" size="sm" onClick={() => void loadPrivacy()}>
                Retry
              </Button>
            </div>
          </Alert>
        )}

        {loading ? (
          <div className="flex flex-col gap-4">
            <Skeleton className="h-36 w-full" rounded="lg" />
            <Skeleton className="h-36 w-full" rounded="lg" />
          </div>
        ) : (
          <>
            {/* Data Export Card */}
            <Card variant="surface" padding="lg">
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
                <div className="flex items-start gap-3.5 min-w-0 flex-1">
                  <span
                    style={{
                      backgroundColor: 'var(--color-accent-tint)',
                      color: 'var(--color-link)',
                    }}
                    className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px]"
                  >
                    <FileArchive className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="type-h3 text-[19px]">{copy.exportTitle}</h2>
                      {dataExport.status === 'ready' && dataExport.fileSizeLabel && (
                        <Badge variant="success">Ready · {dataExport.fileSizeLabel}</Badge>
                      )}
                    </div>
                    <p
                      style={{ color: 'var(--color-text-secondary)' }}
                      className="text-[14px] leading-[1.5] mt-1 break-words"
                    >
                      {copy.exportBody}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto sm:justify-end shrink-0">
                  {dataExport.status === 'ready' ? (
                    <Button
                      variant="primary"
                      size="sm"
                      loading={exportLoading}
                      leftIcon={<Download className="h-4 w-4" />}
                      onClick={handleDownloadArchive}
                    >
                      {copy.exportReadyButton}
                    </Button>
                  ) : (
                    <Button
                      variant="secondary"
                      size="sm"
                      loading={exportLoading}
                      onClick={handleRequestExport}
                    >
                      {copy.exportButton}
                    </Button>
                  )}
                </div>
              </div>
            </Card>

            {/* Account Deletion Card */}
            <Card variant="surface" padding="lg">
              {deletion.scheduled && (
                <Alert variant="warning" title="Account deletion scheduled" className="mb-4">
                  Your Opastar Account is scheduled for permanent deletion on{' '}
                  <span className="font-semibold">{deletion.graceEndsAt}</span>. You can cancel
                  anytime during the 30-day grace period.
                </Alert>
              )}

              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
                <div className="flex items-start gap-3.5 min-w-0 flex-1">
                  <span
                    style={{
                      backgroundColor: 'var(--color-error-tint)',
                      color: 'var(--color-error)',
                    }}
                    className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px]"
                  >
                    <Trash2 className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <h2 className="type-h3 text-[19px]">{copy.deleteTitle}</h2>
                    <p
                      style={{ color: 'var(--color-text-secondary)' }}
                      className="text-[14px] leading-[1.5] mt-1 break-words"
                    >
                      {copy.deleteBody}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto sm:justify-end shrink-0">
                  {deletion.scheduled ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      loading={deleteBusy}
                      onClick={handleCancelDeletion}
                    >
                      Cancel deletion
                    </Button>
                  ) : (
                    <Button variant="danger" size="sm" onClick={openDeleteFlow}>
                      {copy.deleteButton}
                    </Button>
                  )}
                </div>
              </div>
            </Card>
          </>
        )}
      </div>

      {/* 3-Step Deletion Modal */}
      <Modal
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title={
          deleteStep === 1
            ? 'Delete your Opastar Account'
            : deleteStep === 2
            ? 'Confirm your password'
            : 'Final confirmation'
        }
        description={
          deleteStep === 1
            ? 'Step 1 of 3 · Review what happens when you close your account.'
            : deleteStep === 2
            ? 'Step 2 of 3 · Re-enter your current password before proceeding.'
            : 'Step 3 of 3 · Type DELETE to schedule account closure.'
        }
      >
        {deleteStep === 1 && (
          <div className="flex flex-col gap-4">
            <Alert variant="warning" title="30-day grace period">
              Your account is deactivated immediately and permanently deleted after 30 days. Signing
              in before then cancels the deletion.
            </Alert>
            <ul
              style={{ color: 'var(--color-text-secondary)' }}
              className="flex flex-col gap-2 text-[14px] leading-[1.5] list-disc pl-5"
            >
              <li>You will lose access to your Opastar Account and all connected apps.</li>
              <li>Your two-step backup codes, connected app tokens, and active device sessions will be revoked.</li>
              <li>Download your data archive beforehand if you wish to keep a copy.</li>
            </ul>
            <div className="flex justify-end gap-3 pt-2">
              <Button variant="secondary" onClick={() => setDeleteOpen(false)}>
                Cancel
              </Button>
              <Button variant="danger" onClick={() => setDeleteStep(2)}>
                Continue
              </Button>
            </div>
          </div>
        )}

        {deleteStep === 2 && (
          <form onSubmit={handleVerifyPasswordStep} className="flex flex-col gap-4">
            {deleteError && <Alert variant="error">{deleteError}</Alert>}
            <PasswordInput
              label="Current password"
              autoComplete="current-password"
              value={passwordInput}
              onChange={(e) => setPasswordInput(e.target.value)}
              autoFocus
            />
            <div className="flex justify-end gap-3 pt-2">
              <Button variant="secondary" onClick={() => setDeleteStep(1)}>
                Back
              </Button>
              <Button type="submit" variant="primary" loading={deleteBusy}>
                Verify password
              </Button>
            </div>
          </form>
        )}

        {deleteStep === 3 && (
          <form onSubmit={handleConfirmDeletion} className="flex flex-col gap-4">
            {deleteError && <Alert variant="error">{deleteError}</Alert>}
            <div
              style={{
                backgroundColor: 'var(--color-error-tint)',
                color: 'var(--color-error)',
              }}
              className="flex items-start gap-2.5 rounded-[12px] p-3 text-[13px]"
            >
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>
                Type <strong>DELETE</strong> below to schedule your Opastar Account for permanent
                deletion after the 30-day grace period.
              </span>
            </div>
            <Input
              label="Confirmation"
              placeholder="DELETE"
              value={confirmWord}
              onChange={(e) => setConfirmWord(e.target.value)}
              autoFocus
            />
            <div className="flex justify-end gap-3 pt-2">
              <Button variant="secondary" onClick={() => setDeleteOpen(false)}>
                Keep account
              </Button>
              <Button type="submit" variant="danger" loading={deleteBusy}>
                Delete my account
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </AccountLayout>
  );
}

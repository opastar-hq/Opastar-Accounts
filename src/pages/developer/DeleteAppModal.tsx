import React, { useEffect, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Modal } from '../../design/components/Modal';
import { Alert } from '../../design/components/Alert';
import { Input } from '../../design/components/Input';
import { Button } from '../../design/components/Button';
import { ReauthModal } from '../../design/components/ReauthModal';
import { useToast } from '../../design/components/Toast';
import { developerClient, DeveloperApiError } from '../../services/developerClient';

interface DeleteAppTarget {
  clientId: string;
  name: string;
  domain: string;
}

interface DeleteAppModalProps {
  target: DeleteAppTarget | null;
  onClose: () => void;
  onDeleted: (deletedClientId: string) => void | Promise<void>;
}

export function DeleteAppModal({ target, onClose, onDeleted }: DeleteAppModalProps) {
  const { showToast } = useToast();
  const [confirmClientId, setConfirmClientId] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState('');
  const [reauthOpen, setReauthOpen] = useState(false);

  useEffect(() => {
    if (target) {
      setConfirmClientId('');
      setError('');
    }
  }, [target]);

  const performDelete = async () => {
    if (!target) return;
    if (confirmClientId.trim() !== target.clientId) {
      setError(`Type "${target.clientId}" exactly to confirm permanent deletion.`);
      return;
    }

    try {
      setDeleting(true);
      setError('');
      await developerClient.deleteApp(target.clientId);
      showToast(`Deleted application "${target.name}".`, 'info');
      const deletedId = target.clientId;
      onClose();
      await onDeleted(deletedId);
    } catch (err) {
      if (err instanceof DeveloperApiError && err.code === 'REAUTH_REQUIRED') {
        setReauthOpen(true);
        return;
      }
      setError(err instanceof Error ? err.message : 'Failed to delete application.');
    } finally {
      setDeleting(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void performDelete();
  };

  return (
    <>
      <Modal
        open={Boolean(target) && !reauthOpen}
        onClose={() => !deleting && onClose()}
        title="Delete application permanently"
        description={
          target ? `${target.name} (${target.domain})` : undefined
        }
        footer={
          <>
            <Button
              variant="secondary"
              size="sm"
              onClick={onClose}
              disabled={deleting}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="delete-oauth-app-form"
              variant="danger"
              size="sm"
              loading={deleting}
              disabled={!target || confirmClientId.trim() !== target.clientId}
            >
              Delete permanently
            </Button>
          </>
        }
      >
        {target && (
          <form id="delete-oauth-app-form" onSubmit={handleSubmit} className="flex flex-col gap-4">
            <Alert variant="error" title="Irreversible action">
              Deleting{' '}
              <code className="font-mono font-semibold">{target.clientId}</code>{' '}
              permanently removes this OAuth application, deletes all client secrets, revokes active
              authorization codes and refresh tokens, and disconnects all user sessions/consents for
              this app.
            </Alert>

            {error && <Alert variant="error">{error}</Alert>}

            <div
              style={{
                backgroundColor: 'var(--color-error-tint)',
                color: 'var(--color-error)',
              }}
              className="flex items-start gap-2.5 rounded-[12px] p-3 text-[13px] leading-[1.45]"
            >
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>
                Type{' '}
                <code className="font-mono font-bold select-all">{target.clientId}</code>{' '}
                below to confirm permanent deletion.
              </span>
            </div>

            <Input
              label="Confirm client ID"
              placeholder={target.clientId}
              value={confirmClientId}
              onChange={(e) => {
                setConfirmClientId(e.target.value);
                if (error) setError('');
              }}
              autoFocus
            />
          </form>
        )}
      </Modal>

      <ReauthModal
        open={reauthOpen}
        onClose={() => setReauthOpen(false)}
        onVerified={() => {
          setReauthOpen(false);
          void performDelete();
        }}
        title="Verify password to delete app"
        description="Deleting an OAuth application requires recent authentication within the last 15 minutes."
      />
    </>
  );
}

import React, { useState } from 'react';
import { Modal } from './Modal';
import { PasswordInput } from './PasswordInput';
import { Button } from './Button';
import { Alert } from './Alert';
import { useBackend } from '../../lib/useBackend';
import { ServiceError } from '../../services/types';

interface ReauthModalProps {
  open: boolean;
  onClose: () => void;
  onVerified: () => void;
  title?: string;
  description?: string;
}

export function ReauthModal({
  open,
  onClose,
  onVerified,
  title = 'Confirm your password',
  description = 'For your security, please verify your current password before making this change.',
}: ReauthModalProps) {
  const backend = useBackend();
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleClose = () => {
    setPassword('');
    setError('');
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password.trim()) {
      setError('Enter your current password.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      await backend.auth.reauthenticate(password);
      setPassword('');
      onVerified();
    } catch (err) {
      if (err instanceof ServiceError) {
        setError(err.message);
      } else {
        setError('Could not verify your password. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal open={open} onClose={handleClose} title={title} description={description}>
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        {error && <Alert variant="error">{error}</Alert>}
        <PasswordInput
          label="Current password"
          placeholder="Enter your password"
          autoComplete="current-password"
          autoFocus
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <div className="flex items-center justify-end gap-3 pt-2">
          <Button variant="secondary" onClick={handleClose} disabled={loading}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" loading={loading}>
            Continue
          </Button>
        </div>
      </form>
    </Modal>
  );
}

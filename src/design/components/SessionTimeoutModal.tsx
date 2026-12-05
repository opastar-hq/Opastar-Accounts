import React, { useEffect, useState } from 'react';
import { Modal } from './Modal';
import { Button } from './Button';
import { useAuth } from '../../context/AuthContext';

export function SessionTimeoutModal() {
  const { sessionWarningOpen, setSessionWarningOpen, signingOut, signOut } = useAuth();
  const [secondsLeft, setSecondsLeft] = useState(60);

  useEffect(() => {
    if (!sessionWarningOpen) {
      setSecondsLeft(60);
      return;
    }

    const interval = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(interval);
          void signOut({ reason: 'timeout' });
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => window.clearInterval(interval);
  }, [sessionWarningOpen, signOut]);

  const handleStaySignedIn = () => {
    if (signingOut) return;
    setSessionWarningOpen(false);
  };

  const handleSignOutNow = async () => {
    if (signingOut) return;
    await signOut({ reason: 'user' });
  };

  return (
    <Modal
      open={sessionWarningOpen}
      onClose={handleStaySignedIn}
      closeOnBack={false}
      title="Your session is about to expire"
      description="For your protection, inactive Opastar Account sessions sign out automatically."
    >
      <div className="flex flex-col gap-5">
        <p style={{ color: 'var(--color-text-secondary)' }} className="text-[15px] leading-[1.5]">
          You will be signed out in{' '}
          <span style={{ color: 'var(--color-text)' }} className="font-semibold tabular-nums">
            {secondsLeft}s
          </span>{' '}
          unless you choose to stay signed in.
        </p>

        <div className="flex flex-wrap items-center justify-end gap-3">
          <Button variant="secondary" onClick={handleSignOutNow} loading={signingOut}>
            Sign out
          </Button>
          <Button variant="primary" onClick={handleStaySignedIn} disabled={signingOut}>
            Stay signed in
          </Button>
        </div>
      </div>
    </Modal>
  );
}

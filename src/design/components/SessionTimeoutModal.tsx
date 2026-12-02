import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Modal } from './Modal';
import { Button } from './Button';
import { useAuth } from '../../context/AuthContext';

export function SessionTimeoutModal() {
  const { sessionWarningOpen, setSessionWarningOpen, signOut } = useAuth();
  const navigate = useNavigate();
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
          signOut().then(() => {
            navigate('/session-expired');
          });
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => window.clearInterval(interval);
  }, [sessionWarningOpen, signOut, navigate]);

  const handleStaySignedIn = () => {
    setSessionWarningOpen(false);
  };

  const handleSignOutNow = async () => {
    await signOut();
    navigate('/signed-out');
  };

  return (
    <Modal
      open={sessionWarningOpen}
      onClose={handleStaySignedIn}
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
          <Button variant="secondary" onClick={handleSignOutNow}>
            Sign out
          </Button>
          <Button variant="primary" onClick={handleStaySignedIn}>
            Stay signed in
          </Button>
        </div>
      </div>
    </Modal>
  );
}

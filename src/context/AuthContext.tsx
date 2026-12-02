import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { authService } from '../services/authService';
import { profileService } from '../services/profileService';
import { UserProfile } from '../services/types';

interface AuthContextValue {
  user: UserProfile | null;
  signedIn: boolean;
  loading: boolean;
  sessionWarningOpen: boolean;
  setSessionWarningOpen: (open: boolean) => void;
  setSignedInUser: (user: UserProfile | null) => void;
  refreshUser: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const initial = authService.getSession();
  const [user, setUser] = useState<UserProfile | null>(initial.user);
  const [loading, setLoading] = useState(false);
  const [sessionWarningOpen, setSessionWarningOpen] = useState(false);

  const setSignedInUser = useCallback((nextUser: UserProfile | null) => {
    setUser(nextUser);
  }, []);

  const refreshUser = useCallback(async () => {
    setLoading(true);
    try {
      const profile = await profileService.getProfile();
      setUser(profile);
    } finally {
      setLoading(false);
    }
  }, []);

  const signOut = useCallback(async () => {
    await authService.signOut();
    setUser(null);
    setSessionWarningOpen(false);
  }, []);

  // Idle inactivity warning timer (15 minutes in production; also triggerable from DevPreviewBar)
  useEffect(() => {
    if (!user) return;
    let idleTimer: number | undefined;

    const resetIdleTimer = () => {
      if (idleTimer) window.clearTimeout(idleTimer);
      idleTimer = window.setTimeout(() => {
        setSessionWarningOpen(true);
      }, 15 * 60 * 1000);
    };

    resetIdleTimer();
    const events = ['pointerdown', 'keydown', 'scroll'] as const;
    events.forEach((evt) => window.addEventListener(evt, resetIdleTimer, { passive: true }));

    return () => {
      if (idleTimer) window.clearTimeout(idleTimer);
      events.forEach((evt) => window.removeEventListener(evt, resetIdleTimer));
    };
  }, [user]);

  return (
    <AuthContext.Provider
      value={{
        user,
        signedIn: Boolean(user),
        loading,
        sessionWarningOpen,
        setSessionWarningOpen,
        setSignedInUser,
        refreshUser,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}

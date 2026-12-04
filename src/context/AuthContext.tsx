import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { getActiveBackendProvider } from '../core/provider';
import { UserProfile } from '../services/types';

interface AuthContextValue {
  user: UserProfile | null;
  signedIn: boolean;
  loading: boolean;
  sessionInvalidated: boolean;
  sessionWarningOpen: boolean;
  setSessionWarningOpen: (open: boolean) => void;
  setSignedInUser: (user: UserProfile | null) => void;
  refreshUser: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const backend = getActiveBackendProvider();
  const initial = backend.auth.getSession();
  const [user, setUser] = useState<UserProfile | null>(initial.user);
  const [loading, setLoading] = useState<boolean>(() => backend.auth.isConfigured());
  const [sessionInvalidated, setSessionInvalidated] = useState(false);
  const [sessionWarningOpen, setSessionWarningOpen] = useState(false);

  const setSignedInUser = useCallback((nextUser: UserProfile | null) => {
    setUser(nextUser);
    if (nextUser) {
      setSessionInvalidated(false);
    }
  }, []);

  useEffect(() => {
    if (!backend.auth.isConfigured()) {
      setLoading(false);
      return;
    }

    let unsubscribeSessionWatcher: (() => void) | null = null;
    let cancelled = false;

    const cleanupSessionWatcher = () => {
      if (unsubscribeSessionWatcher) {
        unsubscribeSessionWatcher();
        unsubscribeSessionWatcher = null;
      }
    };

    const unsubscribeAuth = backend.auth.onAuthStateChange(async (snapshot) => {
      cleanupSessionWatcher();

      if (!snapshot || !snapshot.emailVerified) {
        if (!cancelled) {
          setUser(null);
          setLoading(false);
        }
        return;
      }

      try {
        const sessionStatus = await backend.sessions.validateCurrentSession(snapshot.uid);
        if (sessionStatus !== 'valid') {
          await backend.auth.clearLocalSession();
          if (!cancelled) {
            setSessionInvalidated(true);
            setUser(null);
          }
          return;
        }

        const profile = await backend.users.fetchAuthenticatedProfile();
        if (cancelled) return;

        setSessionInvalidated(false);
        setUser(profile);

        const currentSessionId = backend.sessions.getCurrentSessionId();
        if (currentSessionId) {
          unsubscribeSessionWatcher = backend.sessions.watchCurrentSession(
            snapshot.uid,
            currentSessionId,
            async () => {
              cleanupSessionWatcher();
              await backend.auth.clearLocalSession();
              if (!cancelled) {
                setSessionInvalidated(true);
                setUser(null);
                setSessionWarningOpen(false);
              }
            }
          );
        }
      } catch {
        if (!cancelled) {
          setUser(null);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    });

    return () => {
      cancelled = true;
      cleanupSessionWatcher();
      unsubscribeAuth();
    };
  }, [backend]);

  const refreshUser = useCallback(async () => {
    setLoading(true);
    try {
      const profile = await backend.users.getProfile();
      setUser(profile);
    } finally {
      setLoading(false);
    }
  }, [backend]);

  const signOut = useCallback(async () => {
    await backend.auth.signOut();
    setSessionInvalidated(false);
    setUser(null);
    setSessionWarningOpen(false);
  }, [backend]);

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
        sessionInvalidated,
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

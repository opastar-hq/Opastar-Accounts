import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { getActiveBackendProvider } from '../core/provider';
import {
  broadcastCrossTabAuthEvent,
  subscribeCrossTabAuthEvents,
} from '../lib/authSync';
import {
  extractSafeReturnPath,
  isAccountRoutePath,
  isPublicAuthEntryRoute,
  isServerOAuthNavigationPath,
  shouldBypassAutoRedirectOnSignIn,
} from '../lib/navigationPolicy';
import { clearCachedAccountSummary } from '../lib/accountSummaryCache';
import { ServiceError, UserProfile } from '../services/types';
import { useAuthDraft } from './AuthDraftContext';

export interface SignOutOptions {
  reason?: 'user' | 'timeout';
}

interface AuthContextValue {
  user: UserProfile | null;
  signedIn: boolean;
  loading: boolean;
  signingOut: boolean;
  revalidatingSession: boolean;
  sessionInvalidated: boolean;
  sessionWarningOpen: boolean;
  setSessionWarningOpen: (open: boolean) => void;
  setSignedInUser: (user: UserProfile | null) => void;
  refreshUser: () => Promise<void>;
  signOut: (options?: SignOutOptions) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

const VISIBILITY_REVALIDATE_THROTTLE_MS = 5_000;

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const backend = getActiveBackendProvider();
  const navigate = useNavigate();
  const location = useLocation();
  const { clearSignInDraft } = useAuthDraft();

  const initial = backend.auth.getSession();
  const [user, setUser] = useState<UserProfile | null>(initial.user);
  const [loading, setLoading] = useState<boolean>(() => backend.auth.isConfigured());
  const [signingOut, setSigningOut] = useState(false);
  const [revalidatingSession, setRevalidatingSession] = useState(false);
  const [sessionInvalidated, setSessionInvalidated] = useState(false);
  const [sessionWarningOpen, setSessionWarningOpen] = useState(false);

  const userRef = useRef<UserProfile | null>(user);
  userRef.current = user;

  const locationRef = useRef(location);
  locationRef.current = location;

  const signingOutRef = useRef(false);
  const signOutPromiseRef = useRef<Promise<void> | null>(null);
  const inFlightRevalidationRef = useRef<Promise<void> | null>(null);
  const lastSessionCheckRef = useRef<number>(0);

  const setSignedInUser = useCallback((nextUser: UserProfile | null) => {
    const wasSignedIn = Boolean(userRef.current);
    userRef.current = nextUser;
    setUser(nextUser);
    if (nextUser) {
      setLoading(false);
      setSessionInvalidated(false);
      if (!wasSignedIn && nextUser.emailVerified) {
        broadcastCrossTabAuthEvent('signed-in');
      }
    }
  }, []);

  const verifyLiveSession = useCallback(
    async (options?: { force?: boolean; isBfcacheRestore?: boolean }) => {
      if (!backend.auth.isConfigured() || signingOutRef.current) {
        return;
      }

      const now = Date.now();
      if (
        !options?.force &&
        now - lastSessionCheckRef.current < VISIBILITY_REVALIDATE_THROTTLE_MS
      ) {
        return;
      }

      if (inFlightRevalidationRef.current) {
        return inFlightRevalidationRef.current;
      }

      const checkBfcache =
        Boolean(options?.isBfcacheRestore) &&
        isAccountRoutePath(locationRef.current.pathname);

      if (checkBfcache) {
        setRevalidatingSession(true);
      }

      const task = (async () => {
        try {
          lastSessionCheckRef.current = Date.now();
          const snapshot = await backend.auth.checkSessionSnapshot();
          if (signingOutRef.current) return;

          if (!snapshot || !snapshot.emailVerified) {
            const wasSignedIn = Boolean(userRef.current);
            clearCachedAccountSummary();
            await backend.auth.clearLocalSession();
            clearSignInDraft();
            userRef.current = null;
            setSessionWarningOpen(false);
            setSessionInvalidated(wasSignedIn);
            setUser(null);

            if (isAccountRoutePath(locationRef.current.pathname)) {
              navigate(wasSignedIn ? '/session-expired' : '/signin', { replace: true });
            }
            return;
          }

          if (!userRef.current) {
            const profile = await backend.users.fetchAuthenticatedProfile();
            if (signingOutRef.current) return;
            userRef.current = profile;
            setSessionInvalidated(false);
            setUser(profile);

            if (
              isPublicAuthEntryRoute(locationRef.current.pathname) &&
              !shouldBypassAutoRedirectOnSignIn(locationRef.current)
            ) {
              const returnTo = extractSafeReturnPath(locationRef.current, '/account');
              if (isServerOAuthNavigationPath(returnTo)) {
                window.location.assign(returnTo);
              } else {
                navigate(returnTo, { replace: true });
              }
            }
          }
        } catch (err) {
          if (err instanceof ServiceError && err.code === 'REAUTH_REQUIRED') {
            const wasSignedIn = Boolean(userRef.current);
            await backend.auth.clearLocalSession();
            clearSignInDraft();
            userRef.current = null;
            setSessionWarningOpen(false);
            setSessionInvalidated(wasSignedIn);
            setUser(null);
            if (isAccountRoutePath(locationRef.current.pathname)) {
              navigate(wasSignedIn ? '/session-expired' : '/signin', { replace: true });
            }
          }
        } finally {
          inFlightRevalidationRef.current = null;
          if (checkBfcache) {
            setRevalidatingSession(false);
          }
        }
      })();

      inFlightRevalidationRef.current = task;
      return task;
    },
    [backend, clearSignInDraft, navigate]
  );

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

      if (signingOutRef.current) {
        return;
      }

      if (!snapshot || !snapshot.emailVerified) {
        if (!cancelled) {
          if (!userRef.current) {
            setUser(null);
          }
          setLoading(false);
        }
        return;
      }

      try {
        const preloadedUser = backend.auth.getSession().user;
        let profile: UserProfile;

        if (
          backend.auth.providerKind === 'self-hosted' &&
          preloadedUser &&
          preloadedUser.id === snapshot.uid
        ) {
          profile = preloadedUser;
        } else {
          const [sessionStatus, fetchedProfile] = await Promise.all([
            backend.sessions.validateCurrentSession(snapshot.uid),
            backend.users.fetchAuthenticatedProfile(),
          ]);
          if (signingOutRef.current) return;

          if (sessionStatus !== 'valid') {
            await backend.auth.clearLocalSession();
            if (!cancelled) {
              userRef.current = null;
              setSessionInvalidated(true);
              setUser(null);
            }
            return;
          }

          profile = fetchedProfile;
        }

        if (cancelled || signingOutRef.current) return;

        userRef.current = profile;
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
              if (!cancelled && !signingOutRef.current) {
                userRef.current = null;
                setSessionInvalidated(true);
                setUser(null);
                setSessionWarningOpen(false);
              }
            }
          );
        }
      } catch {
        if (!cancelled && !signingOutRef.current) {
          userRef.current = null;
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

  // Cross-tab sign-out / sign-in sync
  useEffect(() => {
    return subscribeCrossTabAuthEvents((evt) => {
      if (evt.type === 'signed-out') {
        clearCachedAccountSummary();
        void backend.auth.clearLocalSession();
        clearSignInDraft();
        userRef.current = null;
        setSessionWarningOpen(false);
        setSessionInvalidated(false);
        setUser(null);
        if (isAccountRoutePath(locationRef.current.pathname)) {
          navigate('/signed-out', { replace: true });
        }
        return;
      }

      if (evt.type === 'signed-in' && !userRef.current) {
        void verifyLiveSession({ force: true });
      }
    });
  }, [backend, clearSignInDraft, navigate, verifyLiveSession]);

  // Back-forward cache (bfcache) and tab/app resume session verification
  useEffect(() => {
    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        void verifyLiveSession({ force: true, isBfcacheRestore: true });
      }
    };

    const handleVisibilityChange = () => {
      if (
        document.visibilityState === 'visible' &&
        (userRef.current || isAccountRoutePath(locationRef.current.pathname))
      ) {
        void verifyLiveSession();
      }
    };

    window.addEventListener('pageshow', handlePageShow);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.removeEventListener('pageshow', handlePageShow);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [verifyLiveSession]);

  const refreshUser = useCallback(async () => {
    setLoading(true);
    try {
      const profile = await backend.users.getProfile();
      userRef.current = profile;
      setUser(profile);
    } finally {
      setLoading(false);
    }
  }, [backend]);

  const [signOutNavPending, setSignOutNavPending] = useState(false);

  useEffect(() => {
    if (!signOutNavPending) return;
    if (!isAccountRoutePath(location.pathname)) {
      signingOutRef.current = false;
      setSigningOut(false);
      setSignOutNavPending(false);
      return;
    }
    const timer = window.setTimeout(() => {
      signingOutRef.current = false;
      setSigningOut(false);
      setSignOutNavPending(false);
    }, 600);
    return () => window.clearTimeout(timer);
  }, [location.pathname, signOutNavPending]);

  const signOut = useCallback(
    async (options?: SignOutOptions) => {
      if (signOutPromiseRef.current) {
        return signOutPromiseRef.current;
      }

      const reason = options?.reason ?? 'user';
      const targetRoute = reason === 'timeout' ? '/session-expired' : '/signed-out';

      signingOutRef.current = true;
      setSigningOut(true);
      setSignOutNavPending(false);
      setSessionWarningOpen(false);
      clearSignInDraft();
      clearCachedAccountSummary();

      const promise = (async () => {
        try {
          await backend.auth.signOut();
        } finally {
          broadcastCrossTabAuthEvent('signed-out');
          userRef.current = null;
          setSessionInvalidated(reason === 'timeout');
          setUser(null);
          navigate(targetRoute, { replace: true });
          if (isAccountRoutePath(locationRef.current.pathname)) {
            setSignOutNavPending(true);
          } else {
            signingOutRef.current = false;
            setSigningOut(false);
          }
          signOutPromiseRef.current = null;
        }
      })();

      signOutPromiseRef.current = promise;
      return promise;
    },
    [backend, clearSignInDraft, navigate]
  );

  // Idle inactivity warning timer (15 minutes in production)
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
        signingOut,
        revalidatingSession,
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

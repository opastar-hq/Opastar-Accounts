import React, { createContext, useCallback, useContext, useState } from 'react';

interface AuthDraftContextValue {
  signInIdentifier: string;
  setSignInIdentifier: (value: string) => void;
  clearSignInDraft: () => void;
}

const AuthDraftContext = createContext<AuthDraftContextValue | undefined>(undefined);

/**
 * Strictly in-memory active session state for carrying user-entered sign-in identifier
 * across Sign-In <-> Recovery screens without any persistent storage or password retention.
 */
export function AuthDraftProvider({ children }: { children: React.ReactNode }) {
  const [signInIdentifier, setSignInIdentifier] = useState('');

  const clearSignInDraft = useCallback(() => {
    setSignInIdentifier('');
  }, []);

  return (
    <AuthDraftContext.Provider value={{ signInIdentifier, setSignInIdentifier, clearSignInDraft }}>
      {children}
    </AuthDraftContext.Provider>
  );
}

export function useAuthDraft(): AuthDraftContextValue {
  const ctx = useContext(AuthDraftContext);
  if (!ctx) {
    throw new Error('useAuthDraft must be used within an AuthDraftProvider');
  }
  return ctx;
}

import React, { createContext, useContext, useState } from 'react';

interface AuthDraftContextValue {
  signInIdentifier: string;
  setSignInIdentifier: (value: string) => void;
}

const AuthDraftContext = createContext<AuthDraftContextValue | undefined>(undefined);

/**
 * Strictly in-memory active session state for carrying user-entered sign-in identifier
 * across Sign-In <-> Recovery screens without any persistent storage or password retention.
 */
export function AuthDraftProvider({ children }: { children: React.ReactNode }) {
  const [signInIdentifier, setSignInIdentifier] = useState('');

  return (
    <AuthDraftContext.Provider value={{ signInIdentifier, setSignInIdentifier }}>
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

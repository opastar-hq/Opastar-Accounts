import { getActiveBackendProvider } from '../core/provider';
import { evaluatePasswordStrength, type PasswordValidation } from './registrationValidation';
import { RegisterAccountInput, SignInResult, UserProfile } from './types';

export type { PasswordValidation };
export { evaluatePasswordStrength };

export const authService = {
  isConfigured(): boolean {
    return getActiveBackendProvider().auth.isConfigured();
  },

  getSession(): { signedIn: boolean; user: UserProfile | null } {
    return getActiveBackendProvider().auth.getSession();
  },

  getPendingEmail(): string {
    return getActiveBackendProvider().auth.getPendingEmail();
  },

  checkUsernameAvailability(username: string): Promise<{ available: boolean }> {
    return getActiveBackendProvider().auth.checkUsernameAvailability(username);
  },

  checkEmail(email: string): Promise<{ email: string }> {
    return getActiveBackendProvider().auth.checkEmail(email);
  },

  signInWithPassword(
    identifier: string,
    password: string,
    rememberDevice: boolean
  ): Promise<SignInResult> {
    return getActiveBackendProvider().auth.signInWithPassword(identifier, password, rememberDevice);
  },

  signInWithPasskey(): Promise<{ user: UserProfile }> {
    return getActiveBackendProvider().auth.signInWithPasskey();
  },

  registerAccount(input: RegisterAccountInput): Promise<{ email: string; opastarEmail: string }> {
    return getActiveBackendProvider().auth.registerAccount(input);
  },

  reauthenticate(currentPassword: string): Promise<void> {
    return getActiveBackendProvider().auth.reauthenticate(currentPassword);
  },

  signOut(): Promise<void> {
    return getActiveBackendProvider().auth.signOut();
  },
};

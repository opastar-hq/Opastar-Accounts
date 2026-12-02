import { evaluateRegistrationPassword } from './registrationValidation';
import { ServiceError, UserProfile } from './types';

export interface SignInResult {
  requiresMfa: boolean;
  requiresEmailVerification: boolean;
  user?: UserProfile;
}

export interface PasswordValidation {
  minLength: boolean;
  hasLowerAndUpper: boolean;
  hasNumberOrSymbol: boolean;
  score: 0 | 1 | 2 | 3 | 4;
}

export function evaluatePasswordStrength(password: string): PasswordValidation {
  const evaluated = evaluateRegistrationPassword(password);
  const hasLowerAndUpper = /[a-z]/.test(password) && /[A-Z]/.test(password);
  const hasNumberOrSymbol = /[\d!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?`~]/.test(password);

  return {
    minLength: evaluated.minLength,
    hasLowerAndUpper,
    hasNumberOrSymbol,
    score: evaluated.score,
  };
}

export const authService = {
  getSession(): { signedIn: boolean; user: UserProfile | null } {
    return {
      signedIn: false,
      user: null,
    };
  },

  getPendingEmail(): string {
    return '';
  },

  async checkEmail(_email: string): Promise<{ email: string }> {
    throw new ServiceError(
      'SERVICE_UNAVAILABLE',
      'Sign-in is not available yet. Opastar Accounts authentication services are not connected.'
    );
  },

  async signInWithPassword(
    _email: string,
    _password: string,
    _rememberDevice: boolean
  ): Promise<SignInResult> {
    throw new ServiceError(
      'SERVICE_UNAVAILABLE',
      'Sign-in is not available yet. Opastar Accounts authentication services are not connected.'
    );
  },

  async signInWithPasskey(): Promise<{ user: UserProfile }> {
    throw new ServiceError(
      'SERVICE_UNAVAILABLE',
      'Passkey sign-in is not available yet. Opastar Accounts authentication services are not connected.'
    );
  },

  async register(_name: string, _email: string, _password: string): Promise<{ email: string }> {
    throw new ServiceError(
      'SERVICE_UNAVAILABLE',
      'Account creation is not available yet. Opastar Accounts is currently in development.'
    );
  },

  async verifyEmailCode(_code: string): Promise<{ user: UserProfile }> {
    throw new ServiceError(
      'SERVICE_UNAVAILABLE',
      'Email verification is not available yet. Opastar Accounts email services are not connected.'
    );
  },

  async verifyEmailViaLink(): Promise<{ user: UserProfile }> {
    throw new ServiceError(
      'SERVICE_UNAVAILABLE',
      'Email verification is not available yet. Opastar Accounts email services are not connected.'
    );
  },

  async resendVerificationCode(): Promise<void> {
    throw new ServiceError(
      'SERVICE_UNAVAILABLE',
      'Email verification is not available yet. Opastar Accounts email services are not connected.'
    );
  },

  async requestPasswordReset(_email: string): Promise<void> {
    throw new ServiceError(
      'SERVICE_UNAVAILABLE',
      'Password reset is not available yet. Opastar Accounts email services are not connected.'
    );
  },

  async resetPassword(_newPassword: string, _tokenValid = true): Promise<void> {
    throw new ServiceError(
      'SERVICE_UNAVAILABLE',
      'Password reset is not available yet. Opastar Accounts authentication services are not connected.'
    );
  },

  async verifyMfaCode(_code: string, _isBackupCode = false): Promise<{ user: UserProfile }> {
    throw new ServiceError(
      'SERVICE_UNAVAILABLE',
      'Two-step verification is not available yet. Opastar Accounts authentication services are not connected.'
    );
  },

  async reauthenticate(_currentPassword: string): Promise<void> {
    throw new ServiceError(
      'SERVICE_UNAVAILABLE',
      'Re-authentication is not available yet. Opastar Accounts authentication services are not connected.'
    );
  },

  async authorizeProduct(_appId: string, _scopes: string[]): Promise<{ redirectUrl: string }> {
    throw new ServiceError(
      'SERVICE_UNAVAILABLE',
      'App authorization is not available yet. Opastar Accounts authentication services are not connected.'
    );
  },

  async signOut(): Promise<void> {
    return Promise.resolve();
  },
};

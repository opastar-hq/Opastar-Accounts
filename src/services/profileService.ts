import { getActiveBackendProvider } from '../core/provider';
import { UserProfile } from './types';

export const profileService = {
  getProfile(): Promise<UserProfile> {
    return getActiveBackendProvider().users.getProfile();
  },

  updateDisplayName(name: string): Promise<UserProfile> {
    return getActiveBackendProvider().users.updateDisplayName(name);
  },

  updateAvatar(avatarUrl: string | null): Promise<UserProfile> {
    return getActiveBackendProvider().users.updateAvatar(avatarUrl);
  },

  requestEmailChange(newEmail: string): Promise<{ pendingEmail: string }> {
    return getActiveBackendProvider().verification.requestEmailChange(newEmail);
  },

  confirmEmailChange(expectedNewEmail?: string): Promise<UserProfile> {
    return getActiveBackendProvider().verification.confirmEmailChange(expectedNewEmail);
  },

  requestPhoneVerification(phone: string): Promise<{ phone: string }> {
    return getActiveBackendProvider().verification.requestPhoneVerification(phone);
  },

  confirmPhoneVerification(phone: string, code: string): Promise<UserProfile> {
    return getActiveBackendProvider().verification.confirmPhoneVerification(phone, code);
  },

  removePhone(): Promise<UserProfile> {
    return getActiveBackendProvider().verification.removePhone();
  },
};

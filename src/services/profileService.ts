import { mockDb } from './mockState';
import { ServiceError, UserProfile } from './types';

const UNAVAILABLE_MESSAGE =
  'Account management is not available yet. Opastar Accounts services are not connected.';

export const profileService = {
  async getProfile(): Promise<UserProfile> {
    return { ...mockDb.user };
  },

  async updateDisplayName(_name: string): Promise<UserProfile> {
    throw new ServiceError('SERVICE_UNAVAILABLE', UNAVAILABLE_MESSAGE);
  },

  async updateAvatar(_avatarUrl: string | null): Promise<UserProfile> {
    throw new ServiceError('SERVICE_UNAVAILABLE', UNAVAILABLE_MESSAGE);
  },

  async requestEmailChange(_newEmail: string): Promise<{ pendingEmail: string }> {
    throw new ServiceError('SERVICE_UNAVAILABLE', UNAVAILABLE_MESSAGE);
  },

  async confirmEmailChange(_code: string): Promise<UserProfile> {
    throw new ServiceError('SERVICE_UNAVAILABLE', UNAVAILABLE_MESSAGE);
  },

  async requestPhoneVerification(_phone: string): Promise<{ phone: string }> {
    throw new ServiceError('SERVICE_UNAVAILABLE', UNAVAILABLE_MESSAGE);
  },

  async confirmPhoneVerification(_phone: string, _code: string): Promise<UserProfile> {
    throw new ServiceError('SERVICE_UNAVAILABLE', UNAVAILABLE_MESSAGE);
  },

  async removePhone(): Promise<UserProfile> {
    throw new ServiceError('SERVICE_UNAVAILABLE', UNAVAILABLE_MESSAGE);
  },
};

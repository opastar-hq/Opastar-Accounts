import { mockDb } from './mockState';
import { PasskeyItem, SecurityState, ServiceError } from './types';

const UNAVAILABLE_MESSAGE =
  'Security management is not available yet. Opastar Accounts services are not connected.';

export const securityService = {
  async getSecurityState(): Promise<SecurityState> {
    return {
      ...mockDb.security,
      backupCodes: [],
      passkeys: [],
      recentActivity: [],
    };
  },

  async changePassword(_newPassword?: string): Promise<SecurityState> {
    throw new ServiceError('SERVICE_UNAVAILABLE', UNAVAILABLE_MESSAGE);
  },

  async startMfaSetup(): Promise<{ secretKey: string; otpauthUri: string }> {
    throw new ServiceError('SERVICE_UNAVAILABLE', UNAVAILABLE_MESSAGE);
  },

  async confirmMfaSetup(_code: string): Promise<SecurityState> {
    throw new ServiceError('SERVICE_UNAVAILABLE', UNAVAILABLE_MESSAGE);
  },

  async disableMfa(): Promise<SecurityState> {
    throw new ServiceError('SERVICE_UNAVAILABLE', UNAVAILABLE_MESSAGE);
  },

  async regenerateBackupCodes(): Promise<SecurityState> {
    throw new ServiceError('SERVICE_UNAVAILABLE', UNAVAILABLE_MESSAGE);
  },

  async addPasskey(_name: string): Promise<PasskeyItem[]> {
    throw new ServiceError('SERVICE_UNAVAILABLE', UNAVAILABLE_MESSAGE);
  },

  async renamePasskey(_id: string, _name: string): Promise<PasskeyItem[]> {
    throw new ServiceError('SERVICE_UNAVAILABLE', UNAVAILABLE_MESSAGE);
  },

  async removePasskey(_id: string): Promise<PasskeyItem[]> {
    throw new ServiceError('SERVICE_UNAVAILABLE', UNAVAILABLE_MESSAGE);
  },
};

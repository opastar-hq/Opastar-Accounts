import { getActiveBackendProvider } from '../core/provider';
import { PasskeyItem, SecurityState } from './types';

export const securityService = {
  getSecurityState(): Promise<SecurityState> {
    return getActiveBackendProvider().security.getSecurityState();
  },

  changePassword(newPassword?: string): Promise<SecurityState> {
    return getActiveBackendProvider().security.changePassword(newPassword);
  },

  startMfaSetup(): Promise<{ secretKey: string; otpauthUri: string }> {
    return getActiveBackendProvider().security.startMfaSetup();
  },

  confirmMfaSetup(code: string): Promise<SecurityState> {
    return getActiveBackendProvider().security.confirmMfaSetup(code);
  },

  disableMfa(): Promise<SecurityState> {
    return getActiveBackendProvider().security.disableMfa();
  },

  regenerateBackupCodes(): Promise<SecurityState> {
    return getActiveBackendProvider().security.regenerateBackupCodes();
  },

  addPasskey(name: string): Promise<PasskeyItem[]> {
    return getActiveBackendProvider().security.addPasskey(name);
  },

  renamePasskey(id: string, name: string): Promise<PasskeyItem[]> {
    return getActiveBackendProvider().security.renamePasskey(id, name);
  },

  removePasskey(id: string): Promise<PasskeyItem[]> {
    return getActiveBackendProvider().security.removePasskey(id);
  },
};

import { getActiveBackendProvider } from '../core/provider';
import {
  AccountDeletionState,
  ConnectedProduct,
  DataExportState,
  NotificationPreferences,
  SessionDevice,
} from './types';

export const devicesService = {
  listDevices(): Promise<SessionDevice[]> {
    return getActiveBackendProvider().sessions.listDevices();
  },

  signOutDevice(deviceId: string): Promise<SessionDevice[]> {
    return getActiveBackendProvider().sessions.signOutDevice(deviceId);
  },

  signOutOtherDevices(): Promise<SessionDevice[]> {
    return getActiveBackendProvider().sessions.signOutOtherDevices();
  },

  listConnectedProducts(): Promise<ConnectedProduct[]> {
    return getActiveBackendProvider().preferences.listConnectedProducts();
  },

  disconnectProduct(productId: string): Promise<ConnectedProduct[]> {
    return getActiveBackendProvider().preferences.disconnectProduct(productId);
  },

  reconnectProduct(productId: string): Promise<ConnectedProduct[]> {
    return getActiveBackendProvider().preferences.reconnectProduct(productId);
  },

  getPrivacyState(): Promise<{
    dataExport: DataExportState;
    deletion: AccountDeletionState;
  }> {
    return getActiveBackendProvider().preferences.getPrivacyState();
  },

  requestDataExport(): Promise<DataExportState> {
    return getActiveBackendProvider().preferences.requestDataExport();
  },

  markDataExportReady(): Promise<DataExportState> {
    return getActiveBackendProvider().preferences.markDataExportReady();
  },

  generateExportPayload(): string {
    return getActiveBackendProvider().preferences.generateExportPayload();
  },

  scheduleAccountDeletion(): Promise<AccountDeletionState> {
    return getActiveBackendProvider().preferences.scheduleAccountDeletion();
  },

  cancelAccountDeletion(): Promise<AccountDeletionState> {
    return getActiveBackendProvider().preferences.cancelAccountDeletion();
  },

  getPreferences(): Promise<NotificationPreferences> {
    return getActiveBackendProvider().preferences.getPreferences();
  },

  updatePreferences(
    partial: Partial<Pick<NotificationPreferences, 'productUpdates'>>
  ): Promise<NotificationPreferences> {
    return getActiveBackendProvider().preferences.updatePreferences(partial);
  },
};

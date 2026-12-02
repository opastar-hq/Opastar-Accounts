import { mockDb } from './mockState';
import {
  AccountDeletionState,
  ConnectedProduct,
  DataExportState,
  NotificationPreferences,
  ServiceError,
  SessionDevice,
} from './types';

const UNAVAILABLE_MESSAGE =
  'Account services are not available yet. Opastar Accounts backend is not connected.';

export const devicesService = {
  async listDevices(): Promise<SessionDevice[]> {
    return [];
  },

  async signOutDevice(_deviceId: string): Promise<SessionDevice[]> {
    throw new ServiceError('SERVICE_UNAVAILABLE', UNAVAILABLE_MESSAGE);
  },

  async signOutOtherDevices(): Promise<SessionDevice[]> {
    throw new ServiceError('SERVICE_UNAVAILABLE', UNAVAILABLE_MESSAGE);
  },

  async listConnectedProducts(): Promise<ConnectedProduct[]> {
    return [];
  },

  async disconnectProduct(_productId: string): Promise<ConnectedProduct[]> {
    throw new ServiceError('SERVICE_UNAVAILABLE', UNAVAILABLE_MESSAGE);
  },

  async reconnectProduct(_productId: string): Promise<ConnectedProduct[]> {
    throw new ServiceError('SERVICE_UNAVAILABLE', UNAVAILABLE_MESSAGE);
  },

  async getPrivacyState(): Promise<{
    dataExport: DataExportState;
    deletion: AccountDeletionState;
  }> {
    return {
      dataExport: { ...mockDb.dataExport },
      deletion: { ...mockDb.deletion },
    };
  },

  async requestDataExport(): Promise<DataExportState> {
    throw new ServiceError('SERVICE_UNAVAILABLE', UNAVAILABLE_MESSAGE);
  },

  async markDataExportReady(): Promise<DataExportState> {
    throw new ServiceError('SERVICE_UNAVAILABLE', UNAVAILABLE_MESSAGE);
  },

  generateExportPayload(): string {
    return JSON.stringify({ available: false }, null, 2);
  },

  async scheduleAccountDeletion(): Promise<AccountDeletionState> {
    throw new ServiceError('SERVICE_UNAVAILABLE', UNAVAILABLE_MESSAGE);
  },

  async cancelAccountDeletion(): Promise<AccountDeletionState> {
    throw new ServiceError('SERVICE_UNAVAILABLE', UNAVAILABLE_MESSAGE);
  },

  async getPreferences(): Promise<NotificationPreferences> {
    return { ...mockDb.preferences };
  },

  async updatePreferences(
    _partial: Partial<Pick<NotificationPreferences, 'productUpdates'>>
  ): Promise<NotificationPreferences> {
    throw new ServiceError('SERVICE_UNAVAILABLE', UNAVAILABLE_MESSAGE);
  },
};

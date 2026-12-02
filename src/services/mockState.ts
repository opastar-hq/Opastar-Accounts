import {
  AccountDeletionState,
  ConnectedProduct,
  DataExportState,
  NotificationPreferences,
  SecurityState,
  SessionDevice,
  UserProfile,
} from './types';

interface AppSessionState {
  signedIn: boolean;
  pendingEmail: string;
  user: UserProfile;
  security: SecurityState;
  devices: SessionDevice[];
  products: ConnectedProduct[];
  preferences: NotificationPreferences;
  dataExport: DataExportState;
  deletion: AccountDeletionState;
}

/**
 * Empty baseline state with zero fake, seeded, or sample account data.
 * Real user and session state will be populated only when backend authentication is connected.
 */
export const mockDb: AppSessionState = {
  signedIn: false,
  pendingEmail: '',
  user: {
    id: '',
    name: '',
    email: '',
    emailVerified: false,
    phone: null,
    phoneVerified: false,
    avatarUrl: null,
    createdAt: '',
  },
  security: {
    passwordLastUpdated: '',
    mfaEnabled: false,
    mfaMethod: null,
    backupCodesRemaining: 0,
    backupCodes: [],
    passkeys: [],
    recentActivity: [],
  },
  devices: [],
  products: [],
  preferences: {
    securityAlerts: true,
    productUpdates: false,
  },
  dataExport: {
    status: 'idle',
    requestedAt: null,
    fileSizeLabel: null,
  },
  deletion: {
    scheduled: false,
    graceEndsAt: null,
  },
};

export async function simulateLatency(): Promise<void> {
  return Promise.resolve();
}

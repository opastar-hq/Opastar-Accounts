export interface UserProfile {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  phone: string | null;
  phoneVerified: boolean;
  avatarUrl: string | null;
  createdAt: string;
}

export interface PasskeyItem {
  id: string;
  name: string;
  deviceType: string;
  createdAt: string;
  lastUsedAt: string;
}

export interface SecurityEvent {
  id: string;
  action: string;
  date: string;
  device: string;
  location: string;
  outcome: 'Success' | 'Blocked' | 'Warning';
}

export interface SecurityState {
  passwordLastUpdated: string;
  mfaEnabled: boolean;
  mfaMethod: 'authenticator' | null;
  backupCodesRemaining: number;
  backupCodes: string[];
  passkeys: PasskeyItem[];
  recentActivity: SecurityEvent[];
}

export interface SessionDevice {
  id: string;
  deviceName: string;
  os: string;
  browser: string;
  location: string;
  lastActive: string;
  isCurrent: boolean;
  deviceKind: 'laptop' | 'phone' | 'tablet';
}

export interface ConnectedProduct {
  id: string;
  name: string;
  domain: string;
  href: string;
  description: string;
  lastUsed: string;
  status: 'Active' | 'Coming soon' | 'Disconnected';
  firstParty: boolean;
  scopes: string[];
}

export interface NotificationPreferences {
  securityAlerts: true;
  productUpdates: boolean;
}

export type DataExportStatus = 'idle' | 'pending' | 'ready';

export interface DataExportState {
  status: DataExportStatus;
  requestedAt: string | null;
  fileSizeLabel: string | null;
}

export interface AccountDeletionState {
  scheduled: boolean;
  graceEndsAt: string | null;
}

export type AuthErrorCode =
  | 'INVALID_CREDENTIALS'
  | 'RATE_LIMITED'
  | 'ACCOUNT_LOCKED'
  | 'INVALID_CODE'
  | 'EXPIRED_TOKEN'
  | 'PASSKEY_FAILED'
  | 'REAUTH_REQUIRED'
  | 'NETWORK_ERROR'
  | 'SERVICE_UNAVAILABLE';

export class ServiceError extends Error {
  code: AuthErrorCode;
  retryAfterSeconds?: number;

  constructor(code: AuthErrorCode, message: string, retryAfterSeconds?: number) {
    super(message);
    this.code = code;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

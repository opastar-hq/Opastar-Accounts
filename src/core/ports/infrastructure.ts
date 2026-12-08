import {
  AccountDeletionState,
  ConnectedProduct,
  DataExportState,
  NotificationPreferences,
  PasskeyItem,
  RegisterAccountInput,
  SecurityState,
  SessionDevice,
  SignInResult,
  UserProfile,
} from '../../services/types';

export type InfrastructureProviderKind = 'self-hosted';

export interface AuthSessionSnapshot {
  uid: string;
  email: string;
  emailVerified: boolean;
  displayName?: string | null;
}

export type BrowserSessionValidationStatus = 'valid' | 'revoked' | 'expired';

export interface OAuthAuthorizeRequestParams {
  clientId: string;
  redirectUri: string;
  responseType: string;
  scope: string;
  state: string;
  codeChallenge: string;
  codeChallengeMethod: string;
  nonce?: string;
  prompt?: string;
}

export interface OAuthAuthorizeContext {
  client: {
    clientId: string;
    name: string;
    domain: string;
    href: string;
    description: string;
    isFirstParty: boolean;
    domainVerified?: boolean;
  };
  scopes: string[];
  accessBlocked: boolean;
  hasSufficientConsent: boolean;
}

export interface AuthenticationProvider {
  readonly providerKind: InfrastructureProviderKind;
  isConfigured(): boolean;
  getSession(): { signedIn: boolean; user: UserProfile | null };
  getPendingEmail(): string;
  getAccessToken(): Promise<string | null>;
  checkUsernameAvailability(username: string): Promise<{ available: boolean }>;
  checkEmail(email: string): Promise<{ email: string }>;
  signInWithPassword(
    identifier: string,
    password: string,
    rememberDevice: boolean
  ): Promise<SignInResult>;
  signInWithPasskey(): Promise<{ user: UserProfile }>;
  verifyMfaChallenge(code: string, useBackupCode: boolean): Promise<{ user: UserProfile }>;
  recoverUsername(recoveryEmail: string): Promise<{ accepted: boolean }>;
  registerAccount(input: RegisterAccountInput): Promise<{ email: string; opastarEmail: string; emailSent?: boolean }>;
  reauthenticate(currentPassword: string): Promise<void>;
  signOut(): Promise<void>;
  clearLocalSession(): Promise<void>;
  checkSessionSnapshot(): Promise<AuthSessionSnapshot | null>;
  onAuthStateChange(
    listener: (snapshot: AuthSessionSnapshot | null) => void | Promise<void>
  ): () => void;
}

export interface VerificationProvider {
  checkEmailVerificationStatus(): Promise<{ verified: boolean; user?: UserProfile }>;
  resendVerificationEmail(): Promise<void>;
  verifyEmailOtp(code: string): Promise<{ verified: boolean; user?: UserProfile }>;
  confirmEmailVerificationToken(token: string): Promise<{
    verified: boolean;
    hasSession?: boolean;
    user?: UserProfile;
    purpose?: 'registration' | 'email_change';
  }>;
  requestPasswordReset(email: string): Promise<void>;
  resetPassword(newPassword: string, token?: string | boolean): Promise<void>;
  requestEmailChange(newEmail: string): Promise<{ pendingEmail: string }>;
  confirmEmailChange(expectedNewEmail?: string): Promise<UserProfile>;
  requestPhoneVerification(phone: string): Promise<{ phone: string }>;
  confirmPhoneVerification(phone: string, code: string): Promise<UserProfile>;
  removePhone(): Promise<UserProfile>;
}

export interface UserRepository {
  getProfile(): Promise<UserProfile>;
  fetchAuthenticatedProfile(): Promise<UserProfile>;
  syncVerifiedEmail(): Promise<void>;
  updateDisplayName(name: string): Promise<UserProfile>;
  updateAvatar(avatarUrl: string | null): Promise<UserProfile>;
}

export interface SessionRepository {
  getCurrentSessionId(): string | null;
  validateCurrentSession(uid: string): Promise<BrowserSessionValidationStatus>;
  watchCurrentSession(
    uid: string,
    sessionId: string,
    onInvalidated: () => void | Promise<void>
  ): () => void;
  listDevices(): Promise<SessionDevice[]>;
  signOutDevice(deviceId: string): Promise<SessionDevice[]>;
  signOutOtherDevices(): Promise<SessionDevice[]>;
}

export interface SecurityRepository {
  getSecurityState(): Promise<SecurityState>;
  changePassword(newPassword?: string): Promise<SecurityState>;
  startMfaSetup(): Promise<{ secretKey: string; otpauthUri: string }>;
  confirmMfaSetup(code: string): Promise<SecurityState>;
  disableMfa(): Promise<SecurityState>;
  regenerateBackupCodes(): Promise<SecurityState>;
  addPasskey(name: string): Promise<PasskeyItem[]>;
  renamePasskey(id: string, name: string): Promise<PasskeyItem[]>;
  removePasskey(id: string, ): Promise<PasskeyItem[]>;
}

export interface PreferencesRepository {
  getPreferences(): Promise<NotificationPreferences>;
  updatePreferences(
    partial: Partial<Pick<NotificationPreferences, 'productUpdates'>>
  ): Promise<NotificationPreferences>;
  listConnectedProducts(): Promise<ConnectedProduct[]>;
  disconnectProduct(productId: string): Promise<ConnectedProduct[]>;
  reconnectProduct(productId: string): Promise<ConnectedProduct[]>;
  authorizeProduct(appId: string, scopes: string[]): Promise<{ redirectUrl: string }>;
  getOAuthAuthorizeContext(
    params: OAuthAuthorizeRequestParams
  ): Promise<OAuthAuthorizeContext>;
  submitOAuthAuthorizeDecision(
    params: OAuthAuthorizeRequestParams & { decision: 'allow' | 'deny' }
  ): Promise<{ redirectUrl: string }>;
  getPrivacyState(): Promise<{
    dataExport: DataExportState;
    deletion: AccountDeletionState;
  }>;
  requestDataExport(): Promise<DataExportState>;
  markDataExportReady(): Promise<DataExportState>;
  downloadDataExport(): Promise<string>;
  generateExportPayload(): string;
  scheduleAccountDeletion(): Promise<AccountDeletionState>;
  cancelAccountDeletion(): Promise<AccountDeletionState>;
}

export type HttpMethod = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';

export interface BackendRequestOptions<TBody = unknown> {
  method: HttpMethod;
  path: string;
  body?: TBody;
  headers?: Record<string, string>;
  requiresAuth?: boolean;
  signal?: AbortSignal;
}

export interface BackendApiResponse<TData> {
  status: number;
  data: TData;
  requestId?: string;
}

export interface BackendApiClient {
  isConfigured(): boolean;
  getBaseUrl(): string;
  request<TResponse, TBody = unknown>(
    options: BackendRequestOptions<TBody>
  ): Promise<BackendApiResponse<TResponse>>;
}

export interface IdentityPlatformContainer {
  providerKind: InfrastructureProviderKind;
  auth: AuthenticationProvider;
  verification: VerificationProvider;
  users: UserRepository;
  sessions: SessionRepository;
  security: SecurityRepository;
  preferences: PreferencesRepository;
  apiClient: BackendApiClient;
}

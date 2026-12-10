import { HttpBackendApiClient } from '../../core/api/httpBackendClient';
import {
  AuthenticationProvider,
  AuthSessionSnapshot,
  IdentityPlatformContainer,
  OAuthAuthorizeContext,
  OAuthAuthorizeRequestParams,
  PreferencesRepository,
  SecurityRepository,
  SessionRepository,
  UserRepository,
  VerificationProvider,
} from '../../core/ports/infrastructure';
import {
  AccountDeletionState,
  ConnectedProduct,
  DataExportState,
  NotificationPreferences,
  PasskeyItem,
  SecurityState,
  SessionDevice,
  SignInResult,
  UserProfile,
} from '../../services/types';

/**
 * Independent REST API backend adapter for Opastar Accounts backed by
 * Node.js + Express + PostgreSQL + Prisma + Resend under `/api/v1/*`.
 *
 * Uses httpOnly session cookies (`credentials: 'include'`) and never reads
 * PostgreSQL directly from the browser.
 */
export function createSelfHostedBackendAdapter(baseUrl?: string): IdentityPlatformContainer {
  const apiClient = new HttpBackendApiClient({
    baseUrl,
    allowSameOrigin: true,
  });

  const authListeners = new Set<(snapshot: AuthSessionSnapshot | null) => void | Promise<void>>();
  let cachedUser: UserProfile | null = null;
  let cachedPendingEmail = '';
  let sessionProfileFreshAt = 0;

  const notifyListeners = async (snapshot: AuthSessionSnapshot | null): Promise<void> => {
    for (const listener of authListeners) {
      await listener(snapshot);
    }
  };

  const auth: AuthenticationProvider = {
    providerKind: 'self-hosted',
    isConfigured: () => apiClient.isConfigured(),
    getSession: () => ({ signedIn: Boolean(cachedUser), user: cachedUser }),
    getPendingEmail: () => cachedPendingEmail,
    getAccessToken: async () => null,
    checkUsernameAvailability: async (username) => {
      const res = await apiClient.request<{ available: boolean }>({
        method: 'GET',
        path: `/api/v1/auth/username-availability?username=${encodeURIComponent(username.trim().toLowerCase())}`,
        requiresAuth: false,
      });
      return res.data;
    },
    checkEmail: async (email) => ({ email: email.trim().toLowerCase() }),
    signInWithPassword: async (identifier, password, rememberDevice) => {
      const res = await apiClient.request<SignInResult>({
        method: 'POST',
        path: '/api/v1/auth/signin',
        body: { identifier, password, rememberDevice },
        requiresAuth: false,
      });
      if (res.data.requiresEmailVerification) {
        cachedPendingEmail = identifier.trim().toLowerCase();
      }
      if (res.data.user) {
        cachedUser = res.data.user;
        sessionProfileFreshAt = Date.now();
      }
      return res.data;
    },
    signInWithPasskey: async () => {
      const res = await apiClient.request<{ user: UserProfile }>({
        method: 'POST',
        path: '/api/v1/auth/passkey/signin',
        requiresAuth: false,
      });
      cachedUser = res.data.user;
      sessionProfileFreshAt = Date.now();
      return res.data;
    },
    verifyMfaChallenge: async (code, useBackupCode) => {
      const res = await apiClient.request<{ user: UserProfile }>({
        method: 'POST',
        path: '/api/v1/auth/mfa/verify',
        body: { code, useBackupCode },
        requiresAuth: false,
      });
      cachedUser = res.data.user;
      sessionProfileFreshAt = Date.now();
      return res.data;
    },
    recoverUsername: async (recoveryEmail) => {
      const res = await apiClient.request<{ accepted: boolean }>({
        method: 'POST',
        path: '/api/v1/recovery/username',
        body: { recoveryEmail },
        requiresAuth: false,
      });
      return res.data;
    },
    registerAccount: async (input) => {
      const res = await apiClient.request<{
        email: string;
        opastarEmail: string;
        emailSent?: boolean;
      }>({
        method: 'POST',
        path: '/api/v1/auth/register',
        body: { ...input, acceptedTermsVersion: '1.0' },
        requiresAuth: false,
      });
      cachedPendingEmail = res.data.email;
      return res.data;
    },
    reauthenticate: async (currentPassword) => {
      await apiClient.request<{ verified: boolean }>({
        method: 'POST',
        path: '/api/v1/auth/reauthenticate',
        body: { currentPassword },
      });
    },
    signOut: async () => {
      try {
        await apiClient.request<void>({
          method: 'POST',
          path: '/api/v1/auth/signout',
        });
      } finally {
        cachedUser = null;
        cachedPendingEmail = '';
        sessionProfileFreshAt = 0;
        await notifyListeners(null);
      }
    },
    clearLocalSession: async () => {
      cachedUser = null;
      cachedPendingEmail = '';
      sessionProfileFreshAt = 0;
    },
    checkSessionSnapshot: async () => {
      const res = await apiClient.request<{
        snapshot: AuthSessionSnapshot | null;
        user?: UserProfile;
      }>({
        method: 'GET',
        path: '/api/v1/auth/session',
        requiresAuth: false,
      });
      const snapshot = res.data?.snapshot ?? null;
      if (!snapshot) {
        cachedUser = null;
        sessionProfileFreshAt = 0;
      } else if (res.data?.user) {
        cachedUser = res.data.user;
        sessionProfileFreshAt = Date.now();
      }
      return snapshot;
    },
    onAuthStateChange: (listener) => {
      authListeners.add(listener);
      let cancelled = false;

      void (async () => {
        try {
          const snapshot = await auth.checkSessionSnapshot();
          if (!cancelled) {
            await listener(snapshot);
          }
        } catch {
          if (!cancelled) {
            await listener(null);
          }
        }
      })();

      return () => {
        cancelled = true;
        authListeners.delete(listener);
      };
    },
  };

  const verification: VerificationProvider = {
    checkEmailVerificationStatus: async () => {
      const res = await apiClient.request<{ verified: boolean; user?: UserProfile }>({
        method: 'GET',
        path: '/api/v1/verification/email/status',
      });
      if (res.data.user) {
        cachedUser = res.data.user;
      }
      return res.data;
    },
    resendVerificationEmail: async () => {
      await apiClient.request<void>({
        method: 'POST',
        path: '/api/v1/verification/email-otp/send',
      });
    },
    verifyEmailOtp: async (code) => {
      const res = await apiClient.request<{ verified: boolean; user?: UserProfile }>({
        method: 'POST',
        path: '/api/v1/verification/email-otp/verify',
        body: { code },
      });
      if (res.data.user) {
        cachedUser = res.data.user;
      }
      return res.data;
    },
    confirmEmailVerificationToken: async (token) => {
      const res = await apiClient.request<{
        verified: boolean;
        hasSession?: boolean;
        user?: UserProfile;
        purpose?: 'registration' | 'email_change';
      }>({
        method: 'POST',
        path: '/api/v1/verification/email-link/confirm',
        body: { token },
        requiresAuth: false,
      });
      if (res.data.hasSession && res.data.user) {
        cachedUser = res.data.user;
      }
      return res.data;
    },
    requestPasswordReset: async (email) => {
      await apiClient.request<void>({
        method: 'POST',
        path: '/api/v1/recovery/password-reset',
        body: { email },
        requiresAuth: false,
      });
    },
    resetPassword: async (newPassword, token) => {
      await apiClient.request<void>({
        method: 'POST',
        path: '/api/v1/recovery/password-reset/confirm',
        body: {
          newPassword,
          token: typeof token === 'string' ? token : '',
        },
        requiresAuth: false,
      });
    },
    requestEmailChange: async (newEmail) => {
      const res = await apiClient.request<{ pendingEmail: string }>({
        method: 'POST',
        path: '/api/v1/verification/email-change',
        body: { newEmail },
      });
      return res.data;
    },
    confirmEmailChange: async (expectedNewEmail) => {
      const res = await apiClient.request<UserProfile>({
        method: 'POST',
        path: '/api/v1/verification/email-change/confirm',
        body: { expectedNewEmail },
      });
      cachedUser = res.data;
      return res.data;
    },
    requestPhoneVerification: async (phone) => {
      const res = await apiClient.request<{ phone: string }>({
        method: 'POST',
        path: '/api/v1/verification/phone',
        body: { phone },
      });
      return res.data;
    },
    confirmPhoneVerification: async (phone, code) => {
      const res = await apiClient.request<UserProfile>({
        method: 'POST',
        path: '/api/v1/verification/phone/confirm',
        body: { phone, code },
      });
      cachedUser = res.data;
      return res.data;
    },
    removePhone: async () => {
      const res = await apiClient.request<UserProfile>({
        method: 'DELETE',
        path: '/api/v1/verification/phone',
      });
      cachedUser = res.data;
      return res.data;
    },
  };

  const users: UserRepository = {
    getProfile: async () => {
      const res = await apiClient.request<UserProfile>({
        method: 'GET',
        path: '/api/v1/users/me',
      });
      cachedUser = res.data;
      sessionProfileFreshAt = Date.now();
      return res.data;
    },
    fetchAuthenticatedProfile: async () => {
      if (cachedUser && Date.now() - sessionProfileFreshAt < 5_000) {
        return cachedUser;
      }
      const res = await apiClient.request<UserProfile>({
        method: 'GET',
        path: '/api/v1/users/me',
      });
      cachedUser = res.data;
      sessionProfileFreshAt = Date.now();
      return res.data;
    },
    syncVerifiedEmail: async () => undefined,
    updateDisplayName: async (name) => {
      const res = await apiClient.request<UserProfile>({
        method: 'PATCH',
        path: '/api/v1/users/me',
        body: { displayName: name },
      });
      cachedUser = res.data;
      sessionProfileFreshAt = Date.now();
      return res.data;
    },
    updateAvatar: async (avatarUrl) => {
      const res = await apiClient.request<UserProfile>({
        method: 'PATCH',
        path: '/api/v1/users/me',
        body: { avatarUrl },
      });
      cachedUser = res.data;
      sessionProfileFreshAt = Date.now();
      return res.data;
    },
  };

  const sessions: SessionRepository = {
    getCurrentSessionId: () => null,
    validateCurrentSession: async () => {
      const res = await apiClient.request<{ status: 'valid' | 'revoked' | 'expired' }>({
        method: 'GET',
        path: '/api/v1/sessions/current/status',
      });
      return res.data.status;
    },
    watchCurrentSession: () => () => undefined,
    listDevices: async () => {
      const res = await apiClient.request<SessionDevice[]>({
        method: 'GET',
        path: '/api/v1/devices',
      });
      return res.data;
    },
    signOutDevice: async (deviceId) => {
      const res = await apiClient.request<SessionDevice[]>({
        method: 'DELETE',
        path: `/api/v1/sessions/${encodeURIComponent(deviceId)}`,
      });
      return res.data;
    },
    signOutOtherDevices: async () => {
      const res = await apiClient.request<SessionDevice[]>({
        method: 'POST',
        path: '/api/v1/sessions/revoke-others',
      });
      return res.data;
    },
  };

  const security: SecurityRepository = {
    getSecurityState: async () => {
      const res = await apiClient.request<SecurityState>({
        method: 'GET',
        path: '/api/v1/security',
      });
      return res.data;
    },
    changePassword: async (newPassword) => {
      const res = await apiClient.request<SecurityState>({
        method: 'POST',
        path: '/api/v1/security/password',
        body: { newPassword },
      });
      return res.data;
    },
    startMfaSetup: async () => {
      const res = await apiClient.request<{ secretKey: string; otpauthUri: string }>({
        method: 'POST',
        path: '/api/v1/security/mfa/enroll',
      });
      return res.data;
    },
    confirmMfaSetup: async (code) => {
      const res = await apiClient.request<SecurityState>({
        method: 'POST',
        path: '/api/v1/security/mfa/confirm',
        body: { code },
      });
      return res.data;
    },
    disableMfa: async () => {
      const res = await apiClient.request<SecurityState>({
        method: 'DELETE',
        path: '/api/v1/security/mfa',
      });
      return res.data;
    },
    regenerateBackupCodes: async () => {
      const res = await apiClient.request<SecurityState>({
        method: 'POST',
        path: '/api/v1/security/mfa/backup-codes',
      });
      return res.data;
    },
    addPasskey: async (name) => {
      const res = await apiClient.request<PasskeyItem[]>({
        method: 'POST',
        path: '/api/v1/security/passkeys',
        body: { name },
      });
      return res.data;
    },
    renamePasskey: async (id, name) => {
      const res = await apiClient.request<PasskeyItem[]>({
        method: 'PATCH',
        path: `/api/v1/security/passkeys/${encodeURIComponent(id)}`,
        body: { name },
      });
      return res.data;
    },
    removePasskey: async (id) => {
      const res = await apiClient.request<PasskeyItem[]>({
        method: 'DELETE',
        path: `/api/v1/security/passkeys/${encodeURIComponent(id)}`,
      });
      return res.data;
    },
  };

  const preferences: PreferencesRepository = {
    getPreferences: async () => {
      const res = await apiClient.request<NotificationPreferences>({
        method: 'GET',
        path: '/api/v1/users/me/preferences',
      });
      return res.data;
    },
    updatePreferences: async (partial) => {
      const res = await apiClient.request<NotificationPreferences>({
        method: 'PATCH',
        path: '/api/v1/users/me/preferences',
        body: partial,
      });
      return res.data;
    },
    listConnectedProducts: async () => {
      const res = await apiClient.request<ConnectedProduct[]>({
        method: 'GET',
        path: '/api/v1/users/me/products',
      });
      return res.data;
    },
    disconnectProduct: async (productId) => {
      const res = await apiClient.request<ConnectedProduct[]>({
        method: 'DELETE',
        path: `/api/v1/users/me/products/${encodeURIComponent(productId)}`,
      });
      return res.data;
    },
    reconnectProduct: async (productId) => {
      const res = await apiClient.request<ConnectedProduct[]>({
        method: 'POST',
        path: `/api/v1/users/me/products/${encodeURIComponent(productId)}/reconnect`,
      });
      return res.data;
    },
    authorizeProduct: async (appId, scopes) => {
      const res = await apiClient.request<{ redirectUrl: string }>({
        method: 'POST',
        path: '/api/v1/auth/oauth/authorize',
        body: { appId, scopes },
      });
      return res.data;
    },
    getOAuthAuthorizeContext: async (params: OAuthAuthorizeRequestParams) => {
      const qs = new URLSearchParams({
        client_id: params.clientId,
        redirect_uri: params.redirectUri,
        response_type: params.responseType,
        scope: params.scope,
        state: params.state,
        code_challenge: params.codeChallenge,
        code_challenge_method: params.codeChallengeMethod,
      });
      if (params.nonce) qs.set('nonce', params.nonce);
      if (params.prompt) qs.set('prompt', params.prompt);

      const res = await apiClient.request<OAuthAuthorizeContext>({
        method: 'GET',
        path: `/api/v1/auth/oauth/authorize/context?${qs.toString()}`,
      });
      return res.data;
    },
    submitOAuthAuthorizeDecision: async (params) => {
      const res = await apiClient.request<{ redirectUrl: string }>({
        method: 'POST',
        path: '/api/v1/auth/oauth/authorize',
        body: params,
      });
      return res.data;
    },
    getPrivacyState: async () => {
      const res = await apiClient.request<{
        dataExport: DataExportState;
        deletion: AccountDeletionState;
      }>({
        method: 'GET',
        path: '/api/v1/users/me/privacy',
      });
      return res.data;
    },
    requestDataExport: async () => {
      const res = await apiClient.request<DataExportState>({
        method: 'POST',
        path: '/api/v1/users/me/privacy/export',
      });
      return res.data;
    },
    markDataExportReady: async () => {
      const res = await apiClient.request<DataExportState>({
        method: 'GET',
        path: '/api/v1/users/me/privacy/export/status',
      });
      return res.data;
    },
    downloadDataExport: async () => {
      const res = await apiClient.request<{ payload: string }>({
        method: 'GET',
        path: '/api/v1/users/me/privacy/export/download',
      });
      return res.data.payload;
    },
    generateExportPayload: () =>
      JSON.stringify(
        {
          exportedAt: new Date().toISOString(),
          account: cachedUser,
        },
        null,
        2
      ),
    scheduleAccountDeletion: async () => {
      const res = await apiClient.request<AccountDeletionState>({
        method: 'POST',
        path: '/api/v1/users/me/privacy/deletion',
      });
      return res.data;
    },
    cancelAccountDeletion: async () => {
      const res = await apiClient.request<AccountDeletionState>({
        method: 'DELETE',
        path: '/api/v1/users/me/privacy/deletion',
      });
      return res.data;
    },
  };

  return {
    providerKind: 'self-hosted',
    auth,
    verification,
    users,
    sessions,
    security,
    preferences,
    apiClient,
  };
}

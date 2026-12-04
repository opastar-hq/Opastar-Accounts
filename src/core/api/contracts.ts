import { AuthErrorCode } from '../../services/types';

export type BackendApiModule =
  | 'auth'
  | 'users'
  | 'sessions'
  | 'devices'
  | 'security'
  | 'recovery'
  | 'verification';

export type ApiAuthRequirement =
  | 'public'
  | 'authenticated'
  | 'verified_user'
  | 'recent_reauth';

export type ApiAuthorityStatus =
  | 'trusted_backend_active'
  | 'trusted_backend_planned';

export interface RateLimitPolicy {
  bucket: string;
  maxRequests: number;
  windowSeconds: number;
  keyBy: 'ip' | 'ip_and_identifier' | 'user_id';
}

export interface ApiEndpointSpec {
  id: string;
  module: BackendApiModule;
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  path: string;
  auth: ApiAuthRequirement;
  authorization: string;
  validationRules: string[];
  rateLimit: RateLimitPolicy;
  auditEvent: string;
  authority: ApiAuthorityStatus;
  notes: string;
}

export interface ApiErrorPayload {
  error: {
    code: AuthErrorCode;
    message: string;
    requestId?: string;
    retryAfterSeconds?: number;
  };
}

export interface ApiResponseEnvelope<T> {
  data: T;
  meta: {
    requestId: string;
    timestamp: string;
    apiVersion: 'v1';
  };
}

// Authentication API (/api/v1/auth)
export interface ResolveIdentifierRequest {
  identifier: string;
}
export interface ResolveIdentifierResponse {
  exists: boolean;
  requiresEmailChallenge: boolean;
}
export interface PasswordSignInRequest {
  identifier: string;
  password: string;
  rememberDevice: boolean;
}
export interface RegisterUserRequest {
  firstName: string;
  lastName?: string;
  birthDate: string;
  gender: 'female' | 'male' | 'rather_not_say' | 'custom';
  customGender?: string;
  username: string;
  recoveryEmail: string;
  password: string;
  acceptedTermsVersion: string;
  locale: 'en' | 'bn';
}
export interface OAuthAuthorizeRequest {
  clientId: string;
  redirectUri: string;
  scopes: string[];
  state: string;
  codeChallenge: string;
  codeChallengeMethod: 'S256';
}

// User Profile API (/api/v1/users)
export interface UpdateProfileRequest {
  displayName?: string;
  firstName?: string;
  lastName?: string | null;
  avatarUrl?: string | null;
  locale?: 'en' | 'bn';
}

// Session & Device APIs (/api/v1/sessions, /api/v1/devices)
export interface RevokeSessionResponse {
  sessionId: string;
  revokedAt: string;
  tokensRevoked: boolean;
}

// Security API (/api/v1/security)
export interface EnrollTotpResponse {
  otpauthUri: string;
  issuer: string;
}
export interface VerifyTotpRequest {
  code: string;
}
export interface PasskeyRegistrationFinishRequest {
  name: string;
  attestationResponse: Record<string, unknown>;
}

// Recovery & Verification APIs (/api/v1/recovery, /api/v1/verification)
export interface RecoverUsernameRequest {
  recoveryEmail: string;
}
export interface RequestEmailChangeRequest {
  newEmail: string;
}
export interface RequestPhoneVerificationRequest {
  phone: string;
}

export const BACKEND_API_ENDPOINTS: readonly ApiEndpointSpec[] = [
  {
    id: 'auth.resolveIdentifier',
    module: 'auth',
    method: 'POST',
    path: '/api/v1/auth/resolve-identifier',
    auth: 'public',
    authorization: 'Non-enumerating lookup; never reveals primary PII publicly.',
    validationRules: ['identifier: trimmed string, min 3, max 254'],
    rateLimit: { bucket: 'auth_resolve', maxRequests: 20, windowSeconds: 900, keyBy: 'ip' },
    auditEvent: 'auth.identifier.resolved',
    authority: 'trusted_backend_active',
    notes: 'Non-enumerating identifier check backed by Express rate limiting and PostgreSQL.',
  },
  {
    id: 'auth.signIn',
    module: 'auth',
    method: 'POST',
    path: '/api/v1/auth/signin',
    auth: 'public',
    authorization: 'Validates credentials and account status (locked/suspended/deleted).',
    validationRules: ['identifier: string(3..254)', 'password: string(1..128)', 'rememberDevice: boolean'],
    rateLimit: { bucket: 'auth_signin', maxRequests: 10, windowSeconds: 900, keyBy: 'ip_and_identifier' },
    auditEvent: 'auth.signin.attempted',
    authority: 'trusted_backend_planned',
    notes: 'Verifies Argon2id password hash against PostgreSQL users and issues httpOnly session cookie.',
  },
  {
    id: 'auth.register',
    module: 'auth',
    method: 'POST',
    path: '/api/v1/auth/register',
    auth: 'public',
    authorization: 'Creates account, enforces reserved username list, checks age >= 13 and required gender; never exposes birthDate/gender in public profiles or OIDC claims.',
    validationRules: ['firstName: string(1..100)', 'birthDate: YYYY-MM-DD (age >= 13)', 'gender: female|male|rather_not_say|custom', 'username: ^[a-z0-9]+(\\.[a-z0-9]+)*$ (3..48)', 'password: >=12 chars'],
    rateLimit: { bucket: 'auth_register', maxRequests: 5, windowSeconds: 3600, keyBy: 'ip' },
    auditEvent: 'auth.account.created',
    authority: 'trusted_backend_planned',
    notes: 'Transactional PostgreSQL insert into users, usernames, password_credentials, user_emails, and user_security_settings.',
  },
  {
    id: 'auth.signOut',
    module: 'auth',
    method: 'POST',
    path: '/api/v1/auth/signout',
    auth: 'authenticated',
    authorization: 'Self-only; revokes current session record.',
    validationRules: ['sessionId: optional string(1..128)'],
    rateLimit: { bucket: 'auth_signout', maxRequests: 30, windowSeconds: 300, keyBy: 'user_id' },
    auditEvent: 'auth.signout',
    authority: 'trusted_backend_planned',
    notes: 'Revokes PostgreSQL session row and clears httpOnly session cookie.',
  },
  {
    id: 'auth.oauthAuthorize',
    module: 'auth',
    method: 'POST',
    path: '/api/v1/auth/oauth/authorize',
    auth: 'verified_user',
    authorization: 'Verified user + validated registered client_id, redirect_uri, and PKCE.',
    validationRules: ['clientId: ^[a-zA-Z0-9_-]+$', 'scopes: non-empty array', 'codeChallengeMethod: S256'],
    rateLimit: { bucket: 'oauth_authorize', maxRequests: 20, windowSeconds: 600, keyBy: 'user_id' },
    auditEvent: 'oauth.consent.granted',
    authority: 'trusted_backend_planned',
    notes: 'Requires OIDC/OAuth authorization server configuration.',
  },
  {
    id: 'users.getMe',
    module: 'users',
    method: 'GET',
    path: '/api/v1/users/me',
    auth: 'verified_user',
    authorization: 'Owner-only (uid == authenticated subject).',
    validationRules: [],
    rateLimit: { bucket: 'users_read', maxRequests: 120, windowSeconds: 60, keyBy: 'user_id' },
    auditEvent: 'user.profile.read',
    authority: 'trusted_backend_planned',
    notes: 'Backed by PostgreSQL users table scoped to authenticated session user.',
  },
  {
    id: 'users.updateMe',
    module: 'users',
    method: 'PATCH',
    path: '/api/v1/users/me',
    auth: 'verified_user',
    authorization: 'Verified owner only; immutable fields (id, username, opastar_email) rejected.',
    validationRules: ['displayName: string(1..160)', 'avatarUrl: null | string(<=512)', 'locale: en|bn'],
    rateLimit: { bucket: 'users_write', maxRequests: 30, windowSeconds: 300, keyBy: 'user_id' },
    auditEvent: 'user.profile.updated',
    authority: 'trusted_backend_planned',
    notes: 'Enforced by backend validation and Prisma update allowlists.',
  },
  {
    id: 'sessions.list',
    module: 'sessions',
    method: 'GET',
    path: '/api/v1/sessions',
    auth: 'verified_user',
    authorization: 'Owner-only scoped query (user_id == uid).',
    validationRules: [],
    rateLimit: { bucket: 'sessions_read', maxRequests: 60, windowSeconds: 60, keyBy: 'user_id' },
    auditEvent: 'session.list.read',
    authority: 'trusted_backend_planned',
    notes: 'Reads active non-revoked, non-expired session records from PostgreSQL.',
  },
  {
    id: 'sessions.revokeOne',
    module: 'sessions',
    method: 'DELETE',
    path: '/api/v1/sessions/:sessionId',
    auth: 'verified_user',
    authorization: 'Owner-only; revokes PostgreSQL session immediately.',
    validationRules: ['sessionId: ^[a-zA-Z0-9_-]{1,128}$'],
    rateLimit: { bucket: 'sessions_revoke', maxRequests: 20, windowSeconds: 300, keyBy: 'user_id' },
    auditEvent: 'session.revoked',
    authority: 'trusted_backend_planned',
    notes: 'Marks target session row revoked in PostgreSQL and records security audit log.',
  },
  {
    id: 'sessions.revokeAllOthers',
    module: 'sessions',
    method: 'POST',
    path: '/api/v1/sessions/revoke-others',
    auth: 'verified_user',
    authorization: 'Owner-only; revokes all other sessions for user in PostgreSQL.',
    validationRules: ['currentSessionId: string(1..128)'],
    rateLimit: { bucket: 'sessions_revoke', maxRequests: 10, windowSeconds: 300, keyBy: 'user_id' },
    auditEvent: 'session.revoked_all_others',
    authority: 'trusted_backend_planned',
    notes: 'Revokes all other active user sessions in PostgreSQL.',
  },
  {
    id: 'devices.list',
    module: 'devices',
    method: 'GET',
    path: '/api/v1/devices',
    auth: 'verified_user',
    authorization: 'Owner-only device/session inventory.',
    validationRules: [],
    rateLimit: { bucket: 'devices_read', maxRequests: 60, windowSeconds: 60, keyBy: 'user_id' },
    auditEvent: 'device.list.read',
    authority: 'trusted_backend_planned',
    notes: 'Derived from PostgreSQL sessions table.',
  },
  {
    id: 'security.getState',
    module: 'security',
    method: 'GET',
    path: '/api/v1/security',
    auth: 'verified_user',
    authorization: 'Owner-only; never returns TOTP secrets or hashed backup codes.',
    validationRules: [],
    rateLimit: { bucket: 'security_read', maxRequests: 60, windowSeconds: 60, keyBy: 'user_id' },
    auditEvent: 'security.state.read',
    authority: 'trusted_backend_planned',
    notes: 'Reads sanitized security settings and security_audit_logs from PostgreSQL.',
  },
  {
    id: 'security.changePassword',
    module: 'security',
    method: 'POST',
    path: '/api/v1/security/password',
    auth: 'recent_reauth',
    authorization: 'Verified owner with recent authentication.',
    validationRules: ['newPassword: >=12 chars, <=128 chars'],
    rateLimit: { bucket: 'security_password', maxRequests: 5, windowSeconds: 900, keyBy: 'user_id' },
    auditEvent: 'security.password.changed',
    authority: 'trusted_backend_planned',
    notes: 'Rehashes password with Argon2id in PostgreSQL and dispatches Resend security alert.',
  },
  {
    id: 'security.mfaEnroll',
    module: 'security',
    method: 'POST',
    path: '/api/v1/security/mfa/enroll',
    auth: 'recent_reauth',
    authorization: 'Server-authoritative TOTP secret generation & encrypted storage.',
    validationRules: [],
    rateLimit: { bucket: 'security_mfa', maxRequests: 5, windowSeconds: 900, keyBy: 'user_id' },
    auditEvent: 'security.mfa.enroll_started',
    authority: 'trusted_backend_planned',
    notes: 'Handled on trusted Express backend using encrypted PostgreSQL storage.',
  },
  {
    id: 'security.passkeysRegister',
    module: 'security',
    method: 'POST',
    path: '/api/v1/security/passkeys',
    auth: 'recent_reauth',
    authorization: 'Server-authoritative WebAuthn challenge & attestation verification.',
    validationRules: ['name: string(1..80)', 'attestationResponse: WebAuthn payload'],
    rateLimit: { bucket: 'security_passkey', maxRequests: 10, windowSeconds: 900, keyBy: 'user_id' },
    auditEvent: 'security.passkey.registered',
    authority: 'trusted_backend_planned',
    notes: 'Requires server-side WebAuthn verifier.',
  },
  {
    id: 'recovery.username',
    module: 'recovery',
    method: 'POST',
    path: '/api/v1/recovery/username',
    auth: 'public',
    authorization: 'Always returns generic accepted response to prevent email enumeration.',
    validationRules: ['recoveryEmail: valid email(<=254)'],
    rateLimit: { bucket: 'recovery_username', maxRequests: 3, windowSeconds: 900, keyBy: 'ip_and_identifier' },
    auditEvent: 'recovery.username.requested',
    authority: 'trusted_backend_active',
    notes: 'Dispatches recovery email via Resend after private PostgreSQL lookup.',
  },
  {
    id: 'recovery.passwordReset',
    module: 'recovery',
    method: 'POST',
    path: '/api/v1/recovery/password-reset',
    auth: 'public',
    authorization: 'Non-enumerating reset trigger.',
    validationRules: ['email: valid email(<=254)'],
    rateLimit: { bucket: 'recovery_password', maxRequests: 5, windowSeconds: 900, keyBy: 'ip_and_identifier' },
    auditEvent: 'recovery.password.requested',
    authority: 'trusted_backend_planned',
    notes: 'Generates hashed single-use token in PostgreSQL and sends reset link via Resend.',
  },
  {
    id: 'verification.emailChangeRequest',
    module: 'verification',
    method: 'POST',
    path: '/api/v1/verification/email-change',
    auth: 'recent_reauth',
    authorization: 'Verified owner with recent password re-authentication.',
    validationRules: ['newEmail: valid email(<=254), distinct from current email'],
    rateLimit: { bucket: 'verification_email', maxRequests: 5, windowSeconds: 900, keyBy: 'user_id' },
    auditEvent: 'verification.email_change.requested',
    authority: 'trusted_backend_planned',
    notes: 'Creates hashed verification token in PostgreSQL and notifies via Resend.',
  },
  {
    id: 'verification.phoneRequest',
    module: 'verification',
    method: 'POST',
    path: '/api/v1/verification/phone',
    auth: 'recent_reauth',
    authorization: 'Verified owner; SMS OTP verification enforced server-side.',
    validationRules: ['phone: E.164 string(<=32)'],
    rateLimit: { bucket: 'verification_sms', maxRequests: 3, windowSeconds: 900, keyBy: 'user_id' },
    auditEvent: 'verification.phone.requested',
    authority: 'trusted_backend_planned',
    notes: 'Disabled until SMS provider integration is enabled.',
  },
];

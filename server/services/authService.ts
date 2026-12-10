import crypto from 'node:crypto';
import type { Request } from 'express';
import type { AuthSessionSnapshot } from '../../src/core/ports/infrastructure.ts';
import type { SignInResult, UserProfile } from '../../src/services/types.ts';
import {
  evaluateRegistrationPassword,
  validateUsername,
} from '../../src/services/registrationValidation.ts';
import type { ServerConfig } from '../config.ts';
import { hashSessionToken } from '../middleware/requireAuth.ts';
import { PostgresUserDirectory, type UserDirectoryPort } from '../ports/userDirectory.ts';
import {
  generateOpaqueToken,
  hashPasswordArgon2id,
  hmacSha256Hex,
  verifyPasswordArgon2id,
} from './cryptoService.ts';
import type { Prisma } from '../generated/prisma/client.ts';
import type { DatabaseService } from './databaseService.ts';
import type { OtpSecurityStore } from './otpStore.ts';
import {
  buildNewUserPersistenceRecord,
  validateRegistrationPayload,
} from './registrationValidator.ts';
import { findMatchingBackupCodeIndex, verifyTotpCode } from './totpService.ts';
import { VersionedAesGcmEncryptor } from './cryptoService.ts';
import {
  mapSafeUserRowToProfile,
  parseDeviceContext,
  SAFE_USER_PROFILE_SELECT,
} from './userMapper.ts';

const MAX_FAILED_PASSWORD_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000;
const DEFAULT_SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const REMEMBERED_SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const EMAIL_LINK_TOKEN_TTL_MS = 30 * 60 * 1000;
const PASSWORD_RESET_TTL_MS = 30 * 60 * 1000;
const MFA_CHALLENGE_TTL_MS = 5 * 60 * 1000;

export const MFA_CHALLENGE_COOKIE_NAME = 'opastar_mfa_challenge';

// Valid Argon2id dummy hash computed lazily once per process for constant-time missing-user sign-in checks
let cachedDummyHash: Promise<string> | null = null;
function getDummyPasswordHash(): Promise<string> {
  if (!cachedDummyHash) {
    cachedDummyHash = hashPasswordArgon2id(crypto.randomBytes(24).toString('hex'));
  }
  return cachedDummyHash;
}

export class DomainServiceError extends Error {
  readonly status: number;
  readonly code:
    | 'INVALID_CREDENTIALS'
    | 'RATE_LIMITED'
    | 'ACCOUNT_LOCKED'
    | 'INVALID_CODE'
    | 'EXPIRED_TOKEN'
    | 'REAUTH_REQUIRED'
    | 'SERVICE_UNAVAILABLE';
  readonly retryAfterSeconds?: number;

  constructor(
    status: number,
    code: DomainServiceError['code'],
    message: string,
    retryAfterSeconds?: number
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export interface RegisterAccountResult {
  userId: string;
  email: string;
  opastarEmail: string;
  displayName: string;
  rawSessionToken: string;
  sessionMaxAgeMs: number;
  verificationCode: string;
  verificationToken: string;
  otpExpiresInSeconds: number;
}

export interface SignInOutcome {
  result: SignInResult;
  rawSessionToken?: string;
  sessionMaxAgeMs?: number;
  mfaChallengeToken?: string;
  userId: string;
  primaryEmail: string;
  displayName: string;
}

function isPrismaUniqueError(error: unknown): { code?: string; target?: string[] } | null {
  if (!error || typeof error !== 'object') return null;
  const errObj = error as { code?: unknown; meta?: { target?: unknown } };
  if (errObj.code !== 'P2002') return null;
  const target = Array.isArray(errObj.meta?.target)
    ? errObj.meta.target.map(String)
    : undefined;
  return { code: 'P2002', target };
}

export class AuthService {
  private readonly config: ServerConfig;
  private readonly databaseService: DatabaseService;
  private readonly otpStore: OtpSecurityStore;
  private readonly userDirectory: UserDirectoryPort;
  private readonly encryptor: VersionedAesGcmEncryptor;

  constructor(deps: {
    config: ServerConfig;
    databaseService: DatabaseService;
    otpStore: OtpSecurityStore;
    userDirectory: UserDirectoryPort;
  }) {
    this.config = deps.config;
    this.databaseService = deps.databaseService;
    this.otpStore = deps.otpStore;
    this.userDirectory = deps.userDirectory;
    this.encryptor = new VersionedAesGcmEncryptor(deps.config.encryptionKeyRing);
  }

  private ensureDatabaseConfigured(): void {
    if (!this.databaseService.isConfigured()) {
      throw new DomainServiceError(
        503,
        'SERVICE_UNAVAILABLE',
        'PostgreSQL database is not configured in this environment yet.'
      );
    }
  }

  private runTransaction<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    if (typeof (this.databaseService as { withTransaction?: unknown }).withTransaction === 'function') {
      return this.databaseService.withTransaction(fn);
    }
    return this.databaseService.getClient().$transaction(fn, {
      maxWait: 10_000,
      timeout: 15_000,
    });
  }

  async checkUsernameAvailability(rawUsername: string): Promise<{ available: boolean }> {
    this.ensureDatabaseConfigured();

    const validation = validateUsername(rawUsername);
    if (!validation.valid || !validation.normalized) {
      return { available: false };
    }

    const prisma = this.databaseService.getClient();
    const existing = await prisma.username.findUnique({
      where: { username: validation.normalized },
      select: { username: true },
    });

    return { available: !existing };
  }

  async registerAccount(rawBody: unknown, req: Request): Promise<RegisterAccountResult> {
    this.ensureDatabaseConfigured();

    const validated = validateRegistrationPayload(rawBody);
    if (validated.ok === false) {
      throw new DomainServiceError(400, 'INVALID_CREDENTIALS', validated.message);
    }

    const data = validated.data;
    const prisma = this.databaseService.getClient();
    const normalizedRecoveryEmail = data.recoveryEmail.trim().toLowerCase();

    const [existingUsername, existingEmail] = await Promise.all([
      prisma.username.findUnique({
        where: { username: data.username },
        select: { username: true },
      }),
      prisma.userEmail.findUnique({
        where: { email: normalizedRecoveryEmail },
        select: { id: true },
      }),
    ]);

    if (existingUsername) {
      throw new DomainServiceError(
        409,
        'INVALID_CREDENTIALS',
        'That username is already taken. Try another.'
      );
    }
    if (existingEmail) {
      throw new DomainServiceError(
        409,
        'INVALID_CREDENTIALS',
        'An Opastar Account already uses this recovery email address.'
      );
    }

    const passwordHash = await hashPasswordArgon2id(data.password);
    const userPayload = buildNewUserPersistenceRecord(data);
    const deviceCtx = parseDeviceContext(req, this.config.sessionSecret);
    const rawSessionToken = generateOpaqueToken(32);
    const sessionTokenHash = hashSessionToken(this.config.sessionSecret, rawSessionToken);
    const rawVerificationToken = generateOpaqueToken(32);
    const verificationTokenHash = hmacSha256Hex(
      this.config.otpHashSecret,
      rawVerificationToken
    );
    const now = new Date();
    const sessionExpiresAt = new Date(now.getTime() + DEFAULT_SESSION_TTL_MS);

    let createdUserId = '';
    try {
      const created = await this.runTransaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            ...userPayload,
            usernameRecord: {
              create: {
                username: data.username,
                status: 'active',
              },
            },
            passwordCredential: {
              create: {
                passwordHash,
                hashVersion: 1,
                passwordUpdatedAt: now,
              },
            },
            emails: {
              create: {
                email: normalizedRecoveryEmail,
                emailType: 'recovery_primary',
                isPrimary: true,
                verifiedAt: null,
              },
            },
            securitySettings: {
              create: {
                securityAlerts: true,
                productUpdates: false,
              },
            },
            verificationTokens: {
              create: {
                targetEmail: normalizedRecoveryEmail,
                purpose: 'registration',
                tokenHash: verificationTokenHash,
                expiresAt: new Date(now.getTime() + EMAIL_LINK_TOKEN_TTL_MS),
              },
            },
            securityAuditLogs: {
              create: {
                actorType: 'user',
                eventType: 'Account created',
                outcome: 'Success',
                ipAddress: deviceCtx.ipAddress,
                userAgent: deviceCtx.userAgent,
                deviceSummary: deviceCtx.deviceName,
              },
            },
          },
          select: {
            id: true,
          },
        });

        const device = await tx.device.create({
          data: {
            userId: user.id,
            deviceFingerprintHash: deviceCtx.fingerprintHash,
            deviceName: deviceCtx.deviceName,
            deviceKind: deviceCtx.deviceKind,
            os: deviceCtx.os,
            browser: deviceCtx.browser,
            isTrusted: false,
            firstSeenAt: now,
            lastSeenAt: now,
          },
          select: { id: true },
        });

        await tx.session.create({
          data: {
            userId: user.id,
            deviceId: device.id,
            tokenHash: sessionTokenHash,
            ipAddress: deviceCtx.ipAddress,
            userAgent: deviceCtx.userAgent,
            authMethods: ['pwd'],
            lastReauthAt: now,
            lastActiveAt: now,
            expiresAt: sessionExpiresAt,
          },
        });

        return user;
      });
      createdUserId = created.id;
    } catch (error) {
      const uniqueErr = isPrismaUniqueError(error);
      if (uniqueErr) {
        const targetJoined = (uniqueErr.target ?? []).join(',').toLowerCase();
        if (targetJoined.includes('username') || targetJoined.includes('opastar_email')) {
          throw new DomainServiceError(
            409,
            'INVALID_CREDENTIALS',
            'That username is already taken. Try another.'
          );
        }
        throw new DomainServiceError(
          409,
          'INVALID_CREDENTIALS',
          'An account with this email already exists.'
        );
      }
      throw error;
    }

    const issuedOtp = await this.otpStore.issueCode(
      createdUserId,
      'email_verification',
      normalizedRecoveryEmail,
      now
    );

    if (issuedOtp.ok === false) {
      throw new DomainServiceError(
        429,
        'RATE_LIMITED',
        'Verification code was just issued. Try again shortly.',
        issuedOtp.retryAfterSeconds
      );
    }

    return {
      userId: createdUserId,
      email: normalizedRecoveryEmail,
      opastarEmail: data.opastarEmail,
      displayName: data.displayName,
      rawSessionToken,
      sessionMaxAgeMs: DEFAULT_SESSION_TTL_MS,
      verificationCode: issuedOtp.code,
      verificationToken: rawVerificationToken,
      otpExpiresInSeconds: issuedOtp.expiresInSeconds,
    };
  }

  async signInWithPassword(
    rawIdentifier: string,
    rawPassword: string,
    rememberDevice: boolean,
    req: Request
  ): Promise<SignInOutcome> {
    this.ensureDatabaseConfigured();

    if (typeof rawIdentifier !== 'string' || typeof rawPassword !== 'string') {
      throw new DomainServiceError(400, 'INVALID_CREDENTIALS', 'Enter your email or username and password.');
    }

    const trimmedIdentifier = rawIdentifier.trim();
    if (trimmedIdentifier.length < 3 || trimmedIdentifier.length > 254 || !rawPassword) {
      throw new DomainServiceError(400, 'INVALID_CREDENTIALS', 'Enter your email or username and password.');
    }

    const prisma = this.databaseService.getClient();
    const deviceCtx = parseDeviceContext(req, this.config.sessionSecret);
    const identifierType = trimmedIdentifier.includes('@')
      ? trimmedIdentifier.toLowerCase().endsWith('@opastar.com')
        ? 'opastar_email'
        : 'recovery_email'
      : 'username';

    let userRecord = await this.lookupUserForSignInFast(trimmedIdentifier);

    if (userRecord === undefined) {
      const resolved = await this.userDirectory.resolveByIdentifier(trimmedIdentifier);
      if (!resolved) {
        userRecord = null;
      } else {
        userRecord = await prisma.user.findUnique({
          where: { id: resolved.uid },
          select: {
            ...SAFE_USER_PROFILE_SELECT,
            status: true,
            deletionGraceEndsAt: true,
            passwordCredential: {
              select: {
                passwordHash: true,
                failedAttempts: true,
                lockedUntil: true,
              },
            },
            mfaMethods: {
              where: { methodType: 'totp', isEnabled: true },
              take: 1,
              select: { id: true },
            },
          },
        });
      }
    }

    if (!userRecord) {
      // Equalize timing on unknown account
      const dummyHash = await getDummyPasswordHash();
      await verifyPasswordArgon2id(dummyHash, rawPassword);
      throw new DomainServiceError(
        401,
        'INVALID_CREDENTIALS',
        'Incorrect email, username, or password.'
      );
    }

    if (!userRecord.passwordCredential) {
      throw new DomainServiceError(
        401,
        'INVALID_CREDENTIALS',
        'Incorrect email, username, or password.'
      );
    }

    if (userRecord.status === 'locked') {
      throw new DomainServiceError(
        423,
        'ACCOUNT_LOCKED',
        'This account is temporarily locked for security reasons.'
      );
    }
    if (userRecord.status !== 'active') {
      throw new DomainServiceError(
        403,
        'INVALID_CREDENTIALS',
        'This account is unavailable.'
      );
    }

    const now = new Date();
    if (
      userRecord.passwordCredential.lockedUntil &&
      userRecord.passwordCredential.lockedUntil > now
    ) {
      await prisma.loginHistory.create({
        data: {
          userId: userRecord.id,
          identifierType,
          authMethod: 'password',
          outcome: 'locked',
          failureReason: 'temporary_lockout',
          ipAddress: deviceCtx.ipAddress,
          userAgent: deviceCtx.userAgent,
        },
      });
      throw new DomainServiceError(
        423,
        'ACCOUNT_LOCKED',
        'Too many failed sign-in attempts. Your account is temporarily locked.'
      );
    }

    const validPassword = await verifyPasswordArgon2id(
      userRecord.passwordCredential.passwordHash,
      rawPassword
    );

    if (!validPassword) {
      const nextFailures = userRecord.passwordCredential.failedAttempts + 1;
      const shouldLock = nextFailures >= MAX_FAILED_PASSWORD_ATTEMPTS;
      const lockUntil = shouldLock ? new Date(now.getTime() + LOCKOUT_DURATION_MS) : null;

      await prisma.$transaction([
        prisma.passwordCredential.update({
          where: { userId: userRecord.id },
          data: {
            failedAttempts: nextFailures,
            ...(lockUntil ? { lockedUntil: lockUntil } : {}),
          },
        }),
        prisma.loginHistory.create({
          data: {
            userId: userRecord.id,
            identifierType,
            authMethod: 'password',
            outcome: shouldLock ? 'locked' : 'invalid_credentials',
            failureReason: 'wrong_password',
            ipAddress: deviceCtx.ipAddress,
            userAgent: deviceCtx.userAgent,
          },
        }),
        prisma.securityAuditLog.create({
          data: {
            userId: userRecord.id,
            actorType: 'user',
            eventType: shouldLock ? 'Account temporarily locked' : 'Failed sign-in attempt',
            outcome: shouldLock ? 'Blocked' : 'Warning',
            ipAddress: deviceCtx.ipAddress,
            userAgent: deviceCtx.userAgent,
            deviceSummary: deviceCtx.deviceName,
          },
        }),
      ]);

      if (shouldLock) {
        throw new DomainServiceError(
          423,
          'ACCOUNT_LOCKED',
          'Too many failed sign-in attempts. Your account is temporarily locked.'
        );
      }
      throw new DomainServiceError(
        401,
        'INVALID_CREDENTIALS',
        'Incorrect email, username, or password.'
      );
    }

    const primaryEmail = userRecord.emails[0];
    const emailVerified = Boolean(primaryEmail?.verifiedAt);
    const hasTotpEnabled = userRecord.mfaMethods.length > 0;

    // Cancel pending grace-period deletion upon authenticated sign-in, matching UI promise
    if (userRecord.deletionGraceEndsAt) {
      await prisma.user.update({
        where: { id: userRecord.id },
        data: { deletionGraceEndsAt: null },
      });
    }

    const needsFailureReset =
      userRecord.passwordCredential.failedAttempts > 0 ||
      userRecord.passwordCredential.lockedUntil !== null;

    if (emailVerified && hasTotpEnabled) {
      if (needsFailureReset) {
        await prisma.passwordCredential.update({
          where: { userId: userRecord.id },
          data: { failedAttempts: 0, lockedUntil: null },
        });
      }

      const challengeToken = this.signMfaChallengeToken({
        uid: userRecord.id,
        rememberDevice,
        exp: now.getTime() + MFA_CHALLENGE_TTL_MS,
      });

      return {
        result: {
          requiresMfa: true,
          requiresEmailVerification: false,
        },
        mfaChallengeToken: challengeToken,
        userId: userRecord.id,
        primaryEmail: primaryEmail?.email ?? userRecord.opastarEmail,
        displayName: userRecord.displayName,
      };
    }

    const sessionMaxAgeMs = rememberDevice
      ? REMEMBERED_SESSION_TTL_MS
      : DEFAULT_SESSION_TTL_MS;
    const rawSessionToken = await this.createAuthenticatedSession({
      userId: userRecord.id,
      rememberDevice,
      deviceCtx,
      identifierType,
      authMethods: ['pwd'],
      sessionMaxAgeMs,
      resetFailures: needsFailureReset,
    });

    const profile = mapSafeUserRowToProfile(userRecord);

    if (!emailVerified) {
      return {
        result: {
          requiresMfa: false,
          requiresEmailVerification: true,
        },
        rawSessionToken,
        sessionMaxAgeMs,
        userId: userRecord.id,
        primaryEmail: profile.email,
        displayName: profile.name,
      };
    }

    return {
      result: {
        requiresMfa: false,
        requiresEmailVerification: false,
        user: profile,
      },
      rawSessionToken,
      sessionMaxAgeMs,
      userId: userRecord.id,
      primaryEmail: profile.email,
      displayName: profile.name,
    };
  }

  private signMfaChallengeToken(payload: {
    uid: string;
    rememberDevice: boolean;
    exp: number;
  }): string {
    const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const sig = hmacSha256Hex(this.config.sessionSecret, `mfa:${body}`);
    return `${body}.${sig}`;
  }

  private verifyMfaChallengeToken(token: string): {
    uid: string;
    rememberDevice: boolean;
  } {
    const parts = token.split('.');
    if (parts.length !== 2) {
      throw new DomainServiceError(401, 'REAUTH_REQUIRED', 'Sign-in challenge expired. Please sign in again.');
    }
    const [body, sig] = parts;
    const expectedSig = hmacSha256Hex(this.config.sessionSecret, `mfa:${body}`);
    if (
      sig.length !== expectedSig.length ||
      !crypto.timingSafeEqual(Buffer.from(sig, 'utf8'), Buffer.from(expectedSig, 'utf8'))
    ) {
      throw new DomainServiceError(401, 'REAUTH_REQUIRED', 'Invalid sign-in challenge. Please sign in again.');
    }

    let parsed: { uid?: unknown; rememberDevice?: unknown; exp?: unknown };
    try {
      parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as {
        uid?: unknown;
        rememberDevice?: unknown;
        exp?: unknown;
      };
    } catch {
      throw new DomainServiceError(401, 'REAUTH_REQUIRED', 'Invalid sign-in challenge.');
    }

    if (
      typeof parsed.uid !== 'string' ||
      typeof parsed.exp !== 'number' ||
      parsed.exp <= Date.now()
    ) {
      throw new DomainServiceError(401, 'EXPIRED_TOKEN', 'Your verification session expired. Please sign in again.');
    }

    return {
      uid: parsed.uid,
      rememberDevice: Boolean(parsed.rememberDevice),
    };
  }

  private async lookupUserForMfaFast(uid: string) {
    const hasPool =
      typeof (this.databaseService as { getPool?: unknown }).getPool === 'function';
    if (!hasPool) {
      return undefined;
    }

    const sql = `
      SELECT
        u.id,
        u.opastar_email,
        u.display_name,
        u.avatar_url,
        u.phone,
        u.phone_verified_at,
        u.created_at,
        u.status,
        un.username,
        pe.email AS primary_email,
        pe.verified_at AS primary_email_verified_at,
        COALESCE(
          (
            SELECT json_agg(
              json_build_object(
                'id', mm.id,
                'methodType', mm.method_type,
                'secretEncrypted', mm.secret_encrypted,
                'backupCodeHashes', mm.backup_code_hashes
              )
            )
            FROM mfa_methods mm
            WHERE mm.user_id = u.id AND mm.is_enabled = true
          ),
          '[]'::json
        ) AS mfa_methods
      FROM users u
      LEFT JOIN usernames un ON un.user_id = u.id
      LEFT JOIN LATERAL (
        SELECT email, verified_at
        FROM user_emails
        WHERE user_id = u.id AND is_primary = true
        LIMIT 1
      ) pe ON true
      WHERE u.id = $1::uuid
      LIMIT 1;
    `;

    const pool = this.databaseService.getPool();
    const res = await pool.query<{
      id: string;
      opastar_email: string;
      display_name: string;
      avatar_url: string | null;
      phone: string | null;
      phone_verified_at: Date | string | null;
      created_at: Date | string;
      status: string;
      username: string | null;
      primary_email: string | null;
      primary_email_verified_at: Date | string | null;
      mfa_methods: Array<{
        id: string;
        methodType: string;
        secretEncrypted: string | null;
        backupCodeHashes: string[] | null;
      }>;
    }>(sql, [uid]);

    const row = res.rows[0];
    if (!row) return null;

    const toDateOrNull = (v: Date | string | null): Date | null =>
      v === null || v === undefined ? null : v instanceof Date ? v : new Date(v);

    return {
      id: row.id,
      opastarEmail: row.opastar_email,
      displayName: row.display_name,
      avatarUrl: row.avatar_url,
      phone: row.phone,
      phoneVerifiedAt: toDateOrNull(row.phone_verified_at),
      createdAt: toDateOrNull(row.created_at) ?? new Date(),
      status: row.status as 'active' | 'locked' | 'suspended' | 'deleted',
      usernameRecord: row.username ? { username: row.username } : null,
      emails: row.primary_email
        ? [
            {
              email: row.primary_email,
              verifiedAt: toDateOrNull(row.primary_email_verified_at),
            },
          ]
        : [],
      mfaMethods: Array.isArray(row.mfa_methods)
        ? row.mfa_methods.map((m) => ({
            id: m.id,
            methodType: m.methodType as 'totp' | 'backup_codes' | 'email_otp',
            secretEncrypted: m.secretEncrypted,
            backupCodeHashes: Array.isArray(m.backupCodeHashes) ? m.backupCodeHashes : [],
          }))
        : [],
    };
  }

  async completeMfaChallenge(params: {
    challengeToken: string;
    code: string;
    useBackupCode: boolean;
    req: Request;
  }): Promise<{
    user: UserProfile;
    rawSessionToken: string;
    sessionMaxAgeMs: number;
  }> {
    this.ensureDatabaseConfigured();

    const { uid, rememberDevice } = this.verifyMfaChallengeToken(params.challengeToken);
    const cleanCode = typeof params.code === 'string' ? params.code.trim() : '';
    if (!cleanCode) {
      throw new DomainServiceError(400, 'INVALID_CODE', 'Enter your verification code.');
    }

    const prisma = this.databaseService.getClient();
    let userRecord = await this.lookupUserForMfaFast(uid);
    if (userRecord === undefined) {
      userRecord = await prisma.user.findUnique({
        where: { id: uid },
        select: {
          ...SAFE_USER_PROFILE_SELECT,
          status: true,
          mfaMethods: {
            where: { isEnabled: true },
            select: {
              id: true,
              methodType: true,
              secretEncrypted: true,
              backupCodeHashes: true,
            },
          },
        },
      });
    }

    if (!userRecord || userRecord.status !== 'active') {
      throw new DomainServiceError(401, 'REAUTH_REQUIRED', 'Account is not available.');
    }

    const totpMethod = userRecord.mfaMethods.find((m) => m.methodType === 'totp');
    if (!totpMethod) {
      throw new DomainServiceError(400, 'INVALID_CODE', 'Authenticator 2-step verification is not active.');
    }

    const deviceCtx = parseDeviceContext(params.req, this.config.sessionSecret);
    let postVerifyTouchTotpId: string | null = null;

    if (params.useBackupCode) {
      const backupMethod = userRecord.mfaMethods.find((m) => m.methodType === 'backup_codes');
      const hashes = backupMethod?.backupCodeHashes ?? [];
      const matchedIndex = findMatchingBackupCodeIndex(
        this.config.otpHashSecret,
        uid,
        cleanCode,
        hashes
      );

      if (!backupMethod || matchedIndex === -1) {
        await prisma.loginHistory.create({
          data: {
            userId: uid,
            identifierType: 'mfa',
            authMethod: 'backup_code',
            outcome: 'mfa_failed',
            failureReason: 'invalid_backup_code',
            ipAddress: deviceCtx.ipAddress,
            userAgent: deviceCtx.userAgent,
          },
        });
        throw new DomainServiceError(400, 'INVALID_CODE', 'Invalid or already used backup code.');
      }

      const remaining = hashes.filter((_, idx) => idx !== matchedIndex);
      await prisma.mfaMethod.update({
        where: { id: backupMethod.id },
        data: {
          backupCodeHashes: remaining,
          lastUsedAt: new Date(),
        },
      });
    } else {
      if (!totpMethod.secretEncrypted) {
        throw new DomainServiceError(500, 'SERVICE_UNAVAILABLE', 'Authenticator secret unavailable.');
      }
      const decryptedSecret = this.encryptor.decrypt(
        totpMethod.secretEncrypted,
        `totp:${uid}`
      );
      if (!verifyTotpCode(decryptedSecret, cleanCode)) {
        await prisma.loginHistory.create({
          data: {
            userId: uid,
            identifierType: 'mfa',
            authMethod: 'totp',
            outcome: 'mfa_failed',
            failureReason: 'invalid_totp',
            ipAddress: deviceCtx.ipAddress,
            userAgent: deviceCtx.userAgent,
          },
        });
        throw new DomainServiceError(400, 'INVALID_CODE', 'Incorrect 6-digit authenticator code.');
      }
      postVerifyTouchTotpId = totpMethod.id;
    }

    const sessionMaxAgeMs = rememberDevice
      ? REMEMBERED_SESSION_TTL_MS
      : DEFAULT_SESSION_TTL_MS;

    const sessionPromise = this.createAuthenticatedSession({
      userId: uid,
      rememberDevice,
      deviceCtx,
      identifierType: 'mfa',
      authMethods: ['pwd', params.useBackupCode ? 'backup_code' : 'totp'],
      sessionMaxAgeMs,
      resetFailures: false,
    });

    const [rawSessionToken] = await Promise.all([
      sessionPromise,
      postVerifyTouchTotpId
        ? prisma.mfaMethod.update({
            where: { id: postVerifyTouchTotpId },
            data: { lastUsedAt: new Date() },
          })
        : Promise.resolve(),
    ]);

    return {
      user: mapSafeUserRowToProfile(userRecord),
      rawSessionToken,
      sessionMaxAgeMs,
    };
  }

  private async lookupUserForSignInFast(trimmedIdentifier: string) {
    const hasPool =
      typeof (this.databaseService as { getPool?: unknown }).getPool === 'function';
    if (!hasPool || !(this.userDirectory instanceof PostgresUserDirectory)) {
      return undefined;
    }

    const normalized = trimmedIdentifier.trim().toLowerCase();
    if (!normalized) return null;

    const whereClause = normalized.includes('@')
      ? normalized.endsWith('@opastar.com')
        ? `u.opastar_email = $1 AND u.status = 'active' AND un.username IS NOT NULL`
        : `EXISTS (
             SELECT 1 FROM user_emails ue_match
             WHERE ue_match.user_id = u.id AND ue_match.email = $1
           ) AND u.status = 'active' AND un.username IS NOT NULL`
      : `un.username = $1 AND un.status = 'active' AND u.status = 'active'`;

    const sql = `
      SELECT
        u.id,
        u.opastar_email,
        u.display_name,
        u.avatar_url,
        u.phone,
        u.phone_verified_at,
        u.created_at,
        u.status,
        u.deletion_grace_ends_at,
        un.username,
        pe.email AS primary_email,
        pe.verified_at AS primary_email_verified_at,
        pc.password_hash,
        pc.failed_attempts,
        pc.locked_until,
        mfa.id AS totp_method_id
      FROM users u
      LEFT JOIN usernames un ON un.user_id = u.id
      LEFT JOIN LATERAL (
        SELECT email, verified_at
        FROM user_emails
        WHERE user_id = u.id AND is_primary = true
        LIMIT 1
      ) pe ON true
      LEFT JOIN password_credentials pc ON pc.user_id = u.id
      LEFT JOIN LATERAL (
        SELECT id
        FROM mfa_methods
        WHERE user_id = u.id AND method_type = 'totp' AND is_enabled = true
        LIMIT 1
      ) mfa ON true
      WHERE ${whereClause}
      LIMIT 1;
    `;

    const pool = this.databaseService.getPool();
    const res = await pool.query<{
      id: string;
      opastar_email: string;
      display_name: string;
      avatar_url: string | null;
      phone: string | null;
      phone_verified_at: Date | string | null;
      created_at: Date | string;
      status: string;
      deletion_grace_ends_at: Date | string | null;
      username: string | null;
      primary_email: string | null;
      primary_email_verified_at: Date | string | null;
      password_hash: string | null;
      failed_attempts: number | null;
      locked_until: Date | string | null;
      totp_method_id: string | null;
    }>(sql, [normalized]);

    const row = res.rows[0];
    if (!row) return null;

    const toDateOrNull = (v: Date | string | null): Date | null =>
      v === null || v === undefined ? null : v instanceof Date ? v : new Date(v);

    return {
      id: row.id,
      opastarEmail: row.opastar_email,
      displayName: row.display_name,
      avatarUrl: row.avatar_url,
      phone: row.phone,
      phoneVerifiedAt: toDateOrNull(row.phone_verified_at),
      createdAt: toDateOrNull(row.created_at) ?? new Date(),
      status: row.status as 'active' | 'locked' | 'suspended' | 'deleted',
      deletionGraceEndsAt: toDateOrNull(row.deletion_grace_ends_at),
      usernameRecord: row.username ? { username: row.username } : null,
      emails: row.primary_email
        ? [
            {
              email: row.primary_email,
              verifiedAt: toDateOrNull(row.primary_email_verified_at),
            },
          ]
        : [],
      passwordCredential: row.password_hash
        ? {
            passwordHash: row.password_hash,
            failedAttempts: Number(row.failed_attempts ?? 0),
            lockedUntil: toDateOrNull(row.locked_until),
          }
        : null,
      mfaMethods: row.totp_method_id ? [{ id: row.totp_method_id }] : [],
    };
  }

  private async createAuthenticatedSession(params: {
    userId: string;
    rememberDevice: boolean;
    deviceCtx: ReturnType<typeof parseDeviceContext>;
    identifierType: string;
    authMethods: string[];
    sessionMaxAgeMs: number;
    resetFailures: boolean;
  }): Promise<string> {
    const rawSessionToken = generateOpaqueToken(32);
    const tokenHash = hashSessionToken(this.config.sessionSecret, rawSessionToken);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + params.sessionMaxAgeMs);

    await this.runTransaction(async (tx) => {
      if (params.resetFailures) {
        await tx.passwordCredential.update({
          where: { userId: params.userId },
          data: { failedAttempts: 0, lockedUntil: null },
        });
      }

      const device = await tx.device.upsert({
        where: {
          userId_deviceFingerprintHash: {
            userId: params.userId,
            deviceFingerprintHash: params.deviceCtx.fingerprintHash,
          },
        },
        update: {
          deviceName: params.deviceCtx.deviceName,
          deviceKind: params.deviceCtx.deviceKind,
          os: params.deviceCtx.os,
          browser: params.deviceCtx.browser,
          lastSeenAt: now,
          revokedAt: null,
          ...(params.rememberDevice
            ? {
                isTrusted: true,
                trustedUntil: new Date(now.getTime() + REMEMBERED_SESSION_TTL_MS),
              }
            : {}),
        },
        create: {
          userId: params.userId,
          deviceFingerprintHash: params.deviceCtx.fingerprintHash,
          deviceName: params.deviceCtx.deviceName,
          deviceKind: params.deviceCtx.deviceKind,
          os: params.deviceCtx.os,
          browser: params.deviceCtx.browser,
          isTrusted: params.rememberDevice,
          trustedUntil: params.rememberDevice
            ? new Date(now.getTime() + REMEMBERED_SESSION_TTL_MS)
            : null,
          firstSeenAt: now,
          lastSeenAt: now,
        },
        select: { id: true },
      });

      await Promise.all([
        tx.session.create({
          data: {
            userId: params.userId,
            deviceId: device.id,
            tokenHash,
            ipAddress: params.deviceCtx.ipAddress,
            userAgent: params.deviceCtx.userAgent,
            authMethods: params.authMethods,
            lastReauthAt: now,
            lastActiveAt: now,
            expiresAt,
          },
        }),
        tx.loginHistory.create({
          data: {
            userId: params.userId,
            deviceId: device.id,
            identifierType: params.identifierType,
            authMethod: params.authMethods.join('+'),
            outcome: 'success',
            ipAddress: params.deviceCtx.ipAddress,
            userAgent: params.deviceCtx.userAgent,
          },
        }),
        tx.securityAuditLog.create({
          data: {
            userId: params.userId,
            actorType: 'user',
            eventType: 'Signed in',
            outcome: 'Success',
            ipAddress: params.deviceCtx.ipAddress,
            userAgent: params.deviceCtx.userAgent,
            deviceSummary: params.deviceCtx.deviceName,
          },
        }),
      ]);
    });

    return rawSessionToken;
  }

  async getSessionSnapshotWithProfile(req: Request): Promise<{
    snapshot: AuthSessionSnapshot | null;
    user: UserProfile | null;
  }> {
    if (!this.databaseService.isConfigured()) {
      return { snapshot: null, user: null };
    }

    const cookies = (req.cookies ?? {}) as Record<string, unknown>;
    const rawToken =
      typeof cookies[this.config.sessionCookieName] === 'string'
        ? String(cookies[this.config.sessionCookieName]).trim()
        : '';

    if (!rawToken) return { snapshot: null, user: null };

    const prisma = this.databaseService.getClient();
    const tokenHash = hashSessionToken(this.config.sessionSecret, rawToken);
    const now = new Date();

    const session = await prisma.session.findUnique({
      where: { tokenHash },
      select: {
        revokedAt: true,
        expiresAt: true,
        user: {
          select: {
            ...SAFE_USER_PROFILE_SELECT,
            status: true,
          },
        },
      },
    });

    if (
      !session ||
      session.revokedAt !== null ||
      session.expiresAt <= now ||
      session.user.status !== 'active'
    ) {
      return { snapshot: null, user: null };
    }

    const primaryEmail = session.user.emails[0];
    const snapshot: AuthSessionSnapshot = {
      uid: session.user.id,
      email: primaryEmail?.email ?? session.user.opastarEmail,
      emailVerified: Boolean(primaryEmail?.verifiedAt),
      displayName: session.user.displayName,
    };

    const profile = mapSafeUserRowToProfile({
      id: session.user.id,
      opastarEmail: session.user.opastarEmail,
      displayName: session.user.displayName,
      avatarUrl: session.user.avatarUrl ?? null,
      phone: session.user.phone ?? null,
      phoneVerifiedAt: session.user.phoneVerifiedAt ?? null,
      createdAt:
        session.user.createdAt instanceof Date ? session.user.createdAt : new Date(),
      usernameRecord: session.user.usernameRecord ?? null,
      emails: session.user.emails,
    });

    return {
      snapshot,
      user: snapshot.emailVerified ? profile : null,
    };
  }

  async getSessionSnapshot(req: Request): Promise<AuthSessionSnapshot | null> {
    const { snapshot } = await this.getSessionSnapshotWithProfile(req);
    return snapshot;
  }

  async getCurrentSessionStatus(
    sessionId: string
  ): Promise<'valid' | 'revoked' | 'expired'> {
    this.ensureDatabaseConfigured();
    const prisma = this.databaseService.getClient();
    const session = await prisma.session.findUnique({
      where: { id: sessionId },
      select: {
        revokedAt: true,
        expiresAt: true,
        user: { select: { status: true } },
      },
    });

    if (!session || session.revokedAt !== null || session.user.status !== 'active') {
      return 'revoked';
    }
    if (session.expiresAt <= new Date()) {
      return 'expired';
    }
    return 'valid';
  }

  async signOutByRawToken(rawToken: string, req: Request): Promise<void> {
    if (!this.databaseService.isConfigured() || !rawToken) return;
    const prisma = this.databaseService.getClient();
    const tokenHash = hashSessionToken(this.config.sessionSecret, rawToken);
    const now = new Date();
    const deviceCtx = parseDeviceContext(req, this.config.sessionSecret);

    const existing = await prisma.session.findUnique({
      where: { tokenHash },
      select: { id: true, userId: true, revokedAt: true },
    });
    if (!existing || existing.revokedAt !== null) return;

    const txOps: Array<any> = [
      prisma.session.update({
        where: { id: existing.id },
        data: { revokedAt: now },
      }),
      prisma.securityAuditLog.create({
        data: {
          userId: existing.userId,
          actorType: 'user',
          eventType: 'Signed out',
          outcome: 'Success',
          ipAddress: deviceCtx.ipAddress,
          userAgent: deviceCtx.userAgent,
          deviceSummary: deviceCtx.deviceName,
        },
      }),
    ];

    if (
      'oAuthRefreshToken' in prisma &&
      prisma.oAuthRefreshToken &&
      typeof prisma.oAuthRefreshToken.updateMany === 'function'
    ) {
      txOps.push(
        prisma.oAuthRefreshToken.updateMany({
          where: {
            userId: existing.userId,
            sessionId: existing.id,
            revokedAt: null,
          },
          data: {
            revokedAt: now,
            revokedReason: 'central_signout',
          },
        })
      );
    }

    await prisma.$transaction(txOps);
  }

  async reauthenticate(
    userId: string,
    sessionId: string,
    currentPassword: string
  ): Promise<void> {
    this.ensureDatabaseConfigured();
    if (typeof currentPassword !== 'string' || !currentPassword) {
      throw new DomainServiceError(400, 'INVALID_CREDENTIALS', 'Enter your current password.');
    }

    const prisma = this.databaseService.getClient();
    const cred = await prisma.passwordCredential.findUnique({
      where: { userId },
      select: { passwordHash: true },
    });

    if (!cred) {
      throw new DomainServiceError(401, 'INVALID_CREDENTIALS', 'Incorrect password.');
    }

    const valid = await verifyPasswordArgon2id(cred.passwordHash, currentPassword);
    if (!valid) {
      throw new DomainServiceError(401, 'INVALID_CREDENTIALS', 'Incorrect password.');
    }

    await prisma.session.update({
      where: { id: sessionId },
      data: { lastReauthAt: new Date() },
    });
  }

  async getEmailVerificationStatus(
    userId: string
  ): Promise<{ verified: boolean; user?: UserProfile }> {
    this.ensureDatabaseConfigured();
    const prisma = this.databaseService.getClient();

    const userRow = await prisma.user.findUnique({
      where: { id: userId },
      select: SAFE_USER_PROFILE_SELECT,
    });

    if (!userRow) {
      throw new DomainServiceError(404, 'REAUTH_REQUIRED', 'Account not found.');
    }

    const profile = mapSafeUserRowToProfile(userRow);
    return profile.emailVerified
      ? { verified: true, user: profile }
      : { verified: false };
  }

  async createVerificationLinkToken(
    userId: string,
    targetEmail: string,
    purpose: 'registration' | 'email_change' = 'registration'
  ): Promise<string> {
    this.ensureDatabaseConfigured();
    const prisma = this.databaseService.getClient();
    const rawToken = generateOpaqueToken(32);
    const tokenHash = hmacSha256Hex(this.config.otpHashSecret, rawToken);
    const now = new Date();

    await prisma.$transaction([
      prisma.verificationToken.updateMany({
        where: {
          userId,
          purpose,
          consumedAt: null,
        },
        data: { consumedAt: now },
      }),
      prisma.verificationToken.create({
        data: {
          userId,
          targetEmail: targetEmail.trim().toLowerCase(),
          purpose,
          tokenHash,
          expiresAt: new Date(now.getTime() + EMAIL_LINK_TOKEN_TTL_MS),
        },
      }),
    ]);

    return rawToken;
  }

  async markPrimaryEmailVerified(userId: string, req: Request): Promise<UserProfile> {
    this.ensureDatabaseConfigured();
    const prisma = this.databaseService.getClient();
    const now = new Date();
    const deviceCtx = parseDeviceContext(req, this.config.sessionSecret);

    const updatedUser = await this.runTransaction(async (tx) => {
      await tx.userEmail.updateMany({
        where: { userId, isPrimary: true, verifiedAt: null },
        data: { verifiedAt: now },
      });

      await tx.verificationToken.updateMany({
        where: { userId, purpose: 'registration', consumedAt: null },
        data: { consumedAt: now },
      });

      await tx.securityAuditLog.create({
        data: {
          userId,
          actorType: 'user',
          eventType: 'Recovery email verified',
          outcome: 'Success',
          ipAddress: deviceCtx.ipAddress,
          userAgent: deviceCtx.userAgent,
          deviceSummary: deviceCtx.deviceName,
        },
      });

      return tx.user.findUnique({
        where: { id: userId },
        select: SAFE_USER_PROFILE_SELECT,
      });
    });

    if (!updatedUser) {
      throw new DomainServiceError(404, 'REAUTH_REQUIRED', 'Account not found.');
    }

    return mapSafeUserRowToProfile(updatedUser);
  }

  async confirmEmailVerificationToken(
    rawToken: string,
    req: Request
  ): Promise<{ verified: true; user: UserProfile; purpose: 'registration' | 'email_change' }> {
    this.ensureDatabaseConfigured();
    if (typeof rawToken !== 'string' || rawToken.trim().length < 16) {
      throw new DomainServiceError(400, 'EXPIRED_TOKEN', 'Verification link is invalid or expired.');
    }

    const prisma = this.databaseService.getClient();
    const tokenHash = hmacSha256Hex(this.config.otpHashSecret, rawToken.trim());
    const now = new Date();
    const deviceCtx = parseDeviceContext(req, this.config.sessionSecret);

    const tokenRecord = await prisma.verificationToken.findUnique({
      where: { tokenHash },
      select: {
        id: true,
        userId: true,
        targetEmail: true,
        purpose: true,
        expiresAt: true,
        consumedAt: true,
      },
    });

    if (
      !tokenRecord ||
      tokenRecord.consumedAt !== null ||
      tokenRecord.expiresAt <= now
    ) {
      throw new DomainServiceError(
        400,
        'EXPIRED_TOKEN',
        'This verification link has expired or already been used.'
      );
    }

    const updatedUser = await this.runTransaction(async (tx) => {
      const consumed = await tx.verificationToken.updateMany({
        where: {
          id: tokenRecord.id,
          consumedAt: null,
          expiresAt: { gt: now },
        },
        data: { consumedAt: now },
      });

      if (consumed.count !== 1) {
        throw new DomainServiceError(
          400,
          'EXPIRED_TOKEN',
          'This verification link has already been used.'
        );
      }

      if (tokenRecord.purpose === 'email_change') {
        const collision = await tx.userEmail.findFirst({
          where: {
            email: tokenRecord.targetEmail,
            userId: { not: tokenRecord.userId },
          },
          select: { id: true },
        });
        if (collision) {
          throw new DomainServiceError(
            409,
            'INVALID_CREDENTIALS',
            'That email address is already linked to another account.'
          );
        }

        await tx.userEmail.updateMany({
          where: { userId: tokenRecord.userId, isPrimary: true },
          data: {
            email: tokenRecord.targetEmail,
            verifiedAt: now,
          },
        });
      } else {
        await tx.userEmail.updateMany({
          where: {
            userId: tokenRecord.userId,
            email: tokenRecord.targetEmail,
          },
          data: { verifiedAt: now },
        });
      }

      await tx.securityAuditLog.create({
        data: {
          userId: tokenRecord.userId,
          actorType: 'user',
          eventType:
            tokenRecord.purpose === 'email_change'
              ? 'Primary email updated'
              : 'Recovery email verified',
          outcome: 'Success',
          ipAddress: deviceCtx.ipAddress,
          userAgent: deviceCtx.userAgent,
          deviceSummary: deviceCtx.deviceName,
        },
      });

      return tx.user.findUnique({
        where: { id: tokenRecord.userId },
        select: SAFE_USER_PROFILE_SELECT,
      });
    });

    if (!updatedUser) {
      throw new DomainServiceError(404, 'REAUTH_REQUIRED', 'Account not found.');
    }

    return {
      verified: true,
      user: mapSafeUserRowToProfile(updatedUser),
      purpose: tokenRecord.purpose === 'email_change' ? 'email_change' : 'registration',
    };
  }

  async createPasswordResetChallenge(
    identifier: string,
    req: Request
  ): Promise<{ userId: string; toEmail: string; displayName: string; rawToken: string } | null> {
    this.ensureDatabaseConfigured();

    const resolved = await this.userDirectory.resolveByIdentifier(identifier);
    if (!resolved || !resolved.primaryRecoveryEmail) {
      return null;
    }

    const prisma = this.databaseService.getClient();
    const user = await prisma.user.findUnique({
      where: { id: resolved.uid },
      select: { id: true, displayName: true, status: true },
    });

    if (!user || user.status !== 'active') return null;

    const rawToken = generateOpaqueToken(32);
    const tokenHash = hmacSha256Hex(this.config.otpHashSecret, rawToken);
    const now = new Date();
    const deviceCtx = parseDeviceContext(req, this.config.sessionSecret);

    await prisma.$transaction([
      prisma.recoveryToken.updateMany({
        where: {
          userId: user.id,
          purpose: 'password_reset',
          consumedAt: null,
        },
        data: { consumedAt: now },
      }),
      prisma.recoveryToken.create({
        data: {
          userId: user.id,
          purpose: 'password_reset',
          tokenHash,
          requestedIp: deviceCtx.ipAddress,
          expiresAt: new Date(now.getTime() + PASSWORD_RESET_TTL_MS),
        },
      }),
    ]);

    return {
      userId: user.id,
      toEmail: resolved.primaryRecoveryEmail,
      displayName: user.displayName,
      rawToken,
    };
  }

  async confirmPasswordReset(params: {
    token: string;
    newPassword: string;
    req: Request;
  }): Promise<{ userId: string; email: string; displayName: string }> {
    this.ensureDatabaseConfigured();

    if (typeof params.token !== 'string' || params.token.trim().length < 16) {
      throw new DomainServiceError(400, 'EXPIRED_TOKEN', 'Password reset link is invalid or expired.');
    }

    if (typeof params.newPassword !== 'string') {
      throw new DomainServiceError(400, 'INVALID_CREDENTIALS', 'Enter a valid new password.');
    }

    const pwEval = evaluateRegistrationPassword(params.newPassword);
    if (pwEval.error) {
      throw new DomainServiceError(400, 'INVALID_CREDENTIALS', pwEval.error);
    }

    const prisma = this.databaseService.getClient();
    const tokenHash = hmacSha256Hex(this.config.otpHashSecret, params.token.trim());
    const now = new Date();
    const deviceCtx = parseDeviceContext(params.req, this.config.sessionSecret);

    const record = await prisma.recoveryToken.findUnique({
      where: { tokenHash },
      select: {
        id: true,
        userId: true,
        purpose: true,
        expiresAt: true,
        consumedAt: true,
      },
    });

    if (
      !record ||
      record.purpose !== 'password_reset' ||
      record.consumedAt !== null ||
      record.expiresAt <= now
    ) {
      throw new DomainServiceError(
        400,
        'EXPIRED_TOKEN',
        'Password reset links expire after 30 minutes or once used.'
      );
    }

    const passwordHash = await hashPasswordArgon2id(params.newPassword);

    const updated = await this.runTransaction(async (tx) => {
      const consumed = await tx.recoveryToken.updateMany({
        where: {
          id: record.id,
          consumedAt: null,
          expiresAt: { gt: now },
        },
        data: { consumedAt: now },
      });

      if (consumed.count !== 1) {
        throw new DomainServiceError(
          400,
          'EXPIRED_TOKEN',
          'This password reset link has already been used.'
        );
      }

      await tx.passwordCredential.update({
        where: { userId: record.userId },
        data: {
          passwordHash,
          failedAttempts: 0,
          lockedUntil: null,
          passwordUpdatedAt: now,
        },
      });

      await tx.session.updateMany({
        where: { userId: record.userId, revokedAt: null },
        data: { revokedAt: now },
      });

      await tx.securityAuditLog.create({
        data: {
          userId: record.userId,
          actorType: 'user',
          eventType: 'Password reset via recovery link',
          outcome: 'Success',
          ipAddress: deviceCtx.ipAddress,
          userAgent: deviceCtx.userAgent,
          deviceSummary: deviceCtx.deviceName,
        },
      });

      return tx.user.findUnique({
        where: { id: record.userId },
        select: SAFE_USER_PROFILE_SELECT,
      });
    });

    if (!updated) {
      throw new DomainServiceError(404, 'REAUTH_REQUIRED', 'Account not found.');
    }

    const profile = mapSafeUserRowToProfile(updated);
    return {
      userId: profile.id,
      email: profile.email,
      displayName: profile.name,
    };
  }
}

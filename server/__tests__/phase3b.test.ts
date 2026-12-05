import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import test from 'node:test';
import { createOpastarApp } from '../app.ts';
import { loadServerConfig } from '../config.ts';
import { MemoryRateLimitStore } from '../middleware/rateLimit.ts';
import { PostgresUserDirectory } from '../ports/userDirectory.ts';
import type { DatabaseService } from '../services/databaseService.ts';
import { EmailService } from '../services/emailService.ts';
import type { EmailMessage, EmailTransport } from '../services/emailTransports.ts';
import { InMemoryOtpChallengeBackend, OtpSecurityStore } from '../services/otpStore.ts';
import { computeTotpCode } from '../services/totpService.ts';
import { resolvePublicOriginFromRequest } from '../services/userMapper.ts';
import vercelHandler from '../../api/index.mts';

interface StoredUser {
  id: string;
  opastarEmail: string;
  firstName: string;
  lastName: string | null;
  displayName: string;
  birthDate: Date;
  gender: string;
  customGender: string | null;
  avatarUrl: string | null;
  phone: string | null;
  phoneVerifiedAt: Date | null;
  status: 'active' | 'locked' | 'deleted';
  locale: 'en' | 'bn';
  acceptedTermsVersion: string;
  deletionGraceEndsAt: Date | null;
  createdAt: Date;
}

interface StoredUsername {
  userId: string;
  username: string;
  status: string;
}

interface StoredPasswordCredential {
  userId: string;
  passwordHash: string;
  hashVersion: number;
  failedAttempts: number;
  lockedUntil: Date | null;
  passwordUpdatedAt: Date;
}

interface StoredUserEmail {
  id: string;
  userId: string;
  email: string;
  emailType: string;
  isPrimary: boolean;
  verifiedAt: Date | null;
}

interface StoredSecuritySetting {
  userId: string;
  securityAlerts: boolean;
  productUpdates: boolean;
  dataExportStatus: 'idle' | 'pending' | 'ready';
  dataExportRequestedAt: Date | null;
  dataExportFileLabel: string | null;
}

interface StoredVerificationToken {
  id: string;
  userId: string;
  targetEmail: string;
  purpose: string;
  tokenHash: string;
  expiresAt: Date;
  consumedAt: Date | null;
}

interface StoredRecoveryToken {
  id: string;
  userId: string;
  purpose: string;
  tokenHash: string;
  requestedIp: string;
  expiresAt: Date;
  consumedAt: Date | null;
}

interface StoredDevice {
  id: string;
  userId: string;
  deviceFingerprintHash: string;
  deviceName: string;
  deviceKind: 'laptop' | 'phone' | 'tablet';
  os: string;
  browser: string;
  isTrusted: boolean;
  trustedUntil: Date | null;
  firstSeenAt: Date;
  lastSeenAt: Date;
  revokedAt: Date | null;
}

interface StoredSession {
  id: string;
  userId: string;
  deviceId: string;
  tokenHash: string;
  ipAddress: string;
  userAgent: string;
  authMethods: string[];
  lastReauthAt: Date;
  lastActiveAt: Date;
  expiresAt: Date;
  revokedAt: Date | null;
}

interface StoredMfaMethod {
  id: string;
  userId: string;
  methodType: string;
  label: string;
  secretEncrypted: string | null;
  backupCodeHashes: string[];
  isEnabled: boolean;
  verifiedAt: Date | null;
  lastUsedAt: Date | null;
}

interface StoredAuditLog {
  id: string;
  userId: string;
  actorType: string;
  eventType: string;
  outcome: string;
  clientId?: string | null;
  ipAddress: string;
  userAgent: string;
  deviceSummary: string;
  createdAt: Date;
}

interface StoredOAuthClient {
  id: string;
  clientId: string;
  name: string;
  domain: string;
  href: string;
  description: string;
  isFirstParty: boolean;
  allowedScopes: string[];
  status: 'active' | 'coming_soon' | 'disabled';
  createdAt: Date;
}

interface StoredConsent {
  userId: string;
  clientId: string;
  grantedScopes: string[];
  status: 'active' | 'revoked';
  grantedAt: Date;
  revokedAt: Date | null;
  lastUsedAt: Date | null;
}

function createTestHarness(envOverrides?: Record<string, string>) {
  const users: StoredUser[] = [];
  const usernames: StoredUsername[] = [];
  const passwordCredentials: StoredPasswordCredential[] = [];
  const userEmails: StoredUserEmail[] = [];
  const securitySettings: StoredSecuritySetting[] = [];
  const verificationTokens: StoredVerificationToken[] = [];
  const recoveryTokens: StoredRecoveryToken[] = [];
  const devices: StoredDevice[] = [];
  const sessions: StoredSession[] = [];
  const mfaMethods: StoredMfaMethod[] = [];
  const auditLogs: StoredAuditLog[] = [];
  const loginHistory: Array<Record<string, unknown>> = [];
  const oauthClients: StoredOAuthClient[] = [
    {
      id: 'oc-1',
      clientId: 'opastar-web',
      name: 'Opastar Web',
      domain: 'opastar.com',
      href: 'https://opastar.com',
      description: 'Unified workspace',
      isFirstParty: true,
      allowedScopes: ['openid', 'profile', 'email'],
      status: 'active',
      createdAt: new Date(),
    },
  ];
  const userConsents: StoredConsent[] = [];

  function projectUser(user: StoredUser, select?: Record<string, unknown>): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    if (!select) return { ...user };
    for (const [key, val] of Object.entries(select)) {
      if (!val) continue;
      if (key === 'usernameRecord') {
        const uName = usernames.find((u) => u.userId === user.id) ?? null;
        out.usernameRecord = uName ? { username: uName.username, status: uName.status } : null;
      } else if (key === 'emails') {
        const primary = userEmails.filter((e) => e.userId === user.id && e.isPrimary);
        out.emails = primary.map((e) => ({ email: e.email, verifiedAt: e.verifiedAt }));
      } else if (key === 'passwordCredential') {
        out.passwordCredential = passwordCredentials.find((p) => p.userId === user.id) ?? null;
      } else if (key === 'mfaMethods') {
        const selObj = val as { where?: { isEnabled?: boolean; methodType?: string } };
        out.mfaMethods = mfaMethods.filter((m) => {
          if (m.userId !== user.id) return false;
          if (selObj.where?.isEnabled !== undefined && m.isEnabled !== selObj.where.isEnabled) {
            return false;
          }
          if (selObj.where?.methodType !== undefined && m.methodType !== selObj.where.methodType) {
            return false;
          }
          return true;
        });
      } else {
        out[key] = (user as unknown as Record<string, unknown>)[key];
      }
    }
    return out;
  }

  const fakePrisma: Record<string, unknown> = {
    user: {
      findUnique: async ({ where, select }: { where: { id?: string; opastarEmail?: string }; select?: Record<string, unknown> }) => {
        const found = users.find(
          (u) => (where.id && u.id === where.id) || (where.opastarEmail && u.opastarEmail === where.opastarEmail)
        );
        return found ? projectUser(found, select) : null;
      },
      create: async ({ data, select }: { data: Record<string, unknown>; select?: Record<string, unknown> }) => {
        const userId = crypto.randomUUID();
        const user: StoredUser = {
          id: userId,
          opastarEmail: String(data.opastarEmail),
          firstName: String(data.firstName),
          lastName: data.lastName ? String(data.lastName) : null,
          displayName: String(data.displayName),
          birthDate: data.birthDate as Date,
          gender: String(data.gender),
          customGender: data.customGender ? String(data.customGender) : null,
          avatarUrl: null,
          phone: null,
          phoneVerifiedAt: null,
          status: 'active',
          locale: (data.locale as 'en' | 'bn') || 'en',
          acceptedTermsVersion: String(data.acceptedTermsVersion),
          deletionGraceEndsAt: null,
          createdAt: new Date(),
        };
        users.push(user);

        const nested = data as {
          usernameRecord?: { create: { username: string; status: string } };
          passwordCredential?: { create: { passwordHash: string; hashVersion: number; passwordUpdatedAt: Date } };
          emails?: { create: { email: string; emailType: string; isPrimary: boolean; verifiedAt: Date | null } };
          securitySettings?: { create: { securityAlerts: boolean; productUpdates: boolean } };
          verificationTokens?: { create: { targetEmail: string; purpose: string; tokenHash: string; expiresAt: Date } };
          securityAuditLogs?: { create: Record<string, unknown> };
        };

        if (nested.usernameRecord) {
          usernames.push({ userId, ...nested.usernameRecord.create });
        }
        if (nested.passwordCredential) {
          passwordCredentials.push({
            userId,
            ...nested.passwordCredential.create,
            failedAttempts: 0,
            lockedUntil: null,
          });
        }
        if (nested.emails) {
          userEmails.push({ id: crypto.randomUUID(), userId, ...nested.emails.create });
        }
        if (nested.securitySettings) {
          securitySettings.push({
            userId,
            ...nested.securitySettings.create,
            dataExportStatus: 'idle',
            dataExportRequestedAt: null,
            dataExportFileLabel: null,
          });
        }
        if (nested.verificationTokens) {
          verificationTokens.push({
            id: crypto.randomUUID(),
            userId,
            ...nested.verificationTokens.create,
            consumedAt: null,
          });
        }
        if (nested.securityAuditLogs) {
          auditLogs.push({
            id: crypto.randomUUID(),
            userId,
            actorType: String(nested.securityAuditLogs.create.actorType),
            eventType: String(nested.securityAuditLogs.create.eventType),
            outcome: String(nested.securityAuditLogs.create.outcome),
            ipAddress: String(nested.securityAuditLogs.create.ipAddress),
            userAgent: String(nested.securityAuditLogs.create.userAgent),
            deviceSummary: String(nested.securityAuditLogs.create.deviceSummary),
            createdAt: new Date(),
          });
        }

        return projectUser(user, select);
      },
      update: async ({ where, data, select }: { where: { id: string }; data: Record<string, unknown>; select?: Record<string, unknown> }) => {
        const user = users.find((u) => u.id === where.id);
        if (!user) throw new Error('User not found');
        Object.assign(user, data);
        return projectUser(user, select);
      },
    },
    username: {
      findUnique: async ({ where }: { where: { username: string } }) => {
        const found = usernames.find((u) => u.username === where.username);
        if (!found) return null;
        const user = users.find((usr) => usr.id === found.userId)!;
        return {
          ...found,
          user: projectUser(user, { id: true, opastarEmail: true, status: true, emails: true }),
        };
      },
    },
    passwordCredential: {
      findUnique: async ({ where }: { where: { userId: string } }) =>
        passwordCredentials.find((p) => p.userId === where.userId) ?? null,
      update: async ({ where, data }: { where: { userId: string }; data: Record<string, unknown> }) => {
        const found = passwordCredentials.find((p) => p.userId === where.userId);
        if (!found) throw new Error('Cred not found');
        Object.assign(found, data);
        return found;
      },
    },
    userEmail: {
      findUnique: async ({ where }: { where: { email: string } }) => {
        const found = userEmails.find((e) => e.email === where.email);
        if (!found) return null;
        const user = users.find((u) => u.id === found.userId)!;
        return {
          ...found,
          user: projectUser(user, { id: true, opastarEmail: true, status: true, usernameRecord: true, emails: true }),
        };
      },
      findFirst: async ({ where }: { where: { email?: string; userId?: { not?: string } } }) =>
        userEmails.find(
          (e) => (!where.email || e.email === where.email) && (!where.userId?.not || e.userId !== where.userId.not)
        ) ?? null,
      findMany: async ({ where }: { where: { email: string } }) =>
        userEmails
          .filter((e) => e.email === where.email)
          .map((e) => {
            const user = users.find((u) => u.id === e.userId)!;
            return {
              user: projectUser(user, { usernameRecord: true }),
            };
          }),
      updateMany: async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
        let count = 0;
        for (const row of userEmails) {
          if (where.userId && row.userId !== where.userId) continue;
          if (where.isPrimary !== undefined && row.isPrimary !== where.isPrimary) continue;
          if (where.email && row.email !== where.email) continue;
          if (where.verifiedAt === null && row.verifiedAt !== null) continue;
          Object.assign(row, data);
          count += 1;
        }
        return { count };
      },
    },
    verificationToken: {
      findUnique: async ({ where }: { where: { tokenHash: string } }) =>
        verificationTokens.find((t) => t.tokenHash === where.tokenHash) ?? null,
      create: async ({ data }: { data: Omit<StoredVerificationToken, 'id' | 'consumedAt'> }) => {
        const row: StoredVerificationToken = { id: crypto.randomUUID(), ...data, consumedAt: null };
        verificationTokens.push(row);
        return row;
      },
      updateMany: async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
        let count = 0;
        const expiresFilter = where.expiresAt as { gt?: Date } | undefined;
        for (const row of verificationTokens) {
          if (where.id && row.id !== where.id) continue;
          if (where.userId && row.userId !== where.userId) continue;
          if (where.purpose && row.purpose !== where.purpose) continue;
          if (where.consumedAt === null && row.consumedAt !== null) continue;
          if (expiresFilter?.gt && !(row.expiresAt > expiresFilter.gt)) continue;
          Object.assign(row, data);
          count += 1;
        }
        return { count };
      },
    },
    recoveryToken: {
      findUnique: async ({ where }: { where: { tokenHash: string } }) =>
        recoveryTokens.find((t) => t.tokenHash === where.tokenHash) ?? null,
      create: async ({ data }: { data: Omit<StoredRecoveryToken, 'id' | 'consumedAt'> }) => {
        const row: StoredRecoveryToken = { id: crypto.randomUUID(), ...data, consumedAt: null };
        recoveryTokens.push(row);
        return row;
      },
      updateMany: async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
        let count = 0;
        const expiresFilter = where.expiresAt as { gt?: Date } | undefined;
        for (const row of recoveryTokens) {
          if (where.id && row.id !== where.id) continue;
          if (where.userId && row.userId !== where.userId) continue;
          if (where.purpose && row.purpose !== where.purpose) continue;
          if (where.consumedAt === null && row.consumedAt !== null) continue;
          if (expiresFilter?.gt && !(row.expiresAt > expiresFilter.gt)) continue;
          Object.assign(row, data);
          count += 1;
        }
        return { count };
      },
    },
    device: {
      create: async ({ data }: { data: Omit<StoredDevice, 'id' | 'trustedUntil' | 'revokedAt'> }) => {
        const row: StoredDevice = { id: crypto.randomUUID(), trustedUntil: null, revokedAt: null, ...data };
        devices.push(row);
        return row;
      },
      upsert: async ({
        where,
        update,
        create,
      }: {
        where: { userId_deviceFingerprintHash: { userId: string; deviceFingerprintHash: string } };
        update: Partial<StoredDevice>;
        create: Omit<StoredDevice, 'id' | 'revokedAt'>;
      }) => {
        const existing = devices.find(
          (d) =>
            d.userId === where.userId_deviceFingerprintHash.userId &&
            d.deviceFingerprintHash === where.userId_deviceFingerprintHash.deviceFingerprintHash
        );
        if (existing) {
          Object.assign(existing, update);
          return existing;
        }
        const created: StoredDevice = { id: crypto.randomUUID(), revokedAt: null, ...create };
        devices.push(created);
        return created;
      },
    },
    session: {
      create: async ({ data }: { data: Omit<StoredSession, 'id' | 'revokedAt'> }) => {
        const row: StoredSession = { id: crypto.randomUUID(), revokedAt: null, ...data };
        sessions.push(row);
        return row;
      },
      findUnique: async ({ where }: { where: { id?: string; tokenHash?: string } }) => {
        const s = sessions.find(
          (item) => (where.id && item.id === where.id) || (where.tokenHash && item.tokenHash === where.tokenHash)
        );
        if (!s) return null;
        const user = users.find((u) => u.id === s.userId)!;
        return {
          ...s,
          user: projectUser(user, {
            id: true,
            opastarEmail: true,
            displayName: true,
            status: true,
            usernameRecord: true,
            emails: true,
          }),
        };
      },
      findMany: async ({ where }: { where: { userId: string; revokedAt: null; expiresAt: { gt: Date } } }) =>
        sessions
          .filter((s) => s.userId === where.userId && s.revokedAt === null && s.expiresAt > where.expiresAt.gt)
          .map((s) => ({
            ...s,
            device: devices.find((d) => d.id === s.deviceId)!,
          })),
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const s = sessions.find((item) => item.id === where.id);
        if (!s) throw new Error('Session not found');
        Object.assign(s, data);
        return s;
      },
      updateMany: async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
        let count = 0;
        const idFilter = where.id as string | { not?: string } | undefined;
        for (const s of sessions) {
          if (where.userId && s.userId !== where.userId) continue;
          if (typeof idFilter === 'string' && s.id !== idFilter) continue;
          if (idFilter && typeof idFilter === 'object' && idFilter.not && s.id === idFilter.not) continue;
          if (where.revokedAt === null && s.revokedAt !== null) continue;
          Object.assign(s, data);
          count += 1;
        }
        return { count };
      },
    },
    mfaMethod: {
      findUnique: async ({ where }: { where: { userId_methodType: { userId: string; methodType: string } } }) =>
        mfaMethods.find(
          (m) =>
            m.userId === where.userId_methodType.userId &&
            m.methodType === where.userId_methodType.methodType
        ) ?? null,
      findMany: async ({ where }: { where: { userId: string } }) =>
        mfaMethods.filter((m) => m.userId === where.userId),
      upsert: async ({
        where,
        update,
        create,
      }: {
        where: { userId_methodType: { userId: string; methodType: string } };
        update: Partial<StoredMfaMethod>;
        create: Omit<StoredMfaMethod, 'id' | 'verifiedAt' | 'lastUsedAt'>;
      }) => {
        const existing = mfaMethods.find(
          (m) =>
            m.userId === where.userId_methodType.userId &&
            m.methodType === where.userId_methodType.methodType
        );
        if (existing) {
          Object.assign(existing, update);
          return existing;
        }
        const created: StoredMfaMethod = {
          id: crypto.randomUUID(),
          userId: create.userId,
          methodType: create.methodType,
          label: create.label,
          secretEncrypted: create.secretEncrypted ?? null,
          backupCodeHashes: create.backupCodeHashes ?? [],
          isEnabled: create.isEnabled,
          verifiedAt: null,
          lastUsedAt: null,
        };
        mfaMethods.push(created);
        return created;
      },
      update: async ({ where, data }: { where: { id: string }; data: Partial<StoredMfaMethod> }) => {
        const existing = mfaMethods.find((m) => m.id === where.id)!;
        Object.assign(existing, data);
        return existing;
      },
      deleteMany: async ({ where }: { where: { userId: string } }) => {
        let count = 0;
        for (let i = mfaMethods.length - 1; i >= 0; i--) {
          if (mfaMethods[i].userId === where.userId) {
            mfaMethods.splice(i, 1);
            count += 1;
          }
        }
        return { count };
      },
    },
    passkey: {
      findMany: async () => [],
    },
    securityAuditLog: {
      create: async ({ data }: { data: Omit<StoredAuditLog, 'id' | 'createdAt'> }) => {
        const row: StoredAuditLog = { id: crypto.randomUUID(), createdAt: new Date(), ...data };
        auditLogs.push(row);
        return row;
      },
      findMany: async ({ where }: { where: { userId: string } }) =>
        auditLogs.filter((l) => l.userId === where.userId).reverse(),
    },
    loginHistory: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        loginHistory.push(data);
        return data;
      },
    },
    userSecuritySetting: {
      findUnique: async ({ where }: { where: { userId: string } }) =>
        securitySettings.find((s) => s.userId === where.userId) ?? null,
      upsert: async ({
        where,
        update,
        create,
      }: {
        where: { userId: string };
        update: Partial<StoredSecuritySetting>;
        create: Partial<StoredSecuritySetting> & { userId: string };
      }) => {
        const existing = securitySettings.find((s) => s.userId === where.userId);
        if (existing) {
          Object.assign(existing, update);
          return existing;
        }
        const created: StoredSecuritySetting = {
          userId: create.userId,
          securityAlerts: create.securityAlerts ?? true,
          productUpdates: create.productUpdates ?? false,
          dataExportStatus: create.dataExportStatus ?? 'idle',
          dataExportRequestedAt: create.dataExportRequestedAt ?? null,
          dataExportFileLabel: create.dataExportFileLabel ?? null,
        };
        securitySettings.push(created);
        return created;
      },
    },
    oAuthClient: {
      findMany: async () =>
        oauthClients.map((c) => ({
          ...c,
          userConsents: userConsents.filter((uc) => uc.clientId === c.id),
        })),
      findUnique: async ({ where }: { where: { clientId: string } }) =>
        oauthClients.find((c) => c.clientId === where.clientId) ?? null,
    },
    userConsent: {
      upsert: async ({
        where,
        update,
        create,
      }: {
        where: { userId_clientId: { userId: string; clientId: string } };
        update: Partial<StoredConsent>;
        create: Omit<StoredConsent, 'grantedAt' | 'lastUsedAt'>;
      }) => {
        const existing = userConsents.find(
          (c) => c.userId === where.userId_clientId.userId && c.clientId === where.userId_clientId.clientId
        );
        if (existing) {
          Object.assign(existing, update);
          return existing;
        }
        const created: StoredConsent = { grantedAt: new Date(), lastUsedAt: null, ...create };
        userConsents.push(created);
        return created;
      },
    },
    $transaction: async <T>(
      arg: Promise<T>[] | ((tx: typeof fakePrisma) => Promise<T>)
    ): Promise<T | T[]> => {
      if (typeof arg === 'function') {
        return arg(fakePrisma);
      }
      return Promise.all(arg);
    },
  };

  const fakeDatabaseService = {
    isConfigured: () => true,
    getClient: () => fakePrisma,
    checkHealth: async () => ({ configured: true, connected: true, latencyMs: 1 }),
  } as unknown as DatabaseService;

  const sentEmails: EmailMessage[] = [];
  const mockTransport: EmailTransport = {
    name: 'mock-resend',
    defaultFromEmail: 'Opastar Accounts <no-reply@accounts.opastar.com>',
    isConfigured: () => true,
    send: async (msg) => {
      sentEmails.push(msg);
      return { sent: true, transport: 'mock-resend', messageId: `msg_${sentEmails.length}` };
    },
  };

  const config = loadServerConfig({
    NODE_ENV: 'production',
    APP_URL: 'https://accounts.opastar.com',
    ALLOWED_ORIGINS: 'https://accounts.opastar.com',
    DATABASE_URL: 'postgresql://localhost:5432/opastar',
    SESSION_SECRET: 's'.repeat(48),
    OTP_HASH_SECRET: 'o'.repeat(48),
    KEY_ENCRYPTION_KEY: 'a'.repeat(64),
    KEY_ENCRYPTION_KEY_VERSION: 'v1',
    COOKIE_SAMESITE: 'lax',
    ...envOverrides,
  });

  const emailService = new EmailService(config, mockTransport);
  const otpStore = new OtpSecurityStore(config.otpHashSecret, new InMemoryOtpChallengeBackend());
  const rateLimitStore = new MemoryRateLimitStore();
  const userDirectory = new PostgresUserDirectory(fakeDatabaseService);

  const ctx = createOpastarApp({
    config,
    databaseService: fakeDatabaseService,
    emailService,
    otpStore,
    rateLimitStore,
    userDirectory,
  });

  return {
    app: ctx.app,
    config,
    sentEmails,
    store: { users, usernames, passwordCredentials, userEmails, sessions, mfaMethods, auditLogs },
  };
}

function extractCookiesMap(setCookieHeaders: string[]): Record<string, string> {
  const cookies: Record<string, string> = {};
  for (const header of setCookieHeaders) {
    const firstPart = header.split(';')[0] ?? '';
    const eqIdx = firstPart.indexOf('=');
    if (eqIdx > 0) {
      cookies[firstPart.slice(0, eqIdx).trim()] = firstPart.slice(eqIdx + 1).trim();
    }
  }
  return cookies;
}

function formatCookieHeader(cookies: Record<string, string>): string {
  return Object.entries(cookies)
    .filter(([, v]) => Boolean(v))
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
}

function assertNoSensitiveProfileFields(obj: unknown, label: string): void {
  const serialized = JSON.stringify(obj);
  for (const forbidden of ['birthDate', 'birth_date', 'customGender', 'custom_gender', 'passwordHash']) {
    assert.equal(serialized.includes(forbidden), false, `${label} leaked ${forbidden}`);
  }
  // `gender` check: avoid false positive only if word appears inside error text, verify object keys
  const walk = (val: unknown) => {
    if (!val || typeof val !== 'object') return;
    if (Array.isArray(val)) {
      val.forEach(walk);
      return;
    }
    for (const [k, v] of Object.entries(val)) {
      assert.notEqual(k, 'gender', `${label} exposed gender key`);
      walk(v);
    }
  };
  walk(obj);
}

async function withServer<T>(
  app: ReturnType<typeof createOpastarApp>['app'],
  fn: (baseUrl: string) => Promise<T>
): Promise<T> {
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;
  try {
    return await fn(baseUrl);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

test('Registration enforces birthDate >= 13, required gender, privacy projection, and email OTP + link verification', async () => {
  const harness = createTestHarness();

  await withServer(harness.app, async (baseUrl) => {
    const commonHeaders = {
      'Content-Type': 'application/json',
      Origin: 'https://accounts.opastar.com',
      'X-Forwarded-Proto': 'https',
    };

    // 1. Under-13 registration must be rejected with 400
    const underageRes = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: commonHeaders,
      body: JSON.stringify({
        firstName: 'Young',
        lastName: 'User',
        birthDate: '2020-05-10',
        gender: 'female',
        username: 'younguser12',
        recoveryEmail: 'young@example.com',
        password: 'StrongPassword123!',
        acceptedTermsVersion: '2026-04-01',
        locale: 'en',
      }),
    });
    assert.equal(underageRes.status, 400);

    // 2. Missing gender must be rejected with 400
    const missingGenderRes = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: commonHeaders,
      body: JSON.stringify({
        firstName: 'NoGender',
        birthDate: '1999-05-10',
        username: 'nogender99',
        recoveryEmail: 'nogender@example.com',
        password: 'StrongPassword123!',
        acceptedTermsVersion: '2026-04-01',
      }),
    });
    assert.equal(missingGenderRes.status, 400);

    // 3. Valid adult registration with custom gender succeeds and persists birthDate & customGender
    const registerRes = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: commonHeaders,
      body: JSON.stringify({
        firstName: 'Tania',
        lastName: 'Rahman',
        birthDate: '1998-04-12',
        gender: 'custom',
        customGender: 'Non-binary',
        username: 'tania.rahman',
        recoveryEmail: 'tania.recovery@example.com',
        password: 'StrongPassword123!',
        acceptedTermsVersion: '2026-04-01',
        locale: 'en',
      }),
    });
    assert.equal(registerRes.status, 201);
    const registerJson = (await registerRes.json()) as {
      data: { email: string; opastarEmail: string; emailSent: boolean };
    };
    assert.equal(registerJson.data.email, 'tania.recovery@example.com');
    assert.equal(registerJson.data.opastarEmail, 'tania.rahman@opastar.com');
    assert.equal(registerJson.data.emailSent, true);
    assertNoSensitiveProfileFields(registerJson, '/auth/register');

    // Persisted DB record has exact demographic fields
    assert.equal(harness.store.users.length, 1);
    assert.equal(harness.store.users[0].gender, 'custom');
    assert.equal(harness.store.users[0].customGender, 'Non-binary');
    assert.equal(harness.store.users[0].birthDate.toISOString().slice(0, 10), '1998-04-12');

    // Cookie flags verified (HttpOnly + Secure + SameSite=Lax)
    const setCookies = registerRes.headers.getSetCookie();
    assert.ok(setCookies.some((c) => c.startsWith('opastar_session=') && /HttpOnly/i.test(c) && /Secure/i.test(c)));
    const cookies = extractCookiesMap(setCookies);

    // Email contains both 6-digit OTP and tokenized verification URL
    assert.equal(harness.sentEmails.length, 1);
    const emailHtml = harness.sentEmails[0].html;
    const codeMatch = />(\d{6})</.exec(emailHtml);
    const tokenMatch = /\/verify-email\?token=([^"&]+)/.exec(emailHtml);
    assert.ok(codeMatch?.[1], 'Expected 6-digit OTP in verification email');
    assert.ok(tokenMatch?.[1], 'Expected verification link token in email');
    const verificationToken = decodeURIComponent(tokenMatch[1]);

    // 4. Duplicate username/email rejected with 409
    const dupUserRes = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: commonHeaders,
      body: JSON.stringify({
        firstName: 'Other',
        birthDate: '1998-04-12',
        gender: 'male',
        username: 'tania.rahman',
        recoveryEmail: 'other@example.com',
        password: 'StrongPassword123!',
        acceptedTermsVersion: '2026-04-01',
      }),
    });
    assert.equal(dupUserRes.status, 409);

    // 5. Protected account route blocked before email verification
    const unverifiedProfileRes = await fetch(`${baseUrl}/api/v1/users/me`, {
      headers: { Cookie: formatCookieHeader(cookies) },
    });
    assert.equal(unverifiedProfileRes.status, 403);

    // 6. Verify email via OTP code & verify privacy projection
    const otpVerifyRes = await fetch(`${baseUrl}/api/v1/verification/email-otp/verify`, {
      method: 'POST',
      headers: { ...commonHeaders, Cookie: formatCookieHeader(cookies) },
      body: JSON.stringify({ code: codeMatch[1] }),
    });
    assert.equal(otpVerifyRes.status, 200);
    const otpVerifyJson = (await otpVerifyRes.json()) as {
      data: { verified: boolean; user: Record<string, unknown> };
    };
    assert.equal(otpVerifyJson.data.verified, true);
    assert.equal(otpVerifyJson.data.user.emailVerified, true);
    assertNoSensitiveProfileFields(otpVerifyJson, '/verification/email-otp/verify');

    // 7. Authenticated /users/me succeeds and excludes sensitive fields
    const meRes = await fetch(`${baseUrl}/api/v1/users/me`, {
      headers: { Cookie: formatCookieHeader(cookies) },
    });
    assert.equal(meRes.status, 200);
    const meJson = await meRes.json();
    assertNoSensitiveProfileFields(meJson, '/users/me');

    // 8. Cross-browser link confirmation without cookie checks single-use token, does not leak user
    const unauthLinkRes = await fetch(`${baseUrl}/api/v1/verification/email-link/confirm`, {
      method: 'POST',
      headers: commonHeaders,
      body: JSON.stringify({ token: verificationToken }),
    });
    assert.equal(unauthLinkRes.status, 400); // registration link already invalidated when OTP verified

    // Test fresh link confirmation flow without session cookie vs with session cookie
    const sendOtpAgain = await fetch(`${baseUrl}/api/v1/verification/email-otp/send`, {
      method: 'POST',
      headers: { ...commonHeaders, Cookie: formatCookieHeader(cookies) },
    });
    assert.equal(sendOtpAgain.status, 200);
    const freshEmailHtml = harness.sentEmails[harness.sentEmails.length - 1].html;
    const freshTokenMatch = /\/verify-email\?token=([^"&]+)/.exec(freshEmailHtml);
    assert.ok(freshTokenMatch?.[1]);
    const freshToken = decodeURIComponent(freshTokenMatch[1]);

    const crossBrowserRes = await fetch(`${baseUrl}/api/v1/verification/email-link/confirm`, {
      method: 'POST',
      headers: commonHeaders,
      body: JSON.stringify({ token: freshToken }),
    });
    assert.equal(crossBrowserRes.status, 200);
    const crossBrowserJson = (await crossBrowserRes.json()) as {
      data: { verified: boolean; hasSession: boolean; user?: unknown };
    };
    assert.equal(crossBrowserJson.data.verified, true);
    assert.equal(crossBrowserJson.data.hasSession, false);
    assert.equal(crossBrowserJson.data.user, undefined);

    // Replay of consumed link fails
    const replayLinkRes = await fetch(`${baseUrl}/api/v1/verification/email-link/confirm`, {
      method: 'POST',
      headers: commonHeaders,
      body: JSON.stringify({ token: freshToken }),
    });
    assert.equal(replayLinkRes.status, 400);
  });
});

test('Sign-in lockout, MFA TOTP & single-use backup code challenge, CSRF, username recovery, and password reset work end-to-end', async () => {
  const harness = createTestHarness({ COOKIE_SAMESITE: 'none' });

  await withServer(harness.app, async (baseUrl) => {
    const commonHeaders = {
      'Content-Type': 'application/json',
      Origin: 'https://accounts.opastar.com',
      'X-Forwarded-Proto': 'https',
    };

    // Register & verify account
    const regRes = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: commonHeaders,
      body: JSON.stringify({
        firstName: 'Arif',
        lastName: 'Hasan',
        birthDate: '1995-08-20',
        gender: 'male',
        username: 'arifhasan',
        recoveryEmail: 'arif@example.com',
        password: 'InitialPassword123!',
        acceptedTermsVersion: '2026-04-01',
      }),
    });
    assert.equal(regRes.status, 201);
    const setCookies = regRes.headers.getSetCookie();
    assert.ok(
      setCookies.some((c) => /SameSite=None/i.test(c) && /Partitioned/i.test(c)),
      'Expected SameSite=None and Partitioned attributes when COOKIE_SAMESITE=none'
    );
    let cookies = extractCookiesMap(setCookies);

    const regOtp = />(\d{6})</.exec(harness.sentEmails[0].html)![1];
    await fetch(`${baseUrl}/api/v1/verification/email-otp/verify`, {
      method: 'POST',
      headers: { ...commonHeaders, Cookie: formatCookieHeader(cookies) },
      body: JSON.stringify({ code: regOtp }),
    });

    // Enable MFA (TOTP)
    const enrollRes = await fetch(`${baseUrl}/api/v1/security/mfa/enroll`, {
      method: 'POST',
      headers: { ...commonHeaders, Cookie: formatCookieHeader(cookies) },
    });
    assert.equal(enrollRes.status, 200);
    const enrollJson = (await enrollRes.json()) as { data: { secretKey: string; otpauthUri: string } };
    assert.ok(enrollJson.data.secretKey.length >= 16);
    assert.ok(enrollJson.data.otpauthUri.startsWith('otpauth://totp/'));

    const totpCode = computeTotpCode(enrollJson.data.secretKey);
    const confirmMfaRes = await fetch(`${baseUrl}/api/v1/security/mfa/confirm`, {
      method: 'POST',
      headers: { ...commonHeaders, Cookie: formatCookieHeader(cookies) },
      body: JSON.stringify({ code: totpCode }),
    });
    assert.equal(confirmMfaRes.status, 200);
    const mfaStateJson = (await confirmMfaRes.json()) as {
      data: { mfaEnabled: boolean; backupCodes: string[] };
    };
    assert.equal(mfaStateJson.data.mfaEnabled, true);
    assert.equal(mfaStateJson.data.backupCodes.length, 8);
    const firstBackupCode = mfaStateJson.data.backupCodes[0];

    // CSRF rejection on signout from untrusted origin
    const evilSignout = await fetch(`${baseUrl}/api/v1/auth/signout`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://evil.example.com',
        Cookie: formatCookieHeader(cookies),
      },
    });
    assert.equal(evilSignout.status, 403);

    // Valid signout revokes session
    const signoutRes = await fetch(`${baseUrl}/api/v1/auth/signout`, {
      method: 'POST',
      headers: { ...commonHeaders, Cookie: formatCookieHeader(cookies) },
    });
    assert.equal(signoutRes.status, 200);

    // Sign in with MFA using username
    const mfaSignInRes = await fetch(`${baseUrl}/api/v1/auth/signin`, {
      method: 'POST',
      headers: commonHeaders,
      body: JSON.stringify({
        identifier: 'arifhasan',
        password: 'InitialPassword123!',
      }),
    });
    assert.equal(mfaSignInRes.status, 200);
    const mfaSignInJson = (await mfaSignInRes.json()) as {
      data: { requiresMfa: boolean; user?: unknown };
    };
    assert.equal(mfaSignInJson.data.requiresMfa, true);
    assert.equal(mfaSignInJson.data.user, undefined);
    const mfaCookies = extractCookiesMap(mfaSignInRes.headers.getSetCookie());
    assert.ok(mfaCookies.opastar_mfa_challenge);

    // Complete MFA using single-use backup code
    const mfaVerifyRes = await fetch(`${baseUrl}/api/v1/auth/mfa/verify`, {
      method: 'POST',
      headers: { ...commonHeaders, Cookie: formatCookieHeader(mfaCookies) },
      body: JSON.stringify({ code: firstBackupCode, useBackupCode: true }),
    });
    assert.equal(mfaVerifyRes.status, 200);
    const mfaVerifyJson = (await mfaVerifyRes.json()) as {
      data: { user: { opastarEmail: string } };
    };
    assert.equal(mfaVerifyJson.data.user.opastarEmail, 'arifhasan@opastar.com');
    assertNoSensitiveProfileFields(mfaVerifyJson, '/auth/mfa/verify');
    cookies = extractCookiesMap(mfaVerifyRes.headers.getSetCookie());

    // Confirm same backup code cannot be reused
    const mfaSignInAgain = await fetch(`${baseUrl}/api/v1/auth/signin`, {
      method: 'POST',
      headers: commonHeaders,
      body: JSON.stringify({
        identifier: 'arifhasan@opastar.com',
        password: 'InitialPassword123!',
      }),
    });
    const mfaCookies2 = extractCookiesMap(mfaSignInAgain.headers.getSetCookie());
    const reuseBackupRes = await fetch(`${baseUrl}/api/v1/auth/mfa/verify`, {
      method: 'POST',
      headers: { ...commonHeaders, Cookie: formatCookieHeader(mfaCookies2) },
      body: JSON.stringify({ code: firstBackupCode, useBackupCode: true }),
    });
    assert.equal(reuseBackupRes.status, 400);

    // Username recovery returns 202 non-enumerating for both missing and existing emails
    const unknownRecoveryRes = await fetch(`${baseUrl}/api/v1/recovery/username`, {
      method: 'POST',
      headers: commonHeaders,
      body: JSON.stringify({ recoveryEmail: 'nobody@example.com' }),
    });
    assert.equal(unknownRecoveryRes.status, 202);

    const beforeEmails = harness.sentEmails.length;
    const realRecoveryRes = await fetch(`${baseUrl}/api/v1/recovery/username`, {
      method: 'POST',
      headers: commonHeaders,
      body: JSON.stringify({ recoveryEmail: 'arif@example.com' }),
    });
    assert.equal(realRecoveryRes.status, 202);
    assert.equal(harness.sentEmails.length, beforeEmails + 1);
    assert.match(harness.sentEmails[harness.sentEmails.length - 1].html, /arifhasan@opastar\.com/);

    // Password reset request -> confirm revokes active session and allows new password sign-in
    const resetReqRes = await fetch(`${baseUrl}/api/v1/recovery/password-reset`, {
      method: 'POST',
      headers: commonHeaders,
      body: JSON.stringify({ email: 'arif@example.com' }),
    });
    assert.equal(resetReqRes.status, 202);
    const resetHtml = harness.sentEmails[harness.sentEmails.length - 1].html;
    const resetTokenMatch = /\/reset-password\?token=([^"&]+)/.exec(resetHtml);
    assert.ok(resetTokenMatch?.[1]);
    const resetToken = decodeURIComponent(resetTokenMatch[1]);

    const resetConfirmRes = await fetch(`${baseUrl}/api/v1/recovery/password-reset/confirm`, {
      method: 'POST',
      headers: commonHeaders,
      body: JSON.stringify({ token: resetToken, newPassword: 'BrandNewPassword123!' }),
    });
    assert.equal(resetConfirmRes.status, 200);

    // Previous session cookie must now be revoked (401)
    const staleSessionRes = await fetch(`${baseUrl}/api/v1/users/me`, {
      headers: { Cookie: formatCookieHeader(cookies) },
    });
    assert.equal(staleSessionRes.status, 401);

    // 5 failed sign-in attempts trigger 423 ACCOUNT_LOCKED
    for (let attempt = 1; attempt <= 4; attempt++) {
      const failRes = await fetch(`${baseUrl}/api/v1/auth/signin`, {
        method: 'POST',
        headers: commonHeaders,
        body: JSON.stringify({ identifier: 'arifhasan', password: 'WrongPassword123!' }),
      });
      assert.equal(failRes.status, 401);
    }
    const lockoutRes = await fetch(`${baseUrl}/api/v1/auth/signin`, {
      method: 'POST',
      headers: commonHeaders,
      body: JSON.stringify({ identifier: 'arifhasan', password: 'WrongPassword123!' }),
    });
    assert.equal(lockoutRes.status, 423);
  });
});

test('resolvePublicOriginFromRequest blocks host-header email link poisoning in production', () => {
  const config = {
    appUrl: 'https://accounts.opastar.com',
    allowedOrigins: ['https://accounts.opastar.com'],
    isProduction: true,
  };

  const poisonedReq = {
    secure: true,
    header: (name: string) => {
      const key = name.toLowerCase();
      if (key === 'origin') return 'https://attacker.example.com';
      if (key === 'x-forwarded-host') return 'attacker.example.com';
      if (key === 'x-forwarded-proto') return 'https';
      return undefined;
    },
  } as unknown as Parameters<typeof resolvePublicOriginFromRequest>[0];

  assert.equal(resolvePublicOriginFromRequest(poisonedReq, config), 'https://accounts.opastar.com');
});

test('Vercel serverless handler in api/index.mts exports a valid async HTTP handler function', () => {
  assert.equal(typeof vercelHandler, 'function');
});

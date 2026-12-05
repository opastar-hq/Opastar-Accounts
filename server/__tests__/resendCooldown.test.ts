import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import test from 'node:test';
import {
  buildResendStorageKey,
  computeRemainingSeconds,
  formatCooldownTime,
  RESEND_COOLDOWN_SECONDS,
} from '../../src/lib/resendCooldown.ts';
import { createOpastarApp } from '../app.ts';
import { loadServerConfig } from '../config.ts';
import {
  formatRetryWait,
  MemoryRateLimitStore,
} from '../middleware/rateLimit.ts';
import { PostgresUserDirectory } from '../ports/userDirectory.ts';
import { hmacSha256Hex } from '../services/cryptoService.ts';
import type { DatabaseService } from '../services/databaseService.ts';
import { EmailService } from '../services/emailService.ts';
import type { EmailMessage, EmailTransport } from '../services/emailTransports.ts';
import { InMemoryOtpChallengeBackend, OtpSecurityStore } from '../services/otpStore.ts';

test('Client resendCooldown helpers format 01:00 MM:SS strings and normalize scope keys', () => {
  assert.equal(RESEND_COOLDOWN_SECONDS, 60);
  assert.equal(formatCooldownTime(60), '01:00');
  assert.equal(formatCooldownTime(59), '00:59');
  assert.equal(formatCooldownTime(5), '00:05');
  assert.equal(formatCooldownTime(0), '00:00');
  assert.equal(formatCooldownTime(-12), '00:00');

  assert.equal(computeRemainingSeconds(null, 1_000), 0);
  assert.equal(computeRemainingSeconds(Number.NaN, 1_000), 0);
  assert.equal(computeRemainingSeconds(500, 1_000), 0);
  assert.equal(computeRemainingSeconds(1_000 + 59_200, 1_000), 60);

  assert.equal(
    buildResendStorageKey('password-reset', '  Tania@Example.COM '),
    'opastar_resend_until:password-reset:tania@example.com'
  );
  assert.equal(
    buildResendStorageKey('verify-email'),
    'opastar_resend_until:verify-email:default'
  );
});

test('Server formatRetryWait formats MM:SS wait strings for 10-minute cooldown errors', () => {
  assert.equal(formatRetryWait(600), '10:00');
  assert.equal(formatRetryWait(590), '09:50');
  assert.equal(formatRetryWait(9), '00:09');
  assert.equal(formatRetryWait(0), '00:01');
});

test('Backend enforces 10-minute (600s) resend cooldowns across OTP verification, email change, username recovery, and password reset', async () => {
  const sessionSecret = 's'.repeat(48);
  const otpSecret = 'o'.repeat(48);
  const now = new Date();
  const userId = crypto.randomUUID();
  const sessionId = crypto.randomUUID();
  const rawSessionToken = 'test-session-token-resend-cooldown';
  const sessionTokenHash = hmacSha256Hex(sessionSecret, rawSessionToken);

  let emailVerified = false;
  const primaryEmail = 'tania@example.com';

  const verificationTokens: Array<Record<string, unknown>> = [];
  const recoveryTokens: Array<Record<string, unknown>> = [];

  const buildUserProjection = () => ({
    id: userId,
    opastarEmail: 'tania@opastar.com',
    displayName: 'Tania Rahman',
    avatarUrl: null,
    phone: null,
    phoneVerifiedAt: null,
    status: 'active',
    locale: 'en',
    createdAt: now,
    deletionGraceEndsAt: null,
    usernameRecord: { username: 'tania', status: 'active' },
    emails: [
      {
        email: primaryEmail,
        verifiedAt: emailVerified ? now : null,
      },
    ],
  });

  const fakePrisma: Record<string, unknown> = {
    session: {
      findUnique: async ({ where }: { where: { tokenHash?: string; id?: string } }) => {
        if (where.tokenHash && where.tokenHash !== sessionTokenHash) return null;
        if (where.id && where.id !== sessionId) return null;
        return {
          id: sessionId,
          userId,
          deviceId: 'dev-1',
          tokenHash: sessionTokenHash,
          ipAddress: '127.0.0.1',
          userAgent: 'TestAgent',
          authMethods: ['password'],
          lastReauthAt: new Date(),
          lastActiveAt: new Date(),
          expiresAt: new Date(Date.now() + 60 * 60 * 1000),
          revokedAt: null,
          user: buildUserProjection(),
        };
      },
      update: async () => ({}),
    },
    user: {
      findUnique: async ({ where }: { where: { id?: string; opastarEmail?: string } }) => {
        if (where.id && where.id !== userId) return null;
        if (where.opastarEmail && where.opastarEmail !== 'tania@opastar.com') return null;
        return buildUserProjection();
      },
    },
    userEmail: {
      findUnique: async ({ where }: { where: { email: string } }) => {
        if (where.email !== primaryEmail) return null;
        return {
          userId,
          email: primaryEmail,
          isPrimary: true,
          verifiedAt: emailVerified ? now : null,
          user: buildUserProjection(),
        };
      },
      findMany: async ({ where }: { where: { email: string } }) => {
        if (where.email !== primaryEmail) return [];
        return [{ user: buildUserProjection() }];
      },
    },
    verificationToken: {
      updateMany: async () => ({ count: 0 }),
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: crypto.randomUUID(), ...data };
        verificationTokens.push(row);
        return row;
      },
    },
    recoveryToken: {
      updateMany: async () => ({ count: 0 }),
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: crypto.randomUUID(), ...data };
        recoveryTokens.push(row);
        return row;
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

  const databaseService = {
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
    SESSION_SECRET: sessionSecret,
    OTP_HASH_SECRET: otpSecret,
    KEY_ENCRYPTION_KEY: 'a'.repeat(64),
    KEY_ENCRYPTION_KEY_VERSION: 'v1',
    COOKIE_SAMESITE: 'lax',
  });

  const emailService = new EmailService(config, mockTransport);
  const otpStore = new OtpSecurityStore(otpSecret, new InMemoryOtpChallengeBackend());
  const rateLimitStore = new MemoryRateLimitStore();
  const userDirectory = new PostgresUserDirectory(databaseService);

  const { app } = createOpastarApp({
    config,
    databaseService,
    emailService,
    otpStore,
    rateLimitStore,
    userDirectory,
  });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    const commonHeaders = {
      'Content-Type': 'application/json',
      Origin: 'https://accounts.opastar.com',
      'X-Forwarded-Proto': 'https',
    };
    const authHeaders = {
      ...commonHeaders,
      Cookie: `opastar_session=${rawSessionToken}`,
    };

    // 1. Verification OTP send -> 200 first time, 429 (~600s) immediate resend
    const otp1 = await fetch(`${baseUrl}/api/v1/verification/email-otp/send`, {
      method: 'POST',
      headers: authHeaders,
    });
    assert.equal(otp1.status, 200);

    const otp2 = await fetch(`${baseUrl}/api/v1/verification/email-otp/send`, {
      method: 'POST',
      headers: authHeaders,
    });
    assert.equal(otp2.status, 429);
    const otp2Json = (await otp2.json()) as {
      error: { code: string; message: string; retryAfterSeconds?: number };
    };
    assert.equal(otp2Json.error.code, 'RATE_LIMITED');
    assert.ok((otp2Json.error.retryAfterSeconds ?? 0) >= 55);
    assert.ok((otp2Json.error.retryAfterSeconds ?? 0) <= 60);
    assert.match(otp2Json.error.message, /(01:00|00:5\d)/);

    // 2. Recovery email change -> 200 first time, 429 (~600s) repeat same target, 200 corrected target
    emailVerified = true;
    const emailChange1 = await fetch(`${baseUrl}/api/v1/verification/email-change`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ newEmail: 'first.new@example.com' }),
    });
    assert.equal(emailChange1.status, 200);

    const emailChange2 = await fetch(`${baseUrl}/api/v1/verification/email-change`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ newEmail: 'first.new@example.com' }),
    });
    assert.equal(emailChange2.status, 429);
    const emailChange2Json = (await emailChange2.json()) as {
      error: { code: string; message: string; retryAfterSeconds?: number };
    };
    assert.equal(emailChange2Json.error.code, 'RATE_LIMITED');
    assert.ok((emailChange2Json.error.retryAfterSeconds ?? 0) >= 55);
    assert.match(emailChange2Json.error.message, /(01:00|00:5\d)/);

    const emailChangeOther = await fetch(`${baseUrl}/api/v1/verification/email-change`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ newEmail: 'corrected.new@example.com' }),
    });
    assert.equal(emailChangeOther.status, 200);

    // 3. Username recovery -> 202 first time, 429 (~60s) repeat same email, 202 different email
    const userRec1 = await fetch(`${baseUrl}/api/v1/recovery/username`, {
      method: 'POST',
      headers: commonHeaders,
      body: JSON.stringify({ recoveryEmail: 'tania@example.com' }),
    });
    assert.equal(userRec1.status, 202);

    const userRec2 = await fetch(`${baseUrl}/api/v1/recovery/username`, {
      method: 'POST',
      headers: commonHeaders,
      body: JSON.stringify({ recoveryEmail: 'TANIA@example.com' }),
    });
    assert.equal(userRec2.status, 429);
    const userRec2Json = (await userRec2.json()) as {
      error: { code: string; message: string; retryAfterSeconds?: number };
    };
    assert.equal(userRec2Json.error.code, 'RATE_LIMITED');
    assert.ok((userRec2Json.error.retryAfterSeconds ?? 0) >= 55);
    assert.match(userRec2Json.error.message, /(01:00|00:5\d)/);

    const userRecOther = await fetch(`${baseUrl}/api/v1/recovery/username`, {
      method: 'POST',
      headers: commonHeaders,
      body: JSON.stringify({ recoveryEmail: 'other@example.com' }),
    });
    assert.equal(userRecOther.status, 202);

    // 4. Password reset -> 202 first time, 429 (~60s) repeat same email, 202 different email
    const reset1 = await fetch(`${baseUrl}/api/v1/recovery/password-reset`, {
      method: 'POST',
      headers: commonHeaders,
      body: JSON.stringify({ email: 'tania@example.com' }),
    });
    assert.equal(reset1.status, 202);

    const reset2 = await fetch(`${baseUrl}/api/v1/recovery/password-reset`, {
      method: 'POST',
      headers: commonHeaders,
      body: JSON.stringify({ email: 'tania@example.com' }),
    });
    assert.equal(reset2.status, 429);
    const reset2Json = (await reset2.json()) as {
      error: { code: string; message: string; retryAfterSeconds?: number };
    };
    assert.equal(reset2Json.error.code, 'RATE_LIMITED');
    assert.ok((reset2Json.error.retryAfterSeconds ?? 0) >= 55);
    assert.match(reset2Json.error.message, /(01:00|00:5\d)/);

    const resetOther = await fetch(`${baseUrl}/api/v1/recovery/password-reset`, {
      method: 'POST',
      headers: commonHeaders,
      body: JSON.stringify({ email: 'other@example.com' }),
    });
    assert.equal(resetOther.status, 202);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

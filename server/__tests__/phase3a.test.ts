import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import type { Request } from 'express';
import { loadServerConfig } from '../config.ts';
import {
  createRateLimiter,
  MemoryRateLimitStore,
  PostgresRateLimitStore,
} from '../middleware/rateLimit.ts';
import { validateCookieMutationCsrf } from '../middleware/requireAuth.ts';
import {
  computePkceS256Challenge,
  generateEd25519OidcKeyPair,
  hashPasswordArgon2id,
  hmacSha256Hex,
  signEdDsaJwt,
  timingSafeHexEqual,
  verifyEdDsaJwt,
  verifyPasswordArgon2id,
  verifyPkceS256,
  VersionedAesGcmEncryptor,
} from '../services/cryptoService.ts';
import type { DatabaseService } from '../services/databaseService.ts';
import { EmailService } from '../services/emailService.ts';
import {
  createEmailTransportFromConfig,
  ResendTransport,
  SmtpTransport,
  type EmailMessage,
  type EmailTransport,
} from '../services/emailTransports.ts';
import {
  buildDefaultOAuthClientSeeds,
  validateExactRedirectUris,
} from '../services/oauthClientSeed.ts';
import {
  InMemoryOtpChallengeBackend,
  OtpSecurityStore,
  PostgresOtpChallengeBackend,
  type OtpChallengeBackend,
  type OtpPurpose,
  type StoredOtpChallenge,
} from '../services/otpStore.ts';

// -----------------------------------------------------------------------------
// 1. Cryptographic Utilities Tests
// -----------------------------------------------------------------------------

test('AES-256-GCM encrypts/decrypts, binds AAD, detects tampering, and rotates key versions', () => {
  const keyV1 = crypto.randomBytes(32).toString('hex');
  const keyV2 = crypto.randomBytes(32).toString('hex');

  const encryptorV1 = new VersionedAesGcmEncryptor({
    currentVersion: 'v1',
    keysHexByVersion: { v1: keyV1 },
  });

  const ciphertextV1 = encryptorV1.encrypt('super-secret-totp-seed', 'user-123:totp');
  assert.match(ciphertextV1, /^enc:v1:/);
  assert.equal(encryptorV1.decrypt(ciphertextV1, 'user-123:totp'), 'super-secret-totp-seed');

  // Wrong AAD must fail authentication
  assert.throws(() => encryptorV1.decrypt(ciphertextV1, 'user-999:totp'));

  // Tampered tag/ciphertext must fail authentication
  const parts = ciphertextV1.split(':');
  parts[4] = Buffer.from('tampered-ciphertext').toString('base64url');
  assert.throws(() => encryptorV1.decrypt(parts.join(':'), 'user-123:totp'));

  // Key rotation from v1 -> v2
  const encryptorV2 = new VersionedAesGcmEncryptor({
    currentVersion: 'v2',
    keysHexByVersion: { v1: keyV1, v2: keyV2 },
  });
  assert.equal(encryptorV2.needsRotation(ciphertextV1), true);
  assert.equal(encryptorV2.decrypt(ciphertextV1, 'user-123:totp'), 'super-secret-totp-seed');

  const ciphertextV2 = encryptorV2.rotate(ciphertextV1, 'user-123:totp');
  assert.match(ciphertextV2, /^enc:v2:/);
  assert.equal(encryptorV2.needsRotation(ciphertextV2), false);
  assert.equal(encryptorV2.decrypt(ciphertextV2, 'user-123:totp'), 'super-secret-totp-seed');
});

test('Ed25519 (EdDSA) OIDC key generation, kid JWT signing, and verification', () => {
  const keyPair = generateEd25519OidcKeyPair('key-2026-12');
  assert.equal(keyPair.algorithm, 'EdDSA');
  assert.equal(keyPair.publicJwk.kty, 'OKP');
  assert.equal(keyPair.publicJwk.crv, 'Ed25519');
  assert.equal(keyPair.publicJwk.kid, 'key-2026-12');

  const now = Math.floor(Date.now() / 1000);
  const jwt = signEdDsaJwt({
    kid: keyPair.kid,
    privateKeyPem: keyPair.privateKeyPem,
    payload: {
      iss: 'https://accounts.opastar.com',
      sub: '0190a1b2-c3d4-7000-8000-000000000001',
      aud: 'kespend',
      email: 'tania@opastar.com',
      email_verified: false,
      iat: now,
      exp: now + 300,
    },
  });

  const verified = verifyEdDsaJwt({
    token: jwt,
    publicJwk: keyPair.publicJwk,
    expectedIssuer: 'https://accounts.opastar.com',
    expectedAudience: 'kespend',
    nowEpochSeconds: now,
  });

  assert.equal(verified.header.alg, 'EdDSA');
  assert.equal(verified.header.kid, 'key-2026-12');
  assert.equal(verified.payload.email, 'tania@opastar.com');

  // Expired JWT fails
  assert.throws(() =>
    verifyEdDsaJwt({
      token: jwt,
      publicJwk: keyPair.publicJwk,
      nowEpochSeconds: now + 301,
    })
  );

  // Audience mismatch fails
  assert.throws(() =>
    verifyEdDsaJwt({
      token: jwt,
      publicJwk: keyPair.publicJwk,
      expectedAudience: 'other-client',
      nowEpochSeconds: now,
    })
  );
});

test('Argon2id hashing, HMAC-SHA256 digests, and PKCE S256 verification', async () => {
  const hash = await hashPasswordArgon2id('correct horse battery staple');
  assert.match(hash, /^\$argon2id\$/);
  assert.equal(await verifyPasswordArgon2id(hash, 'correct horse battery staple'), true);
  assert.equal(await verifyPasswordArgon2id(hash, 'wrong password'), false);

  const digest = hmacSha256Hex('test-secret-key', 'payload-value');
  assert.equal(digest.length, 64);
  assert.equal(timingSafeHexEqual(digest, digest), true);
  assert.equal(timingSafeHexEqual(digest, '0'.repeat(64)), false);

  const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk-verifier-12345';
  const challenge = computePkceS256Challenge(verifier);
  assert.equal(verifyPkceS256(verifier, challenge), true);
  assert.equal(verifyPkceS256(`${verifier}x`, challenge), false);
});

// -----------------------------------------------------------------------------
// 2. OTP Persistence, Cooldown, Attempt Lockout & Expiration Tests
// -----------------------------------------------------------------------------

test('OTP store persists across instance restarts, enforces cooldown, lockout, and expiration', async () => {
  const sharedBackend: OtpChallengeBackend = new InMemoryOtpChallengeBackend();
  const secret = 'test-otp-hmac-secret-32-chars-minimum-length';
  const t0 = new Date('2026-12-03T12:00:00.000Z');

  // Instance 1 issues code
  const storeInstance1 = new OtpSecurityStore(secret, sharedBackend);
  const issued = await storeInstance1.issueCode('uid-1', 'email_verification', 'Tania@Example.com', t0);
  assert.equal(issued.ok, true);
  if (!issued.ok) return;

  // Immediate resend hits 1-minute (60s) cooldown even from Instance 2
  const storeInstance2 = new OtpSecurityStore(secret, sharedBackend);
  const cooldown = await storeInstance2.issueCode(
    'uid-1',
    'email_verification',
    'tania@example.com',
    new Date(t0.getTime() + 10_000)
  );
  assert.deepEqual(cooldown, { ok: false, reason: 'cooldown', retryAfterSeconds: 50 });

  // Wrong code from Instance 2 decrements attempts; 5th failure locks challenge
  for (let i = 1; i <= 4; i++) {
    const mismatch = await storeInstance2.verifyCode(
      'uid-1',
      'email_verification',
      'tania@example.com',
      '000000',
      new Date(t0.getTime() + 15_000)
    );
    assert.deepEqual(mismatch, { ok: false, reason: 'mismatch' });
  }
  const locked = await storeInstance2.verifyCode(
    'uid-1',
    'email_verification',
    'tania@example.com',
    '000000',
    new Date(t0.getTime() + 16_000)
  );
  assert.deepEqual(locked, { ok: false, reason: 'attempts_exceeded' });

  // After 1-minute cooldown passes, issue new code and verify across restart, then verify single-use & expiration
  const tAfterCooldown = new Date(t0.getTime() + 61_000);
  const issued2 = await storeInstance2.issueCode(
    'uid-1',
    'email_verification',
    'tania@example.com',
    tAfterCooldown
  );
  assert.equal(issued2.ok, true);
  if (!issued2.ok) return;

  const storeInstance3 = new OtpSecurityStore(secret, sharedBackend);
  const verified = await storeInstance3.verifyCode(
    'uid-1',
    'email_verification',
    'tania@example.com',
    issued2.code,
    new Date(tAfterCooldown.getTime() + 5_000)
  );
  assert.deepEqual(verified, { ok: true });

  // Replay fails (single-use)
  const replay = await storeInstance3.verifyCode(
    'uid-1',
    'email_verification',
    'tania@example.com',
    issued2.code,
    new Date(tAfterCooldown.getTime() + 6_000)
  );
  assert.deepEqual(replay, { ok: false, reason: 'missing' });

  // Expiration test (> 10 minutes)
  const issued3 = await storeInstance3.issueCode(
    'uid-1',
    'email_verification',
    'tania@example.com',
    new Date(tAfterCooldown.getTime() + 120_000)
  );
  assert.equal(issued3.ok, true);
  if (!issued3.ok) return;
  const expired = await storeInstance3.verifyCode(
    'uid-1',
    'email_verification',
    'tania@example.com',
    issued3.code,
    new Date(tAfterCooldown.getTime() + 120_000 + 10 * 60 * 1000 + 1)
  );
  assert.deepEqual(expired, { ok: false, reason: 'expired' });
});

test('PostgresOtpChallengeBackend executes persistent transaction operations correctly', async () => {
  const rows: StoredOtpChallenge[] = [];
  const otpChallengeRepo = {
    findFirst: async ({ where }: { where: { userId: string | null; purpose: OtpPurpose; targetEmail: string } }) =>
      rows.find(
        (r) =>
          r.userId === where.userId &&
          r.purpose === where.purpose &&
          r.targetEmail === where.targetEmail &&
          r.consumedAt === null
      ) ?? null,
    updateMany: async ({
      where,
      data,
    }: {
      where: { id?: string; consumedAt: null };
      data: { consumedAt: Date };
    }) => {
      let count = 0;
      for (const r of rows) {
        if ((!where.id || r.id === where.id) && r.consumedAt === null) {
          r.consumedAt = data.consumedAt;
          count += 1;
        }
      }
      return { count };
    },
    update: async () => ({ attemptsRemaining: 4 }),
    create: async ({
      data,
    }: {
      data: Omit<StoredOtpChallenge, 'id' | 'consumedAt'>;
    }) => {
      const created: StoredOtpChallenge = {
        ...data,
        id: crypto.randomUUID(),
        consumedAt: null,
      };
      rows.push(created);
      return created;
    },
  };

  const fakePrisma = {
    otpChallenge: otpChallengeRepo,
    $transaction: async <T>(
      fn: (tx: { otpChallenge: typeof otpChallengeRepo }) => Promise<T>
    ): Promise<T> => fn({ otpChallenge: otpChallengeRepo }),
  };

  const fakeDb = {
    getClient: () => fakePrisma,
  } as unknown as DatabaseService;

  const pgBackend = new PostgresOtpChallengeBackend(fakeDb);
  const storeA = new OtpSecurityStore('pg-secret-32-chars-minimum-value!', pgBackend);
  const storeB = new OtpSecurityStore('pg-secret-32-chars-minimum-value!', pgBackend);

  const now = new Date('2026-12-03T13:00:00.000Z');
  const issued = await storeA.issueCode('uid-pg', 'email_verification', 'pg@opastar.com', now);
  assert.equal(issued.ok, true);
  if (!issued.ok) return;

  assert.equal(rows.length, 1);
  const verified = await storeB.verifyCode(
    'uid-pg',
    'email_verification',
    'pg@opastar.com',
    issued.code,
    new Date(now.getTime() + 1000)
  );
  assert.deepEqual(verified, { ok: true });
  assert.notEqual(rows[0].consumedAt, null);
});

// -----------------------------------------------------------------------------
// 3. Shared Rate Limiting Persistence Tests
// -----------------------------------------------------------------------------

test('PostgresRateLimitStore persists counters across server instances and expires windows cleanly', async () => {
  const buckets = new Map<string, { timestamps: bigint[]; expiresAt: Date }>();
  const fakePrisma = {
    $transaction: async <T>(
      fn: (tx: {
        rateLimitBucket: {
          findUnique: (args: { where: { bucketKey: string } }) => Promise<{ timestamps: bigint[]; expiresAt: Date } | null>;
          upsert: (args: {
            where: { bucketKey: string };
            create: { bucketKey: string; timestamps: bigint[]; expiresAt: Date };
            update: { timestamps: bigint[]; expiresAt: Date };
          }) => Promise<void>;
        };
      }) => Promise<T>
    ) =>
      fn({
        rateLimitBucket: {
          findUnique: async ({ where }) => buckets.get(where.bucketKey) ?? null,
          upsert: async ({ where, create }) => {
            buckets.set(where.bucketKey, {
              timestamps: create.timestamps,
              expiresAt: create.expiresAt,
            });
          },
        },
      }),
  };

  const fakeDb = {
    getClient: () => fakePrisma,
  } as unknown as DatabaseService;

  const limiterNode1 = new PostgresRateLimitStore(fakeDb);
  const limiterNode2 = new PostgresRateLimitStore(fakeDb);
  const baseMs = 1_700_000_000_000;

  const r1 = await limiterNode1.consume('auth_signin:10.0.0.1', 2, 60, baseMs);
  assert.equal(r1.allowed, true);
  assert.equal(r1.remaining, 1);

  const r2 = await limiterNode2.consume('auth_signin:10.0.0.1', 2, 60, baseMs + 5_000);
  assert.equal(r2.allowed, true);
  assert.equal(r2.remaining, 0);

  const r3 = await limiterNode1.consume('auth_signin:10.0.0.1', 2, 60, baseMs + 10_000);
  assert.equal(r3.allowed, false);
  assert.equal(r3.retryAfterSeconds, 50);

  // After 60s window slides past first request, next attempt succeeds
  const r4 = await limiterNode2.consume('auth_signin:10.0.0.1', 2, 60, baseMs + 61_000);
  assert.equal(r4.allowed, true);

  // Memory store sanity check
  const memStore = new MemoryRateLimitStore();
  assert.equal((await memStore.consume('k', 1, 10, baseMs)).allowed, true);
  assert.equal((await memStore.consume('k', 1, 10, baseMs + 100)).allowed, false);
});

test('PostgresRateLimitStore retries transient cold-start/conflict errors and createRateLimiter falls back safely', async () => {
  let attempts = 0;
  const retryDb = {
    getClient: () => ({
      $transaction: async <T>(
        fn: (tx: {
          rateLimitBucket: {
            findUnique: () => Promise<null>;
            upsert: () => Promise<void>;
          };
        }) => Promise<T>
      ) => {
        attempts++;
        if (attempts < 3) {
          const err = new Error('Unable to start a transaction in the given time') as Error & {
            code?: string;
          };
          err.code = attempts === 1 ? 'P2028' : 'P2002';
          throw err;
        }
        return fn({
          rateLimitBucket: {
            findUnique: async () => null,
            upsert: async () => undefined,
          },
        });
      },
    }),
  } as unknown as DatabaseService;

  const resilientStore = new PostgresRateLimitStore(retryDb);
  const res = await resilientStore.consume('auth_signin:retry-test', 5, 60);
  assert.equal(res.allowed, true);
  assert.equal(attempts, 3);

  // Verify createRateLimiter falls back to in-memory limiter if primary store keeps failing
  const brokenStore = {
    consume: async () => {
      throw new Error('Simulated DB outage');
    },
  };
  const middleware = createRateLimiter({
    bucket: 'test_fallback',
    maxRequests: 1,
    windowSeconds: 60,
    keyResolver: () => 'same-client',
    store: brokenStore,
  });

  const invoke = () =>
    new Promise<{ nextCalled: boolean; status?: number; body?: unknown }>((resolve) => {
      const headers: Record<string, string> = {};
      const fakeReq = { header: () => undefined, socket: { remoteAddress: '127.0.0.1' } } as unknown as Request;
      const fakeRes = {
        locals: { requestId: 'req-1' },
        setHeader: (k: string, v: string) => {
          headers[k] = v;
        },
        status: (code: number) => ({
          json: (payload: unknown) => resolve({ nextCalled: false, status: code, body: payload }),
        }),
      } as unknown as import('express').Response;
      middleware(fakeReq, fakeRes, () => resolve({ nextCalled: true }));
    });

  const first = await invoke();
  assert.equal(first.nextCalled, true);

  const second = await invoke();
  assert.equal(second.nextCalled, false);
  assert.equal(second.status, 429);

  const poolQueries: Array<{ sql: string; params: unknown[] }> = [];
  const baseMsForPool = 1_700_000_000_000;
  const poolDb = {
    getPool: () => ({
      query: async (sql: string, params: unknown[]) => {
        poolQueries.push({ sql, params });
        const countSoFar = poolQueries.length;
        if (countSoFar <= 2) {
          return {
            rows: [
              {
                prev_count: countSoFar - 1,
                oldest_ts: countSoFar === 1 ? null : String(baseMsForPool),
                next_timestamps:
                  countSoFar === 1
                    ? [String(baseMsForPool)]
                    : [String(baseMsForPool), String(baseMsForPool + 1000)],
                inserted: countSoFar === 1,
              },
            ],
          };
        }
        return {
          rows: [
            {
              prev_count: 2,
              oldest_ts: String(baseMsForPool),
              next_timestamps: [String(baseMsForPool), String(baseMsForPool + 1000)],
              inserted: false,
            },
          ],
        };
      },
    }),
  } as unknown as DatabaseService;

  const poolStore = new PostgresRateLimitStore(poolDb);
  const p1 = await poolStore.consume('auth_signin:pool-ip', 2, 60, baseMsForPool);
  const p2 = await poolStore.consume('auth_signin:pool-ip', 2, 60, baseMsForPool + 1000);
  const p3 = await poolStore.consume('auth_signin:pool-ip', 2, 60, baseMsForPool + 2000);
  assert.equal(p1.allowed, true);
  assert.equal(p1.remaining, 1);
  assert.equal(p2.allowed, true);
  assert.equal(p2.remaining, 0);
  assert.equal(p3.allowed, false);
  assert.equal(p3.retryAfterSeconds, 58);
  assert.equal(poolQueries.length, 3);
});

// -----------------------------------------------------------------------------
// 4. Modular EmailService & EmailTransport Tests
// -----------------------------------------------------------------------------

test('EmailService delegates cleanly to EmailTransport and supports Resend -> SMTP switching', async () => {
  const sentMessages: EmailMessage[] = [];
  const mockTransport: EmailTransport = {
    name: 'mock-smtp',
    defaultFromEmail: 'Opastar Accounts <no-reply@accounts.opastar.com>',
    isConfigured: () => true,
    send: async (msg) => {
      sentMessages.push(msg);
      return { sent: true, transport: 'mock-smtp', messageId: 'msg_123' };
    },
  };

  const devConfig = loadServerConfig({ NODE_ENV: 'development' });
  const emailService = new EmailService(devConfig, mockTransport);

  assert.equal(emailService.isConfigured(), true);
  assert.equal(emailService.getTransportName(), 'mock-smtp');

  const otpRes = await emailService.sendVerificationOtpEmail({
    toEmail: 'tania@example.com',
    displayName: 'Tania <Admin>',
    code: '482910',
    expiresInMinutes: 10,
  });

  assert.equal(otpRes.sent, true);
  assert.equal(otpRes.transport, 'mock-smtp');
  assert.equal(sentMessages.length, 1);
  assert.match(sentMessages[0].html, /Tania &lt;Admin&gt;/);
  assert.match(sentMessages[0].html, /482910/);

  // Unconfigured Resend & SMTP transports fail safe without throwing
  const unconfiguredResend = new ResendTransport({
    apiKey: '',
    fromEmail: 'Opastar <no-reply@accounts.opastar.com>',
  });
  assert.equal(unconfiguredResend.isConfigured(), false);
  const resendResult = await unconfiguredResend.send(sentMessages[0]);
  assert.deepEqual(resendResult, {
    sent: false,
    transport: 'resend',
    reason: 'not_configured',
  });

  const smtpTransport = new SmtpTransport(
    {
      host: 'smtp.opastar.internal',
      port: 587,
      secure: true,
      user: 'mailer',
      pass: 'secret',
      fromEmail: 'Opastar <no-reply@accounts.opastar.com>',
    },
    async () => ({ messageId: 'smtp-id-1' })
  );
  assert.equal(smtpTransport.isConfigured(), true);
  const smtpResult = await smtpTransport.send(sentMessages[0]);
  assert.deepEqual(smtpResult, {
    sent: true,
    transport: 'smtp',
    messageId: 'smtp-id-1',
  });

  const selectedSmtp = createEmailTransportFromConfig(
    loadServerConfig({ NODE_ENV: 'development', EMAIL_TRANSPORT: 'smtp' })
  );
  assert.equal(selectedSmtp.name, 'smtp');
});

// -----------------------------------------------------------------------------
// 5. Security Config, CSRF Origin Fix & OAuth Seed Tests
// -----------------------------------------------------------------------------

test('Production config fails closed when required secrets or DATABASE_URL are missing', () => {
  assert.throws(() =>
    loadServerConfig({
      NODE_ENV: 'production',
    })
  );

  assert.throws(() =>
    loadServerConfig({
      NODE_ENV: 'production',
      DATABASE_URL: 'postgresql://localhost:5432/opastar_identity',
      SESSION_SECRET: 'too-short',
      OTP_HASH_SECRET: 'a'.repeat(32),
      KEY_ENCRYPTION_KEY: 'b'.repeat(64),
    })
  );

  const validProd = loadServerConfig({
    NODE_ENV: 'production',
    DATABASE_URL: 'postgresql://localhost:5432/opastar_identity',
    SESSION_SECRET: 'a'.repeat(32),
    OTP_HASH_SECRET: 'b'.repeat(32),
    KEY_ENCRYPTION_KEY: 'c'.repeat(64),
  });
  assert.equal(validProd.isProduction, true);
  assert.equal(validProd.oidcIssuer, 'https://accounts.opastar.com');
});

test('CSRF validation rejects mismatched Origin even when X-Requested-With header is present', () => {
  const prodConfig = loadServerConfig({
    NODE_ENV: 'production',
    APP_URL: 'https://accounts.opastar.com',
    ALLOWED_ORIGINS: 'https://accounts.opastar.com',
    DATABASE_URL: 'postgresql://localhost:5432/opastar_identity',
    SESSION_SECRET: 'a'.repeat(32),
    OTP_HASH_SECRET: 'b'.repeat(32),
    KEY_ENCRYPTION_KEY: 'c'.repeat(64),
  });

  const makeReq = (headers: Record<string, string>, method = 'POST'): Request =>
    ({
      method,
      header: (name: string) => headers[name.toLowerCase()],
    }) as unknown as Request;

  // Spoofed Origin + X-Requested-With MUST BE REJECTED
  const evilReq = makeReq({
    host: 'accounts.opastar.com',
    origin: 'https://evil.example.com',
    'x-requested-with': 'XMLHttpRequest',
  });
  assert.equal(validateCookieMutationCsrf(evilReq, prodConfig), false);

  // Valid same-origin POST passes
  const goodReq = makeReq({
    host: 'accounts.opastar.com',
    origin: 'https://accounts.opastar.com',
  });
  assert.equal(validateCookieMutationCsrf(goodReq, prodConfig), true);

  // GET passes safely
  assert.equal(
    validateCookieMutationCsrf(
      makeReq({ origin: 'https://evil.example.com' }, 'GET'),
      prodConfig
    ),
    true
  );
});

test('OAuth client seeds reject wildcards and enforce BFF confidential vs public PKCE architecture', () => {
  const seeds = buildDefaultOAuthClientSeeds({ includeLocalDevRedirects: false });
  const byId = new Map(seeds.map((s) => [s.clientId, s]));

  assert.equal(byId.get('accounts-portal')?.clientType, 'public');
  assert.equal(byId.get('accounts-portal')?.requirePkce, true);
  assert.deepEqual(byId.get('accounts-portal')?.redirectUris, [
    'https://accounts.opastar.com/auth/callback',
  ]);

  assert.equal(byId.get('opastar-web')?.clientType, 'confidential');
  assert.equal(byId.get('kespend')?.clientType, 'confidential');

  assert.throws(() => validateExactRedirectUris(['https://accounts.opastar.com/*']));
  assert.throws(() => validateExactRedirectUris(['http://kespend.opastar.com/auth/callback']));
});

test('Forward migration SQL preserves init migration and creates required Phase 3A tables and constraints', () => {
  const migrationPath = path.resolve(
    process.cwd(),
    'prisma/migrations/20261203010000_phase3a_identity_foundation/migration.sql'
  );
  const sql = fs.readFileSync(migrationPath, 'utf8');

  const requiredTables = [
    'password_credentials',
    'user_emails',
    'devices',
    'mfa_methods',
    'passkeys',
    'verification_tokens',
    'recovery_tokens',
    'rate_limit_buckets',
    'oauth_clients',
    'user_app_access',
    'user_consents',
    'oauth_authorization_codes',
    'oauth_refresh_tokens',
    'oidc_signing_keys',
    'login_history',
  ];

  for (const table of requiredTables) {
    assert.ok(sql.includes(`CREATE TABLE "${table}"`), `Missing CREATE TABLE "${table}"`);
  }

  assert.ok(sql.includes('uq_user_emails_primary_per_user'));
  assert.ok(sql.includes('uq_usernames_username_lower'));
  assert.ok(sql.includes('uq_user_emails_email_lower'));
  assert.ok(sql.includes('chk_oauth_clients_public_requires_pkce'));
  assert.ok(!sql.includes('ALTER COLUMN "birth_date" DROP NOT NULL'));
  assert.ok(!sql.includes('ALTER COLUMN "gender" DROP NOT NULL'));
});

import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import test from 'node:test';
import { createOpastarApp } from '../app.ts';
import { loadServerConfig, type ServerConfig } from '../config.ts';
import { MemoryRateLimitStore } from '../middleware/rateLimit.ts';
import { hashSessionToken } from '../middleware/requireAuth.ts';
import { PostgresUserDirectory } from '../ports/userDirectory.ts';
import { AccountService } from '../services/accountService.ts';
import {
  hashPasswordArgon2id,
  hmacSha256Hex,
  signEdDsaJwt,
  verifyEdDsaJwt,
} from '../services/cryptoService.ts';
import type { DatabaseService } from '../services/databaseService.ts';
import { DeveloperService } from '../services/developerService.ts';
import { EmailService } from '../services/emailService.ts';
import { seedOAuthClients } from '../services/oauthClientSeed.ts';
import { InMemoryOtpChallengeBackend, OtpSecurityStore } from '../services/otpStore.ts';

function createPkcePair() {
  const verifier = crypto.randomBytes(32).toString('base64url');
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
  return { verifier, challenge };
}

function createTestConfig(): ServerConfig {
  return loadServerConfig({
    NODE_ENV: 'test',
    PORT: '3000',
    APP_URL: 'https://accounts.opastar.com',
    OIDC_ISSUER: 'https://accounts.opastar.com',
    ALLOWED_ORIGINS: 'https://accounts.opastar.com,http://localhost:3000',
    DATABASE_URL: 'postgres://localhost:5432/opastar_test',
    SESSION_SECRET: 'a'.repeat(64),
    OTP_HASH_SECRET: 'b'.repeat(64),
    KEY_ENCRYPTION_KEY: 'c'.repeat(64),
  });
}

function createOAuthTestDatabase() {
  const users: any[] = [];
  const sessions: any[] = [];
  const developerOwners: any[] = [];
  const oauthClients: any[] = [];
  const credentials: any[] = [];
  const authCodes: any[] = [];
  const refreshTokens: any[] = [];
  const signingKeys: any[] = [];
  const consents: any[] = [];
  const appAccess: any[] = [];
  const securityAuditLogs: any[] = [];
  const developerAuditLogs: any[] = [];

  const hydrateUser = (user: any) => {
    if (!user) return null;
    return {
      ...user,
      usernameRecord: user.username ? { username: user.username } : null,
      emails: user.emails || [],
    };
  };

  const prisma: any = {
    user: {
      findUnique: async ({ where }: any) => {
        const u = users.find((row) => row.id === where.id);
        return hydrateUser(u);
      },
    },
    session: {
      findUnique: async ({ where }: any) => {
        const s = sessions.find(
          (row) => row.tokenHash === where.tokenHash || row.id === where.id
        );
        if (!s) return null;
        const user = hydrateUser(users.find((u) => u.id === s.userId));
        return { ...s, user };
      },
      update: async ({ where, data }: any) => {
        const s = sessions.find(
          (row) => row.id === where.id || row.tokenHash === where.tokenHash
        );
        if (!s) throw new Error('Session not found');
        Object.assign(s, data);
        return s;
      },
    },
    developerOwner: {
      findUnique: async ({ where }: any) =>
        developerOwners.find((o) => o.userId === where.userId) || null,
      upsert: async ({ where, create, update }: any) => {
        let existing = developerOwners.find((o) => o.userId === where.userId);
        if (!existing) {
          existing = { ...create, grantedAt: new Date() };
          developerOwners.push(existing);
        } else {
          Object.assign(existing, update);
        }
        return existing;
      },
    },
    oAuthClient: {
      findUnique: async ({ where, include }: any) => {
        const c = oauthClients.find(
          (row) => row.clientId === where.clientId || row.id === where.id
        );
        if (!c) return null;
        let clientCreds = credentials.filter((cr) => cr.clientId === c.id);
        if (include?.credentials?.where?.revokedAt === null) {
          clientCreds = clientCreds.filter((cr) => cr.revokedAt === null);
        }
        return {
          ...c,
          credentials: clientCreds,
        };
      },
      findMany: async ({ where, select }: any = {}) => {
        let result = [...oauthClients];
        if (where?.clientId?.not) {
          result = result.filter((c) => c.clientId !== where.clientId.not);
        }
        if (where?.clientType) result = result.filter((c) => c.clientType === where.clientType);
        if (typeof where?.status === 'string') {
          result = result.filter((c) => c.status === where.status);
        } else if (where?.status?.not) {
          result = result.filter((c) => c.status !== where.status.not);
        }
        if (where?.isFirstParty !== undefined) {
          result = result.filter((c) => c.isFirstParty === where.isFirstParty);
        }
        if (where?.userConsents?.some?.userId) {
          const targetUserId = where.userConsents.some.userId;
          result = result.filter((c) =>
            consents.some((cs) => cs.clientId === c.id && cs.userId === targetUserId)
          );
        }
        return result.map((c) => ({
          ...c,
          credentials: credentials.filter((cr) => cr.clientId === c.id),
          userConsents: consents.filter(
            (cs) =>
              cs.clientId === c.id &&
              (!select?.userConsents?.where?.userId ||
                cs.userId === select.userConsents.where.userId)
          ),
        }));
      },
      create: async ({ data }: any) => {
        const created = {
          id: crypto.randomUUID(),
          ...data,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        oauthClients.push(created);
        return created;
      },
      update: async ({ where, data }: any) => {
        const c = oauthClients.find(
          (row) => row.clientId === where.clientId || row.id === where.id
        );
        if (!c) throw new Error('Client not found');
        Object.assign(c, data, { updatedAt: new Date() });
        return c;
      },
    },
    oAuthClientCredential: {
      count: async ({ where }: any = {}) => {
        let list = [...credentials];
        if (where?.revokedAt === null) list = list.filter((cr) => cr.revokedAt === null);
        return list.length;
      },
      create: async ({ data }: any) => {
        const cred = {
          id: crypto.randomUUID(),
          ...data,
          createdAt: new Date(),
          revokedAt: null,
          revokedReason: null,
        };
        credentials.push(cred);
        return cred;
      },
      findFirst: async ({ where }: any) =>
        credentials.find(
          (cr) => cr.clientId === where.clientId && cr.keyId === where.keyId
        ) || null,
      update: async ({ where, data }: any) => {
        const cred = credentials.find((cr) => cr.id === where.id);
        if (!cred) throw new Error('Credential not found');
        Object.assign(cred, data);
        return cred;
      },
    },
    oidcSigningKey: {
      findFirst: async ({ where }: any = {}) => {
        const list = signingKeys
          .filter((k) => {
            if (where?.status && k.status !== where.status) return false;
            if (where?.expiresAt?.gt && !(k.expiresAt > where.expiresAt.gt)) return false;
            return true;
          })
          .sort((a, b) => b.activatedAt.getTime() - a.activatedAt.getTime());
        return list[0] || null;
      },
      findMany: async ({ where }: any = {}) => {
        return signingKeys
          .filter((k) => {
            if (where?.status?.in && !where.status.in.includes(k.status)) return false;
            return true;
          })
          .sort((a, b) => b.activatedAt.getTime() - a.activatedAt.getTime());
      },
      findUnique: async ({ where }: any) =>
        signingKeys.find((k) => k.kid === where.kid || k.id === where.id) || null,
      create: async ({ data }: any) => {
        const created = {
          id: crypto.randomUUID(),
          ...data,
          createdAt: new Date(),
          retiredAt: null,
        };
        signingKeys.push(created);
        return created;
      },
    },
    userConsent: {
      findUnique: async ({ where }: any) => {
        const key = where.userId_clientId;
        return (
          consents.find(
            (c) => c.userId === key.userId && c.clientId === key.clientId
          ) || null
        );
      },
      findMany: async ({ where }: any = {}) => {
        if (where?.userId) return consents.filter((c) => c.userId === where.userId);
        return [...consents];
      },
      upsert: async ({ where, create, update }: any) => {
        const key = where.userId_clientId;
        let row = consents.find(
          (c) => c.userId === key.userId && c.clientId === key.clientId
        );
        if (!row) {
          row = { id: crypto.randomUUID(), ...create };
          consents.push(row);
        } else {
          Object.assign(row, update);
        }
        return row;
      },
      updateMany: async ({ where, data }: any) => {
        let count = 0;
        for (const row of consents) {
          if (where.userId && row.userId !== where.userId) continue;
          if (where.clientId && row.clientId !== where.clientId) continue;
          if (where.status && row.status !== where.status) continue;
          Object.assign(row, data);
          count += 1;
        }
        return { count };
      },
    },
    userAppAccess: {
      findUnique: async ({ where }: any) => {
        const key = where.userId_clientId;
        return (
          appAccess.find(
            (a) => a.userId === key.userId && a.clientId === key.clientId
          ) || null
        );
      },
      findMany: async ({ where }: any = {}) => {
        if (where?.userId) return appAccess.filter((a) => a.userId === where.userId);
        return [...appAccess];
      },
      create: async ({ data }: any) => {
        const created = { id: crypto.randomUUID(), ...data };
        appAccess.push(created);
        return created;
      },
      update: async ({ where, data }: any) => {
        const key = where.userId_clientId;
        const row = appAccess.find(
          (a) => a.userId === key.userId && a.clientId === key.clientId
        );
        if (!row) throw new Error('Access row not found');
        Object.assign(row, data);
        return row;
      },
      upsert: async ({ where, create, update }: any) => {
        const key = where.userId_clientId;
        let row = appAccess.find(
          (a) => a.userId === key.userId && a.clientId === key.clientId
        );
        if (!row) {
          row = { id: crypto.randomUUID(), ...create };
          appAccess.push(row);
        } else {
          Object.assign(row, update);
        }
        return row;
      },
    },
    oAuthAuthorizationCode: {
      create: async ({ data }: any) => {
        const created = {
          id: crypto.randomUUID(),
          ...data,
          consumedAt: null,
          createdAt: new Date(),
        };
        authCodes.push(created);
        return created;
      },
      findUnique: async ({ where }: any) => {
        const row = authCodes.find((c) => c.codeHash === where.codeHash);
        if (!row) return null;
        return {
          ...row,
          session: sessions.find((s) => s.id === row.sessionId) || null,
          user: hydrateUser(users.find((u) => u.id === row.userId)),
        };
      },
      updateMany: async ({ where, data }: any) => {
        let count = 0;
        for (const row of authCodes) {
          if (where.id && row.id !== where.id) continue;
          if (where.consumedAt === null && row.consumedAt !== null) continue;
          Object.assign(row, data);
          count += 1;
        }
        return { count };
      },
    },
    oAuthRefreshToken: {
      create: async ({ data }: any) => {
        const created = {
          id: crypto.randomUUID(),
          ...data,
          revokedAt: null,
          revokedReason: null,
          createdAt: new Date(),
        };
        refreshTokens.push(created);
        return created;
      },
      findUnique: async ({ where }: any) => {
        const row = refreshTokens.find((t) => t.tokenHash === where.tokenHash);
        if (!row) return null;
        return {
          ...row,
          session: sessions.find((s) => s.id === row.sessionId) || null,
          user: hydrateUser(users.find((u) => u.id === row.userId)),
        };
      },
      updateMany: async ({ where, data }: any) => {
        let count = 0;
        for (const row of refreshTokens) {
          if (where.id && row.id !== where.id) continue;
          if (where.familyId && row.familyId !== where.familyId) continue;
          if (where.userId && row.userId !== where.userId) continue;
          if (where.clientId && row.clientId !== where.clientId) continue;
          if (where.sessionId && row.sessionId !== where.sessionId) continue;
          if (where.revokedAt === null && row.revokedAt !== null) continue;
          Object.assign(row, data);
          count += 1;
        }
        return { count };
      },
    },
    securityAuditLog: {
      create: async ({ data }: any) => {
        const log = { id: crypto.randomUUID(), ...data, createdAt: new Date() };
        securityAuditLogs.push(log);
        return log;
      },
    },
    developerAuditLog: {
      create: async ({ data }: any) => {
        const log = { id: crypto.randomUUID(), ...data, createdAt: new Date() };
        developerAuditLogs.push(log);
        return log;
      },
      count: async () => developerAuditLogs.length,
      findMany: async () => [...developerAuditLogs],
    },
    $transaction: async (arg: any) => {
      if (typeof arg === 'function') {
        return arg(prisma);
      }
      if (Array.isArray(arg)) {
        return Promise.all(arg);
      }
      return null;
    },
  };

  const databaseService = {
    isConfigured: () => true,
    getClient: () => prisma,
    checkHealth: async () => ({ configured: true, connected: true, latencyMs: 1 }),
    disconnect: async () => undefined,
  } as unknown as DatabaseService;

  return {
    databaseService,
    prisma,
    stores: {
      users,
      sessions,
      developerOwners,
      oauthClients,
      credentials,
      authCodes,
      refreshTokens,
      signingKeys,
      consents,
      appAccess,
      securityAuditLogs,
    },
  };
}

async function createHarness() {
  const config = createTestConfig();
  const mockDb = createOAuthTestDatabase();

  const userId = '00000000-0000-4000-8000-000000000001';
  mockDb.stores.users.push({
    id: userId,
    opastarEmail: 'owner.user@opastar.com',
    username: 'owner.user',
    firstName: 'Owner',
    lastName: 'User',
    displayName: 'Owner User',
    avatarUrl: 'https://cdn.opastar.com/avatars/owner.png',
    birthDate: new Date('1995-03-14T00:00:00Z'),
    gender: 'rather_not_say',
    customGender: null,
    status: 'active',
    emails: [
      {
        email: 'owner.recovery@example.com',
        isPrimary: true,
        verifiedAt: new Date('2026-01-01T00:00:00Z'),
      },
    ],
  });

  const rawSessionToken = 'session_tok_' + crypto.randomBytes(24).toString('hex');
  const sessionId = crypto.randomUUID();
  mockDb.stores.sessions.push({
    id: sessionId,
    userId,
    tokenHash: hashSessionToken(config.sessionSecret, rawSessionToken),
    revokedAt: null,
    expiresAt: new Date(Date.now() + 86_400_000),
    createdAt: new Date(Date.now() - 300_000),
    lastReauthAt: new Date(Date.now() - 60_000),
  });

  const unverifiedUserId = '00000000-0000-4000-8000-000000000002';
  mockDb.stores.users.push({
    id: unverifiedUserId,
    opastarEmail: 'unverified@opastar.com',
    username: 'unverified',
    firstName: 'Unverified',
    lastName: 'User',
    displayName: 'Unverified User',
    avatarUrl: null,
    birthDate: new Date('1998-01-01T00:00:00Z'),
    gender: 'rather_not_say',
    customGender: null,
    status: 'active',
    emails: [
      {
        email: 'unverified@example.com',
        isPrimary: true,
        verifiedAt: null,
      },
    ],
  });
  const unverifiedSessionToken = 'unverified_tok_' + crypto.randomBytes(16).toString('hex');
  mockDb.stores.sessions.push({
    id: crypto.randomUUID(),
    userId: unverifiedUserId,
    tokenHash: hashSessionToken(config.sessionSecret, unverifiedSessionToken),
    revokedAt: null,
    expiresAt: new Date(Date.now() + 86_400_000),
    createdAt: new Date(),
    lastReauthAt: new Date(),
  });

  const opastarWebSecret = 'opastar_web_secret_test_value_12345';
  const opastarWebHash = await hashPasswordArgon2id(opastarWebSecret);

  // Seed default clients (including opastar-web confidential + kespend-web public)
  await seedOAuthClients({
    databaseService: mockDb.databaseService,
    hashClientSecret: hashPasswordArgon2id,
    confidentialSecrets: {
      'opastar-web': opastarWebSecret,
    },
  });
  // Ensure deterministic hash exists in mock (seedOAuthClients already hashes it, double check)
  const seededWeb = mockDb.stores.oauthClients.find((c) => c.clientId === 'opastar-web');
  if (seededWeb && !seededWeb.clientSecretHash) {
    seededWeb.clientSecretHash = opastarWebHash;
  }

  // Seeded public SPA client with offline_access for public PKCE + revocation + disconnect tests
  mockDb.stores.oauthClients.push({
    id: crypto.randomUUID(),
    clientId: 'public-spa',
    clientType: 'public',
    name: 'Opastar SPA',
    domain: 'spa.opastar.com',
    href: 'https://spa.opastar.com',
    description: 'First-party public SPA client',
    status: 'active',
    isFirstParty: true,
    requirePkce: true,
    clientSecretHash: null,
    clientSecretHashVersion: 0,
    redirectUris: ['https://spa.opastar.com/auth/callback'],
    postLogoutRedirectUris: [],
    allowedScopes: ['openid', 'profile', 'email', 'offline_access'],
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  // Seeded third-party client to verify explicit consent screen & prompt=none -> consent_required
  mockDb.stores.oauthClients.push({
    id: crypto.randomUUID(),
    clientId: 'third-party-app',
    clientType: 'public',
    name: 'Third Party App',
    domain: 'thirdparty.example',
    href: 'https://thirdparty.example',
    description: 'Third-party OAuth client',
    status: 'active',
    isFirstParty: false,
    requirePkce: true,
    clientSecretHash: null,
    clientSecretHashVersion: 0,
    redirectUris: ['https://thirdparty.example/callback'],
    postLogoutRedirectUris: ['https://thirdparty.example/logged-out'],
    allowedScopes: ['openid', 'profile', 'email'],
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  // Disabled client for negative validation tests
  mockDb.stores.oauthClients.push({
    id: crypto.randomUUID(),
    clientId: 'disabled-app',
    clientType: 'public',
    name: 'Disabled App',
    domain: 'disabled.opastar.com',
    href: 'https://disabled.opastar.com',
    description: 'Disabled client',
    status: 'disabled',
    isFirstParty: false,
    requirePkce: true,
    clientSecretHash: null,
    clientSecretHashVersion: 0,
    redirectUris: ['https://disabled.opastar.com/callback'],
    postLogoutRedirectUris: [],
    allowedScopes: ['openid', 'profile', 'email'],
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  const rateLimitStore = new MemoryRateLimitStore();
  const otpStore = new OtpSecurityStore(
    config.otpHashSecret,
    new InMemoryOtpChallengeBackend()
  );
  const { app } = createOpastarApp({
    config,
    databaseService: mockDb.databaseService,
    emailService: new EmailService(config),
    otpStore,
    rateLimitStore,
    userDirectory: new PostgresUserDirectory(mockDb.databaseService),
  });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  return {
    baseUrl,
    config,
    mockDb,
    userId,
    sessionId,
    sessionCookie: `${config.sessionCookieName}=${rawSessionToken}`,
    unverifiedSessionCookie: `${config.sessionCookieName}=${unverifiedSessionToken}`,
    opastarWebSecret,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
      }),
  };
}

test('OIDC Discovery and JWKS advertise real endpoints and Ed25519 public key without leaking private keys', async () => {
  const h = await createHarness();
  try {
    const discRes = await fetch(`${h.baseUrl}/.well-known/openid-configuration`);
    assert.equal(discRes.status, 200);
    assert.match(discRes.headers.get('cache-control') || '', /public/);
    const disc = (await discRes.json()) as Record<string, any>;

    assert.equal(disc.issuer, 'https://accounts.opastar.com');
    assert.equal(disc.authorization_endpoint, 'https://accounts.opastar.com/oauth/authorize');
    assert.equal(disc.token_endpoint, 'https://accounts.opastar.com/oauth/token');
    assert.equal(disc.userinfo_endpoint, 'https://accounts.opastar.com/oauth/userinfo');
    assert.equal(disc.jwks_uri, 'https://accounts.opastar.com/oauth/jwks');
    assert.equal(disc.revocation_endpoint, 'https://accounts.opastar.com/oauth/revoke');
    assert.equal(disc.end_session_endpoint, 'https://accounts.opastar.com/oauth/logout');
    assert.deepEqual(disc.id_token_signing_alg_values_supported, ['EdDSA']);
    assert.deepEqual(disc.code_challenge_methods_supported, ['S256']);
    assert.deepEqual(disc.grant_types_supported, ['authorization_code', 'refresh_token']);

    const jwksRes = await fetch(`${h.baseUrl}/oauth/jwks`);
    assert.equal(jwksRes.status, 200);
    const jwks = (await jwksRes.json()) as { keys: Array<Record<string, unknown>> };
    assert.equal(jwks.keys.length, 1);
    const jwk = jwks.keys[0];
    assert.equal(jwk.kty, 'OKP');
    assert.equal(jwk.crv, 'Ed25519');
    assert.equal(jwk.alg, 'EdDSA');
    assert.equal(jwk.use, 'sig');
    assert.ok(typeof jwk.x === 'string' && jwk.x.length > 10);
    assert.equal(jwk.d, undefined);

    // Ensure private key in DB is encrypted, never plaintext PEM
    assert.equal(h.mockDb.stores.signingKeys.length, 1);
    const dbKey = h.mockDb.stores.signingKeys[0];
    assert.ok(!dbKey.privateKeyEncrypted.includes('BEGIN PRIVATE KEY'));
  } finally {
    await h.close();
  }
});

test('GET /oauth/authorize rejects unknown clients and unregistered redirect_uris without redirecting', async () => {
  const h = await createHarness();
  try {
    const pkce = createPkcePair();

    // Unknown client -> 400 JSON, NO Location header
    const unknownRes = await fetch(
      `${h.baseUrl}/oauth/authorize?client_id=evil-app&redirect_uri=${encodeURIComponent('https://evil.example/cb')}&response_type=code&scope=openid&state=s1&code_challenge=${pkce.challenge}&code_challenge_method=S256`,
      { redirect: 'manual' }
    );
    assert.equal(unknownRes.status, 400);
    assert.equal(unknownRes.headers.get('location'), null);

    // Disabled client -> 400, NO redirect
    const disabledRes = await fetch(
      `${h.baseUrl}/oauth/authorize?client_id=disabled-app&redirect_uri=${encodeURIComponent('https://disabled.opastar.com/callback')}&response_type=code&scope=openid&state=s1&code_challenge=${pkce.challenge}&code_challenge_method=S256`,
      { redirect: 'manual' }
    );
    assert.equal(disabledRes.status, 400);
    assert.equal(disabledRes.headers.get('location'), null);

    // Unregistered redirect_uri for valid client -> 400, NO redirect
    const badUriRes = await fetch(
      `${h.baseUrl}/oauth/authorize?client_id=opastar-web&redirect_uri=${encodeURIComponent('https://attacker.example/steal')}&response_type=code&scope=openid&state=s1&code_challenge=${pkce.challenge}&code_challenge_method=S256`,
      { redirect: 'manual' }
    );
    assert.equal(badUriRes.status, 400);
    assert.equal(badUriRes.headers.get('location'), null);

    // Wildcard redirect_uri -> 400, NO redirect
    const wildcardUriRes = await fetch(
      `${h.baseUrl}/oauth/authorize?client_id=opastar-web&redirect_uri=${encodeURIComponent('https://opastar.com/*')}&response_type=code&scope=openid&state=s1&code_challenge=${pkce.challenge}&code_challenge_method=S256`,
      { redirect: 'manual' }
    );
    assert.equal(wildcardUriRes.status, 400);
    assert.equal(wildcardUriRes.headers.get('location'), null);

    // Verified client + verified redirect_uri + bad PKCE method -> 302 error redirect to verified redirect_uri
    const badPkceRes = await fetch(
      `${h.baseUrl}/oauth/authorize?client_id=opastar-web&redirect_uri=${encodeURIComponent('https://opastar.com/auth/callback')}&response_type=code&scope=openid&state=state_pkce&code_challenge=${pkce.challenge}&code_challenge_method=plain`,
      { redirect: 'manual' }
    );
    assert.equal(badPkceRes.status, 302);
    const badPkceLocation = new URL(badPkceRes.headers.get('location')!);
    assert.equal(badPkceLocation.origin, 'https://opastar.com');
    assert.equal(badPkceLocation.searchParams.get('error'), 'invalid_request');
    assert.equal(badPkceLocation.searchParams.get('state'), 'state_pkce');

    // Unsupported scope -> 302 invalid_scope
    const badScopeRes = await fetch(
      `${h.baseUrl}/oauth/authorize?client_id=opastar-web&redirect_uri=${encodeURIComponent('https://opastar.com/auth/callback')}&response_type=code&scope=profile&state=state_scope&code_challenge=${pkce.challenge}&code_challenge_method=S256`,
      { redirect: 'manual' }
    );
    assert.equal(badScopeRes.status, 302);
    const badScopeLocation = new URL(badScopeRes.headers.get('location')!);
    assert.equal(badScopeLocation.searchParams.get('error'), 'invalid_scope');
    assert.equal(badScopeLocation.searchParams.get('state'), 'state_scope');
  } finally {
    await h.close();
  }
});

test('GET /oauth/authorize enforces session, email verification, prompt=none/login/consent, and seamless first-party auto-consent', async () => {
  const h = await createHarness();
  try {
    const pkce = createPkcePair();
    const authUrl = `${h.baseUrl}/oauth/authorize?client_id=opastar-web&redirect_uri=${encodeURIComponent('https://opastar.com/auth/callback')}&response_type=code&scope=${encodeURIComponent('openid profile email')}&state=st_auth&code_challenge=${pkce.challenge}&code_challenge_method=S256&nonce=n_123`;
    const thirdPartyUrl = `${h.baseUrl}/oauth/authorize?client_id=third-party-app&redirect_uri=${encodeURIComponent('https://thirdparty.example/callback')}&response_type=code&scope=${encodeURIComponent('openid profile email')}&state=st_3p&code_challenge=${pkce.challenge}&code_challenge_method=S256&nonce=n_3p`;

    // 1. Unauthenticated -> /signin?from=...
    const unauthRes = await fetch(authUrl, { redirect: 'manual' });
    assert.equal(unauthRes.status, 302);
    const signInLoc = unauthRes.headers.get('location')!;
    assert.ok(signInLoc.startsWith('/signin?from='));
    assert.ok(decodeURIComponent(signInLoc).includes('/oauth/authorize?'));

    // 2. Unauthenticated with prompt=none -> redirect back with login_required
    const promptNoneUnauth = await fetch(`${authUrl}&prompt=none`, { redirect: 'manual' });
    assert.equal(promptNoneUnauth.status, 302);
    const promptNoneLoc = new URL(promptNoneUnauth.headers.get('location')!);
    assert.equal(promptNoneLoc.searchParams.get('error'), 'login_required');
    assert.equal(promptNoneLoc.searchParams.get('state'), 'st_auth');

    // 3. Unverified email session -> /verify-email?from=...
    const unverifiedRes = await fetch(authUrl, {
      headers: { Cookie: h.unverifiedSessionCookie },
      redirect: 'manual',
    });
    assert.equal(unverifiedRes.status, 302);
    assert.ok(unverifiedRes.headers.get('location')!.startsWith('/verify-email?from='));

    // 4. Third-party client without prior consent -> /authorize?...
    const thirdPartyNoConsent = await fetch(thirdPartyUrl, {
      headers: { Cookie: h.sessionCookie },
      redirect: 'manual',
    });
    assert.equal(thirdPartyNoConsent.status, 302);
    assert.ok(thirdPartyNoConsent.headers.get('location')!.startsWith('/authorize?'));

    // 5. Third-party client without prior consent + prompt=none -> consent_required
    const thirdPartyPromptNone = await fetch(`${thirdPartyUrl}&prompt=none`, {
      headers: { Cookie: h.sessionCookie },
      redirect: 'manual',
    });
    assert.equal(thirdPartyPromptNone.status, 302);
    assert.equal(
      new URL(thirdPartyPromptNone.headers.get('location')!).searchParams.get('error'),
      'consent_required'
    );

    // 6. First-party client with explicit prompt=consent -> /authorize?...
    const firstPartyPromptConsent = await fetch(`${authUrl}&prompt=consent`, {
      headers: { Cookie: h.sessionCookie },
      redirect: 'manual',
    });
    assert.equal(firstPartyPromptConsent.status, 302);
    assert.ok(firstPartyPromptConsent.headers.get('location')!.startsWith('/authorize?'));

    // 7. First-party client without prior consent -> skips /authorize and issues code seamlessly
    const firstPartySeamless = await fetch(authUrl, {
      headers: { Cookie: h.sessionCookie },
      redirect: 'manual',
    });
    assert.equal(firstPartySeamless.status, 302);
    const seamlessLoc = new URL(firstPartySeamless.headers.get('location')!);
    assert.equal(seamlessLoc.origin, 'https://opastar.com');
    assert.equal(seamlessLoc.pathname, '/auth/callback');
    assert.ok(seamlessLoc.searchParams.get('code'));
    assert.equal(seamlessLoc.searchParams.get('state'), 'st_auth');

    // Verify UserConsent was silently persisted for first-party client
    const opastarClient = h.mockDb.stores.oauthClients.find((c) => c.clientId === 'opastar-web')!;
    const persistedConsent = h.mockDb.stores.consents.find(
      (c: any) => c.userId === h.userId && c.clientId === opastarClient.id
    );
    assert.ok(persistedConsent && !persistedConsent.revokedAt);

    // 8. prompt=login even when signed in -> /signin?prompt=login&from=... (with prompt stripped from from)
    const promptLogin = await fetch(`${authUrl}&prompt=login`, {
      headers: { Cookie: h.sessionCookie },
      redirect: 'manual',
    });
    assert.equal(promptLogin.status, 302);
    const promptLoginLoc = new URL(promptLogin.headers.get('location')!, 'https://accounts.opastar.com');
    assert.equal(promptLoginLoc.pathname, '/signin');
    assert.equal(promptLoginLoc.searchParams.get('prompt'), 'login');
    const innerFrom = new URL(promptLoginLoc.searchParams.get('from')!, 'https://accounts.opastar.com');
    assert.equal(innerFrom.searchParams.get('prompt'), null);
  } finally {
    await h.close();
  }
});

test('End-to-end opastar-web Authorization Code + PKCE S256 + Consent + ID Token + UserInfo + Refresh Rotation + Reuse Detection', async () => {
  const h = await createHarness();
  try {
    const pkce = createPkcePair();
    const redirectUri = 'https://opastar.com/auth/callback';
    const state = 'state_e2e_1';
    const nonce = 'nonce_e2e_1';
    const scopes = 'openid profile email offline_access';

    // 1. Fetch consent context via authenticated API
    const ctxRes = await fetch(
      `${h.baseUrl}/api/v1/auth/oauth/authorize/context?client_id=opastar-web&redirect_uri=${encodeURIComponent(redirectUri)}&response_type=code&scope=${encodeURIComponent(scopes)}&state=${state}&code_challenge=${pkce.challenge}&code_challenge_method=S256&nonce=${nonce}`,
      { headers: { Cookie: h.sessionCookie } }
    );
    assert.equal(ctxRes.status, 200);
    const ctxJson = (await ctxRes.json()) as { data: any };
    assert.equal(ctxJson.data.client.clientId, 'opastar-web');
    assert.equal(ctxJson.data.hasSufficientConsent, false);

    // 2. Deny first -> returns access_denied redirect
    const denyRes = await fetch(`${h.baseUrl}/api/v1/auth/oauth/authorize`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: h.sessionCookie,
        Origin: 'https://accounts.opastar.com',
      },
      body: JSON.stringify({
        clientId: 'opastar-web',
        redirectUri,
        responseType: 'code',
        scope: scopes,
        state,
        codeChallenge: pkce.challenge,
        codeChallengeMethod: 'S256',
        nonce,
        decision: 'deny',
      }),
    });
    assert.equal(denyRes.status, 200);
    const denyJson = (await denyRes.json()) as { data: { redirectUrl: string } };
    const denyRedirect = new URL(denyJson.data.redirectUrl);
    assert.equal(denyRedirect.searchParams.get('error'), 'access_denied');
    assert.equal(denyRedirect.searchParams.get('state'), state);

    // 3. Approve consent -> issues auth code
    const allowRes = await fetch(`${h.baseUrl}/api/v1/auth/oauth/authorize`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: h.sessionCookie,
        Origin: 'https://accounts.opastar.com',
      },
      body: JSON.stringify({
        clientId: 'opastar-web',
        redirectUri,
        responseType: 'code',
        scope: scopes,
        state,
        codeChallenge: pkce.challenge,
        codeChallengeMethod: 'S256',
        nonce,
        decision: 'allow',
      }),
    });
    assert.equal(allowRes.status, 200);
    const allowJson = (await allowRes.json()) as { data: { redirectUrl: string } };
    const callbackUrl = new URL(allowJson.data.redirectUrl);
    const rawCode = callbackUrl.searchParams.get('code')!;
    assert.ok(rawCode && rawCode.length > 20);
    assert.equal(callbackUrl.searchParams.get('state'), state);

    // Verify authorization code is stored hashed (never plaintext)
    assert.equal(h.mockDb.stores.authCodes.length, 1);
    assert.notEqual(h.mockDb.stores.authCodes[0].codeHash, rawCode);
    assert.equal(
      h.mockDb.stores.authCodes[0].codeHash,
      hmacSha256Hex(h.config.sessionSecret, `oauth_code:${rawCode}`)
    );

    // 4. Subsequent GET /oauth/authorize for same scopes skips consent screen directly!
    const pkce2 = createPkcePair();
    const silentRes = await fetch(
      `${h.baseUrl}/oauth/authorize?client_id=opastar-web&redirect_uri=${encodeURIComponent(redirectUri)}&response_type=code&scope=${encodeURIComponent('openid profile email')}&state=st_silent&code_challenge=${pkce2.challenge}&code_challenge_method=S256`,
      { headers: { Cookie: h.sessionCookie }, redirect: 'manual' }
    );
    assert.equal(silentRes.status, 302);
    const silentLoc = new URL(silentRes.headers.get('location')!);
    assert.ok(silentLoc.searchParams.get('code'));
    assert.equal(silentLoc.searchParams.get('state'), 'st_silent');

    // 5. Reject PKCE mismatch
    const basicAuth = `Basic ${Buffer.from(`opastar-web:${h.opastarWebSecret}`).toString('base64')}`;
    const badVerifierRes = await fetch(`${h.baseUrl}/oauth/token`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Authorization: basicAuth,
      },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code: rawCode,
        redirect_uri: redirectUri,
        code_verifier: 'wrong_verifier_0123456789012345678901234567890123',
      }),
    });
    assert.equal(badVerifierRes.status, 400);
    assert.equal(((await badVerifierRes.json()) as any).error, 'invalid_grant');

    // 6. Exchange valid code with Basic auth
    const tokenRes = await fetch(`${h.baseUrl}/oauth/token`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Authorization: basicAuth,
      },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code: rawCode,
        redirect_uri: redirectUri,
        code_verifier: pkce.verifier,
      }),
    });
    assert.equal(tokenRes.status, 200);
    assert.match(tokenRes.headers.get('cache-control') || '', /no-store/);
    const tokenBody = (await tokenRes.json()) as {
      access_token: string;
      id_token: string;
      refresh_token: string;
      token_type: string;
      expires_in: number;
      scope: string;
    };
    assert.equal(tokenBody.token_type, 'Bearer');
    assert.equal(tokenBody.expires_in, 900);
    assert.ok(tokenBody.access_token && tokenBody.id_token && tokenBody.refresh_token);

    // 7. Verify ID Token with JWKS public key
    const jwksRes = await fetch(`${h.baseUrl}/oauth/jwks`);
    const jwks = (await jwksRes.json()) as { keys: any[] };
    const verifiedId = verifyEdDsaJwt({
      token: tokenBody.id_token,
      publicJwk: jwks.keys[0],
      expectedIssuer: 'https://accounts.opastar.com',
      expectedAudience: 'opastar-web',
    });
    assert.equal(verifiedId.payload.sub, h.userId);
    assert.equal(verifiedId.payload.azp, 'opastar-web');
    assert.equal(verifiedId.payload.nonce, nonce);
    assert.equal(verifiedId.payload.name, 'Owner User');
    assert.equal(verifiedId.payload.preferred_username, 'owner.user');
    assert.equal(verifiedId.payload.email, 'owner.recovery@example.com');
    assert.equal(verifiedId.payload.email_verified, true);
    // Internal demographic fields NEVER leaked
    assert.equal(verifiedId.payload.birthDate, undefined);
    assert.equal(verifiedId.payload.gender, undefined);

    // 8. Verify UserInfo endpoint accepts Access Token and rejects ID Token
    const uiRes = await fetch(`${h.baseUrl}/oauth/userinfo`, {
      headers: { Authorization: `Bearer ${tokenBody.access_token}` },
    });
    assert.equal(uiRes.status, 200);
    const uiClaims = (await uiRes.json()) as Record<string, unknown>;
    assert.equal(uiClaims.sub, h.userId);
    assert.equal(uiClaims.email, 'owner.recovery@example.com');
    assert.equal(uiClaims.birthDate, undefined);

    const uiWithIdToken = await fetch(`${h.baseUrl}/oauth/userinfo`, {
      headers: { Authorization: `Bearer ${tokenBody.id_token}` },
    });
    assert.equal(uiWithIdToken.status, 401);

    // 9. Refresh token rotation + scope downscoping
    const refresh1Res = await fetch(`${h.baseUrl}/oauth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        client_id: 'opastar-web',
        client_secret: h.opastarWebSecret,
        refresh_token: tokenBody.refresh_token,
        scope: 'openid email',
      }),
    });
    assert.equal(refresh1Res.status, 200);
    const refresh1Body = (await refresh1Res.json()) as {
      access_token: string;
      refresh_token: string;
      scope: string;
    };
    assert.equal(refresh1Body.scope, 'openid email');
    assert.notEqual(refresh1Body.refresh_token, tokenBody.refresh_token);

    // Scope-downscoped token excludes profile claims from UserInfo!
    const downscopedUi = await fetch(`${h.baseUrl}/oauth/userinfo`, {
      headers: { Authorization: `Bearer ${refresh1Body.access_token}` },
    });
    assert.equal(downscopedUi.status, 200);
    const downscopedClaims = (await downscopedUi.json()) as Record<string, unknown>;
    assert.equal(downscopedClaims.email, 'owner.recovery@example.com');
    assert.equal(downscopedClaims.name, undefined);

    // 10. Refresh token replay revokes ENTIRE family (so refresh1Body.refresh_token also breaks!)
    const replayRtRes = await fetch(`${h.baseUrl}/oauth/token`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Authorization: basicAuth,
      },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: tokenBody.refresh_token,
      }),
    });
    assert.equal(replayRtRes.status, 400);
    assert.equal(((await replayRtRes.json()) as any).error, 'invalid_grant');

    const compromisedChildRes = await fetch(`${h.baseUrl}/oauth/token`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Authorization: basicAuth,
      },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: refresh1Body.refresh_token,
      }),
    });
    assert.equal(compromisedChildRes.status, 400);
    assert.equal(((await compromisedChildRes.json()) as any).error, 'invalid_grant');
  } finally {
    await h.close();
  }
});

test('Authorization code replay revokes session refresh tokens & expired codes are rejected', async () => {
  const h = await createHarness();
  try {
    const pkce = createPkcePair();
    const redirectUri = 'https://opastar.com/auth/callback';

    const allowRes = await fetch(`${h.baseUrl}/api/v1/auth/oauth/authorize`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: h.sessionCookie,
        Origin: 'https://accounts.opastar.com',
      },
      body: JSON.stringify({
        clientId: 'opastar-web',
        redirectUri,
        responseType: 'code',
        scope: 'openid offline_access',
        state: 'st_replay',
        codeChallenge: pkce.challenge,
        codeChallengeMethod: 'S256',
        decision: 'allow',
      }),
    });
    const code = new URL(((await allowRes.json()) as any).data.redirectUrl).searchParams.get('code')!;
    const basicAuth = `Basic ${Buffer.from(`opastar-web:${h.opastarWebSecret}`).toString('base64')}`;

    const firstTokenRes = await fetch(`${h.baseUrl}/oauth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: basicAuth },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: redirectUri,
        code_verifier: pkce.verifier,
      }),
    });
    assert.equal(firstTokenRes.status, 200);
    const rt = ((await firstTokenRes.json()) as any).refresh_token;

    // Replay auth code -> fails AND revokes the issued refresh token!
    const replayRes = await fetch(`${h.baseUrl}/oauth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: basicAuth },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: redirectUri,
        code_verifier: pkce.verifier,
      }),
    });
    assert.equal(replayRes.status, 400);
    assert.equal(((await replayRes.json()) as any).error, 'invalid_grant');

    const rtAfterReplay = await fetch(`${h.baseUrl}/oauth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: basicAuth },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: rt,
      }),
    });
    assert.equal(rtAfterReplay.status, 400);

    // Expired authorization code -> rejected
    const pkceExp = createPkcePair();
    const allowExpRes = await fetch(`${h.baseUrl}/api/v1/auth/oauth/authorize`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: h.sessionCookie,
        Origin: 'https://accounts.opastar.com',
      },
      body: JSON.stringify({
        clientId: 'opastar-web',
        redirectUri,
        responseType: 'code',
        scope: 'openid',
        state: 'st_exp',
        codeChallenge: pkceExp.challenge,
        codeChallengeMethod: 'S256',
        decision: 'allow',
      }),
    });
    const expCode = new URL(((await allowExpRes.json()) as any).data.redirectUrl).searchParams.get('code')!;
    const expHash = hmacSha256Hex(h.config.sessionSecret, `oauth_code:${expCode}`);
    const storedExp = h.mockDb.stores.authCodes.find((c) => c.codeHash === expHash);
    storedExp.expiresAt = new Date(Date.now() - 1000);

    const expTokenRes = await fetch(`${h.baseUrl}/oauth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: basicAuth },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code: expCode,
        redirect_uri: redirectUri,
        code_verifier: pkceExp.verifier,
      }),
    });
    assert.equal(expTokenRes.status, 400);
    assert.equal(((await expTokenRes.json()) as any).error, 'invalid_grant');
  } finally {
    await h.close();
  }
});

test('Developer Console credential rotation, revocation, and legacy decommission integrate live with /oauth/token', async () => {
  const h = await createHarness();
  try {
    const devService = new DeveloperService(h.mockDb.databaseService, true);
    const audit = { actorUserId: h.userId };
    const redirectUri = 'https://opastar.com/auth/callback';

    // Rotate 1 -> creates versioned cred #1 alongside legacy secret
    const rot1 = await devService.generateCredential(
      'opastar-web',
      { label: 'Primary key v1' },
      audit
    );
    // Rotate 2 -> creates versioned cred #2 (both active during overlap)
    const rot2 = await devService.generateCredential(
      'opastar-web',
      { label: 'Rotation key v2' },
      audit
    );

    const issueCodeForTest = async () => {
      const pkce = createPkcePair();
      const allowRes = await fetch(`${h.baseUrl}/api/v1/auth/oauth/authorize`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: h.sessionCookie,
          Origin: 'https://accounts.opastar.com',
        },
        body: JSON.stringify({
          clientId: 'opastar-web',
          redirectUri,
          responseType: 'code',
          scope: 'openid',
          state: 'st_rot',
          codeChallenge: pkce.challenge,
          codeChallengeMethod: 'S256',
          decision: 'allow',
        }),
      });
      const code = new URL(((await allowRes.json()) as any).data.redirectUrl).searchParams.get('code')!;
      return { code, verifier: pkce.verifier };
    };

    const exchangeWithSecret = async (secret: string) => {
      const { code, verifier } = await issueCodeForTest();
      return fetch(`${h.baseUrl}/oauth/token`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Authorization: `Basic ${Buffer.from(`opastar-web:${secret}`).toString('base64')}`,
        },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code,
          redirect_uri: redirectUri,
          code_verifier: verifier,
        }),
      });
    };

    // Legacy, rot1, and rot2 all work during overlap
    assert.equal((await exchangeWithSecret(h.opastarWebSecret)).status, 200);
    assert.equal((await exchangeWithSecret(rot1.rawSecret)).status, 200);
    assert.equal((await exchangeWithSecret(rot2.rawSecret)).status, 200);

    // Revoke rot1 -> rot1 immediately rejected, rot2 still succeeds
    await devService.revokeCredential(
      'opastar-web',
      rot1.credential.keyId,
      { reason: 'Rotated' },
      audit
    );
    const revokedRes = await exchangeWithSecret(rot1.rawSecret);
    assert.equal(revokedRes.status, 401);
    assert.equal(((await revokedRes.json()) as any).error, 'invalid_client');
    assert.equal((await exchangeWithSecret(rot2.rawSecret)).status, 200);

    // Decommission legacy secret -> legacy rejected, rot2 succeeds
    await devService.decommissionLegacySecret('opastar-web', audit);
    const legacyAfterDecommission = await exchangeWithSecret(h.opastarWebSecret);
    assert.equal(legacyAfterDecommission.status, 401);
    assert.equal(((await legacyAfterDecommission.json()) as any).error, 'invalid_client');
    assert.equal((await exchangeWithSecret(rot2.rawSecret)).status, 200);
  } finally {
    await h.close();
  }
});

test('Public client PKCE works without secret, rejects secret if supplied, and supports RFC 7009 revoke + product disconnect', async () => {
  const h = await createHarness();
  try {
    const pkce = createPkcePair();
    const redirectUri = 'https://spa.opastar.com/auth/callback';

    const allowRes = await fetch(`${h.baseUrl}/api/v1/auth/oauth/authorize`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: h.sessionCookie,
        Origin: 'https://accounts.opastar.com',
      },
      body: JSON.stringify({
        clientId: 'public-spa',
        redirectUri,
        responseType: 'code',
        scope: 'openid offline_access',
        state: 'st_pub',
        codeChallenge: pkce.challenge,
        codeChallengeMethod: 'S256',
        decision: 'allow',
      }),
    });
    assert.equal(allowRes.status, 200);
    const code = new URL(((await allowRes.json()) as any).data.redirectUrl).searchParams.get('code')!;

    // Reject public client passing client_secret
    const publicWithSecret = await fetch(`${h.baseUrl}/oauth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: 'public-spa',
        client_secret: 'unexpected_secret',
        code,
        redirect_uri: redirectUri,
        code_verifier: pkce.verifier,
      }),
    });
    assert.equal(publicWithSecret.status, 401);
    assert.equal(((await publicWithSecret.json()) as any).error, 'invalid_client');

    // Public client succeeds with none auth + PKCE
    const publicOk = await fetch(`${h.baseUrl}/oauth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: 'public-spa',
        code,
        redirect_uri: redirectUri,
        code_verifier: pkce.verifier,
      }),
    });
    assert.equal(publicOk.status, 200);
    const publicTokens = (await publicOk.json()) as {
      access_token: string;
      refresh_token: string;
    };

    // openid-only UserInfo omits email and name
    const uiRes = await fetch(`${h.baseUrl}/oauth/userinfo`, {
      headers: { Authorization: `Bearer ${publicTokens.access_token}` },
    });
    assert.equal(uiRes.status, 200);
    const uiBody = (await uiRes.json()) as Record<string, unknown>;
    assert.equal(uiBody.sub, h.userId);
    assert.equal(uiBody.email, undefined);
    assert.equal(uiBody.name, undefined);

    // RFC 7009 revoke stops refresh token
    const revokeRes = await fetch(`${h.baseUrl}/oauth/revoke`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: 'public-spa',
        token: publicTokens.refresh_token,
      }),
    });
    assert.equal(revokeRes.status, 200);

    const refreshAfterRevoke = await fetch(`${h.baseUrl}/oauth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        client_id: 'public-spa',
        refresh_token: publicTokens.refresh_token,
      }),
    });
    assert.equal(refreshAfterRevoke.status, 400);
    assert.equal(((await refreshAfterRevoke.json()) as any).error, 'invalid_grant');

    // Disconnecting product via AccountService blocks UserInfo immediately
    const accountService = new AccountService({
      config: h.config,
      databaseService: h.mockDb.databaseService,
    });
    const fakeReq = {
      header: () => '',
      ip: '127.0.0.1',
      socket: { remoteAddress: '127.0.0.1' },
    } as any;
    await accountService.setProductConnectionStatus(h.userId, 'public-spa', true, fakeReq);
    const uiAfterDisconnect = await fetch(`${h.baseUrl}/oauth/userinfo`, {
      headers: { Authorization: `Bearer ${publicTokens.access_token}` },
    });
    assert.equal(uiAfterDisconnect.status, 401);
  } finally {
    await h.close();
  }
});

test('JWT verification rejects wrong issuer, wrong audience, expired, and tampered tokens', async () => {
  const h = await createHarness();
  try {
    // Trigger key creation via JWKS
    const jwksRes = await fetch(`${h.baseUrl}/oauth/jwks`);
    const jwks = (await jwksRes.json()) as { keys: any[] };
    const publicJwk = jwks.keys[0];

    const pkce = createPkcePair();
    const allowRes = await fetch(`${h.baseUrl}/api/v1/auth/oauth/authorize`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: h.sessionCookie,
        Origin: 'https://accounts.opastar.com',
      },
      body: JSON.stringify({
        clientId: 'opastar-web',
        redirectUri: 'https://opastar.com/auth/callback',
        responseType: 'code',
        scope: 'openid',
        state: 'st_jwt',
        codeChallenge: pkce.challenge,
        codeChallengeMethod: 'S256',
        decision: 'allow',
      }),
    });
    const code = new URL(((await allowRes.json()) as any).data.redirectUrl).searchParams.get('code')!;
    const tokenRes = await fetch(`${h.baseUrl}/oauth/token`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Authorization: `Basic ${Buffer.from(`opastar-web:${h.opastarWebSecret}`).toString('base64')}`,
      },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: 'https://opastar.com/auth/callback',
        code_verifier: pkce.verifier,
      }),
    });
    const { id_token } = (await tokenRes.json()) as { id_token: string };

    // Wrong issuer
    assert.throws(() =>
      verifyEdDsaJwt({
        token: id_token,
        publicJwk,
        expectedIssuer: 'https://other-issuer.example',
        expectedAudience: 'opastar-web',
      })
    );

    // Wrong audience
    assert.throws(() =>
      verifyEdDsaJwt({
        token: id_token,
        publicJwk,
        expectedIssuer: 'https://accounts.opastar.com',
        expectedAudience: 'wrong-client',
      })
    );

    // Tampered signature (flip mid-signature character deterministically)
    const parts = id_token.split('.');
    const sigChars = parts[2].split('');
    sigChars[10] = sigChars[10] === 'A' ? 'B' : 'A';
    const tampered = `${parts[0]}.${parts[1]}.${sigChars.join('')}`;
    assert.throws(() =>
      verifyEdDsaJwt({
        token: tampered,
        publicJwk,
        expectedIssuer: 'https://accounts.opastar.com',
        expectedAudience: 'opastar-web',
      })
    );

    // Expired token signed with random keypair
    const kp = crypto.generateKeyPairSync('ed25519');
    const expJwt = signEdDsaJwt({
      kid: 'tmp',
      privateKeyPem: kp.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
      payload: {
        iss: 'https://accounts.opastar.com',
        sub: 'u1',
        aud: 'opastar-web',
        exp: Math.floor(Date.now() / 1000) - 60,
      },
    });
    const expPubJwk = kp.publicKey.export({ format: 'jwk' }) as any;
    assert.throws(() =>
      verifyEdDsaJwt({
        token: expJwt,
        publicJwk: { ...expPubJwk, kid: 'tmp', alg: 'EdDSA', use: 'sig' },
        expectedIssuer: 'https://accounts.opastar.com',
        expectedAudience: 'opastar-web',
      })
    );
  } finally {
    await h.close();
  }
});

test('OIDC RP-Initiated Logout (/oauth/logout) validates redirects & id_token_hint and revokes central SSO session', async () => {
  const h = await createHarness();
  try {
    const pkce = createPkcePair();
    const redirectUri = 'https://opastar.com/auth/callback';

    // Issue code + exchange tokens to get a real signed id_token and refresh_token for opastar-web
    const authRes = await fetch(
      `${h.baseUrl}/oauth/authorize?client_id=opastar-web&redirect_uri=${encodeURIComponent(redirectUri)}&response_type=code&scope=${encodeURIComponent('openid profile email offline_access')}&state=st_logout&code_challenge=${pkce.challenge}&code_challenge_method=S256`,
      { headers: { Cookie: h.sessionCookie }, redirect: 'manual' }
    );
    assert.equal(authRes.status, 302);
    const code = new URL(authRes.headers.get('location')!).searchParams.get('code')!;

    const tokenRes = await fetch(`${h.baseUrl}/oauth/token`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Authorization: `Basic ${Buffer.from(`opastar-web:${h.opastarWebSecret}`).toString('base64')}`,
      },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: redirectUri,
        code_verifier: pkce.verifier,
      }),
    });
    assert.equal(tokenRes.status, 200);
    const tokens = (await tokenRes.json()) as {
      id_token: string;
      access_token: string;
      refresh_token: string;
    };

    // 1. Subresource CSRF guard: Sec-Fetch-Dest: image rejects without revoking session
    const imgLogout = await fetch(`${h.baseUrl}/oauth/logout`, {
      headers: { Cookie: h.sessionCookie, 'Sec-Fetch-Dest': 'image' },
      redirect: 'manual',
    });
    assert.equal(imgLogout.status, 400);
    assert.equal(
      h.mockDb.stores.sessions.find((s) => s.id === h.sessionId)?.revokedAt,
      null
    );

    // 2. Unregistered post_logout_redirect_uri rejects with 400 JSON and NEVER redirects
    const evilRedirect = await fetch(
      `${h.baseUrl}/oauth/logout?id_token_hint=${encodeURIComponent(tokens.id_token)}&post_logout_redirect_uri=${encodeURIComponent('https://evil.example/phish')}`,
      { headers: { Cookie: h.sessionCookie }, redirect: 'manual' }
    );
    assert.equal(evilRedirect.status, 400);
    assert.equal(evilRedirect.headers.get('location'), null);

    // 3. Third-party post_logout_redirect_uri without id_token_hint is rejected
    const thirdPartyNoHint = await fetch(
      `${h.baseUrl}/oauth/logout?client_id=third-party-app&post_logout_redirect_uri=${encodeURIComponent('https://thirdparty.example/logged-out')}`,
      { headers: { Cookie: h.sessionCookie }, redirect: 'manual' }
    );
    assert.equal(thirdPartyNoHint.status, 400);
    assert.equal(thirdPartyNoHint.headers.get('location'), null);

    // 4. Access token passed as id_token_hint is rejected
    const accessAsHint = await fetch(
      `${h.baseUrl}/oauth/logout?id_token_hint=${encodeURIComponent(tokens.access_token)}&post_logout_redirect_uri=${encodeURIComponent('https://opastar.com')}`,
      { headers: { Cookie: h.sessionCookie }, redirect: 'manual' }
    );
    assert.equal(accessAsHint.status, 400);

    // 5. Valid first-party logout with id_token_hint + root-origin trailing slash + state revokes SSO session & refresh token
    const logoutRes = await fetch(
      `${h.baseUrl}/oauth/logout?id_token_hint=${encodeURIComponent(tokens.id_token)}&post_logout_redirect_uri=${encodeURIComponent('https://opastar.com/')}&state=bye_123`,
      { headers: { Cookie: h.sessionCookie }, redirect: 'manual' }
    );
    assert.equal(logoutRes.status, 302);
    const logoutLoc = new URL(logoutRes.headers.get('location')!);
    assert.equal(logoutLoc.origin, 'https://opastar.com');
    assert.equal(logoutLoc.pathname, '/');
    assert.equal(logoutLoc.searchParams.get('state'), 'bye_123');

    const setCookies = logoutRes.headers.getSetCookie();
    assert.ok(
      setCookies.some((c) => c.startsWith(`${h.config.sessionCookieName}=;`) || c.includes('Max-Age=0')),
      'Expected Set-Cookie to clear session cookie'
    );

    const revokedSession = h.mockDb.stores.sessions.find((s) => s.id === h.sessionId);
    assert.ok(revokedSession?.revokedAt instanceof Date);

    // Refresh token issued for this client+session is revoked too
    const rtAfterLogout = await fetch(`${h.baseUrl}/oauth/token`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Authorization: `Basic ${Buffer.from(`opastar-web:${h.opastarWebSecret}`).toString('base64')}`,
      },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: tokens.refresh_token,
      }),
    });
    assert.equal(rtAfterLogout.status, 400);
    assert.equal(((await rtAfterLogout.json()) as any).error, 'invalid_grant');

    // Subsequent /oauth/authorize with old cookie now redirects to /signin instead of silently re-authenticating!
    const pkceAfter = createPkcePair();
    const reAuthRes = await fetch(
      `${h.baseUrl}/oauth/authorize?client_id=opastar-web&redirect_uri=${encodeURIComponent(redirectUri)}&response_type=code&scope=openid&state=st_after&code_challenge=${pkceAfter.challenge}&code_challenge_method=S256`,
      { headers: { Cookie: h.sessionCookie }, redirect: 'manual' }
    );
    assert.equal(reAuthRes.status, 302);
    assert.ok(reAuthRes.headers.get('location')!.startsWith('/signin?from='));

    // 6. Hint-only /oauth/logout without session cookie still revokes opastar-web refresh tokens AND auto-redirects opastar-web
    const pkce3 = createPkcePair();
    // Temporarily issue a fresh session cookie + opastar-web tokens for hint-only logout test
    const activeAuth = h.mockDb.stores.sessions.find((s) => s.id === h.sessionId)!;
    activeAuth.revokedAt = null;
    const auth3Res = await fetch(
      `${h.baseUrl}/oauth/authorize?client_id=opastar-web&redirect_uri=${encodeURIComponent(redirectUri)}&response_type=code&scope=${encodeURIComponent('openid profile email offline_access')}&state=st_logout3&code_challenge=${pkce3.challenge}&code_challenge_method=S256`,
      { headers: { Cookie: h.sessionCookie }, redirect: 'manual' }
    );
    assert.equal(auth3Res.status, 302);
    const code3 = new URL(auth3Res.headers.get('location')!).searchParams.get('code')!;
    const tok3Res = await fetch(`${h.baseUrl}/oauth/token`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Authorization: `Basic ${Buffer.from(`opastar-web:${h.opastarWebSecret}`).toString('base64')}`,
      },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code: code3,
        redirect_uri: redirectUri,
        code_verifier: pkce3.verifier,
      }),
    });
    assert.equal(tok3Res.status, 200);
    const tok3 = (await tok3Res.json()) as { id_token: string; refresh_token: string };

    // Call /oauth/logout WITHOUT session cookie, only id_token_hint & client_id=opastar-web (no post_logout_redirect_uri)
    const hintOnlyLogout = await fetch(
      `${h.baseUrl}/oauth/logout?id_token_hint=${encodeURIComponent(tok3.id_token)}&client_id=opastar-web`,
      { redirect: 'manual' }
    );
    assert.equal(hintOnlyLogout.status, 302);
    const hintOnlyLoc = new URL(hintOnlyLogout.headers.get('location')!);
    assert.equal(hintOnlyLoc.origin, 'https://opastar.com');

    // Refresh token from tok3 must now fail with invalid_grant!
    const rtAfterHintOnly = await fetch(`${h.baseUrl}/oauth/token`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Authorization: `Basic ${Buffer.from(`opastar-web:${h.opastarWebSecret}`).toString('base64')}`,
      },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: tok3.refresh_token,
      }),
    });
    assert.equal(rtAfterHintOnly.status, 400);
    assert.equal(((await rtAfterHintOnly.json()) as any).error, 'invalid_grant');

    // 7. Bare POST /oauth/logout without redirect_uri or client clears session & lands on /signed-out
    const parts = tokens.id_token.split('.');
    const dbKey = h.mockDb.stores.signingKeys[0];
    const unverifiedLogout = await fetch(`${h.baseUrl}/oauth/logout`, {
      method: 'POST',
      headers: {
        Cookie: h.unverifiedSessionCookie,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({}),
      redirect: 'manual',
    });
    assert.equal(unverifiedLogout.status, 302);
    assert.equal(unverifiedLogout.headers.get('location'), '/signed-out');
    assert.ok(parts.length === 3 && dbKey);
  } finally {
    await h.close();
  }
});

test('Unauthenticated GET /oauth/authorize for first-party opastar-web skips cold DB queries and verifies live DB after login', async () => {
  const h = await createHarness();
  try {
    let clientLookups = 0;
    let sessionLookups = 0;
    const mockPrisma = h.mockDb.databaseService.getClient() as any;
    const rawClientFindUnique = mockPrisma.oAuthClient.findUnique;
    const rawSessionFindUnique = mockPrisma.session.findUnique;

    mockPrisma.oAuthClient.findUnique = async (args: any) => {
      clientLookups += 1;
      return rawClientFindUnique(args);
    };
    mockPrisma.session.findUnique = async (args: any) => {
      sessionLookups += 1;
      return rawSessionFindUnique(args);
    };

    const pkce = createPkcePair();
    const authUrl = `${h.baseUrl}/oauth/authorize?client_id=opastar-web&redirect_uri=${encodeURIComponent('https://opastar.com/auth/callback')}&response_type=code&scope=${encodeURIComponent('openid profile email')}&state=st_fast_cold&code_challenge=${pkce.challenge}&code_challenge_method=S256`;

    // 1. Unauthenticated request must immediately redirect to /signin without touching DB
    const fastRes = await fetch(authUrl, { redirect: 'manual' });
    assert.equal(fastRes.status, 302);
    assert.ok(fastRes.headers.get('location')!.startsWith('/signin?from='));
    assert.equal(clientLookups, 0);
    assert.equal(sessionLookups, 0);

    // 2. Once authenticated (session cookie present), live DB lookup DOES run before issuing code
    const authedRes = await fetch(authUrl, {
      headers: { Cookie: h.sessionCookie },
      redirect: 'manual',
    });
    assert.equal(authedRes.status, 302);
    const authedLoc = new URL(authedRes.headers.get('location')!);
    assert.equal(authedLoc.origin, 'https://opastar.com');
    assert.ok(authedLoc.searchParams.get('code'));
    assert.equal(clientLookups, 1);
    assert.equal(sessionLookups, 1);
  } finally {
    await h.close();
  }
});



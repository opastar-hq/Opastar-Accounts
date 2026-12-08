import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import {
  DeveloperService,
  DeveloperServiceError,
  isPrivateOrReservedIp,
} from '../services/developerService.ts';
import {
  hashPasswordArgon2id,
  verifyPasswordArgon2id,
  hmacSha256Hex,
} from '../services/cryptoService.ts';
import {
  seedOAuthClients,
  validateExactRedirectUris,
} from '../services/oauthClientSeed.ts';
import { bootstrapDeveloperOwner } from '../middleware/requireDeveloperOwner.ts';
import type { DatabaseService } from '../services/databaseService.ts';
import { validateCreateAppForm } from '../../src/lib/developerAppValidation.ts';

function createMockDatabase() {
  const users: any[] = [];
  const developerOwners: any[] = [];
  const oauthClients: any[] = [];
  const credentials: any[] = [];
  const auditLogs: any[] = [];

  const prisma: any = {
    user: {
      findUnique: async ({ where }: any) => {
        return users.find((u) => u.id === where.id) || null;
      },
    },
    developerOwner: {
      findUnique: async ({ where }: any) => {
        return developerOwners.find((o) => o.userId === where.userId) || null;
      },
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
        const client = oauthClients.find(
          (c) => c.clientId === where.clientId || c.id === where.id
        );
        if (!client) return null;
        let clientCreds = credentials.filter((cr) => cr.clientId === client.id);
        if (include?.credentials?.where) {
          const w = include.credentials.where;
          if (w.revokedAt === null) {
            clientCreds = clientCreds.filter((cr) => cr.revokedAt === null);
          }
        }
        return {
          ...client,
          credentials: clientCreds,
        };
      },
      findMany: async ({ where }: any = {}) => {
        let result = [...oauthClients];
        if (where?.clientType) {
          result = result.filter((c) => c.clientType === where.clientType);
        }
        if (where?.status) {
          result = result.filter((c) => c.status === where.status);
        }
        return result.map((c) => ({
          ...c,
          credentials: credentials.filter((cr) => cr.clientId === c.id),
        }));
      },
      create: async ({ data }: any) => {
        const newClient = {
          id: crypto.randomUUID(),
          ...data,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        oauthClients.push(newClient);
        return newClient;
      },
      update: async ({ where, data }: any) => {
        const client = oauthClients.find(
          (c) => c.clientId === where.clientId || c.id === where.id
        );
        if (!client) throw new Error('Client not found');
        Object.assign(client, data, { updatedAt: new Date() });
        return client;
      },
      delete: async ({ where }: any) => {
        const idx = oauthClients.findIndex(
          (c) => c.clientId === where.clientId || c.id === where.id
        );
        if (idx === -1) throw new Error('Client not found');
        const [removed] = oauthClients.splice(idx, 1);
        for (let i = credentials.length - 1; i >= 0; i--) {
          if (credentials[i].clientId === removed.id) {
            credentials.splice(i, 1);
          }
        }
        return removed;
      },
    },
    oAuthClientCredential: {
      count: async ({ where }: any = {}) => {
        let list = [...credentials];
        if (where?.revokedAt === null) {
          list = list.filter((c) => c.revokedAt === null);
        }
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
      findFirst: async ({ where }: any) => {
        return (
          credentials.find(
            (c) => c.clientId === where.clientId && c.keyId === where.keyId
          ) || null
        );
      },
      update: async ({ where, data }: any) => {
        const cred = credentials.find((c) => c.id === where.id);
        if (!cred) throw new Error('Credential not found');
        Object.assign(cred, data);
        return cred;
      },
    },
    developerAuditLog: {
      create: async ({ data }: any) => {
        const log = {
          id: crypto.randomUUID(),
          ...data,
          createdAt: new Date(),
        };
        auditLogs.push(log);
        return log;
      },
      count: async ({ where }: any = {}) => {
        let list = [...auditLogs];
        if (where?.targetClientId) {
          list = list.filter((l) => l.targetClientId === where.targetClientId);
        }
        return list.length;
      },
      findMany: async ({ where, take, skip }: any = {}) => {
        let list = [...auditLogs];
        if (where?.targetClientId) {
          list = list.filter((l) => l.targetClientId === where.targetClientId);
        }
        list.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
        const start = skip || 0;
        const end = take ? start + take : list.length;
        return list.slice(start, end).map((l) => {
          const user = users.find((u) => u.id === l.actorUserId);
          return {
            ...l,
            actor: {
              displayName: user?.displayName || 'Owner',
              opastarEmail: user?.opastarEmail || 'owner@opastar.com',
            },
          };
        });
      },
    },
  };

  const databaseService = {
    isConfigured: () => true,
    getClient: () => prisma,
    disconnect: async () => {},
  } as unknown as DatabaseService;

  return {
    databaseService,
    users,
    developerOwners,
    oauthClients,
    credentials,
    auditLogs,
  };
}

test('Developer Console — Strict Redirect URI Validation', () => {
  // Valid URIs
  assert.doesNotThrow(() => {
    validateExactRedirectUris(['https://opastar.com/auth/callback']);
  });
  assert.doesNotThrow(() => {
    validateExactRedirectUris(['http://localhost:3000/auth/callback'], true);
  });

  // Forbidden wildcards
  assert.throws(
    () => validateExactRedirectUris(['https://*.opastar.com/callback']),
    /Wildcard redirect URIs are forbidden/
  );

  // Forbidden URL fragments
  assert.throws(
    () => validateExactRedirectUris(['https://opastar.com/callback#token']),
    /Redirect URI must not contain URL fragments/
  );

  // Forbidden non-HTTPS in production
  assert.throws(
    () => validateExactRedirectUris(['http://opastar.com/callback'], false),
    /Redirect URI must use HTTPS/
  );
});

test('Developer Console — Seed Decoupling preserves database records and hashes', async () => {
  const { databaseService, oauthClients } = createMockDatabase();

  // 1. Initial seed creates clients
  await seedOAuthClients({
    databaseService,
    hashClientSecret: hashPasswordArgon2id,
    confidentialSecrets: { 'opastar-web': 'initial-seed-secret-value' },
  });

  const seeded = oauthClients.find((c) => c.clientId === 'opastar-web');
  assert.ok(seeded, 'Client opastar-web should be seeded');
  assert.ok(seeded.clientSecretHash, 'Hash should be populated');

  // 2. Custom updates made in console (e.g. customized redirect URI and description)
  seeded.redirectUris = ['https://opastar.com/custom/callback'];
  seeded.description = 'Customized in Developer Console';
  const customHash = seeded.clientSecretHash;

  // 3. Re-running seed must NOT overwrite existing record or hash
  await seedOAuthClients({
    databaseService,
    hashClientSecret: hashPasswordArgon2id,
    confidentialSecrets: { 'opastar-web': 'some-other-secret' },
  });

  const afterReseed = oauthClients.find((c) => c.clientId === 'opastar-web');
  assert.deepEqual(afterReseed.redirectUris, ['https://opastar.com/custom/callback']);
  assert.equal(afterReseed.description, 'Customized in Developer Console');
  assert.equal(afterReseed.clientSecretHash, customHash);
});

test('Developer Console — Owner Bootstrap from OPASTAR_OWNER_USER_ID', async () => {
  const { databaseService, users, developerOwners } = createMockDatabase();
  const ownerId = crypto.randomUUID();

  users.push({
    id: ownerId,
    opastarEmail: 'owner@opastar.com',
    displayName: 'Opastar Owner',
    status: 'active',
  });

  // Bootstrap when owner exists
  const bootstrapped = await bootstrapDeveloperOwner(databaseService, ownerId);
  assert.equal(bootstrapped, true);
  assert.equal(developerOwners.length, 1);
  assert.equal(developerOwners[0].userId, ownerId);

  // Fails closed for non-existent user
  const invalidBoot = await bootstrapDeveloperOwner(
    databaseService,
    crypto.randomUUID()
  );
  assert.equal(invalidBoot, false);
});

test('Developer Console — Application Lifecycle & Versioned Credentials', async () => {
  const { databaseService, users, oauthClients, credentials, auditLogs } =
    createMockDatabase();
  const ownerId = crypto.randomUUID();

  users.push({
    id: ownerId,
    opastarEmail: 'owner@opastar.com',
    displayName: 'Super Admin',
    status: 'active',
  });

  const devService = new DeveloperService(databaseService, true);

  // 1. Create a confidential application
  const app = await devService.createApp(
    {
      clientId: 'kespend-app',
      name: 'KESpend Workspace',
      domain: 'kespend.opastar.com',
      href: 'https://kespend.opastar.com',
      description: 'Personal finance clarity',
      clientType: 'confidential',
      requirePkce: true,
      redirectUris: ['https://kespend.opastar.com/auth/callback'],
      allowedScopes: ['openid', 'profile', 'email', 'offline_access'],
    },
    { actorUserId: ownerId }
  );

  assert.equal(app.clientId, 'kespend-app');
  assert.equal(app.clientType, 'confidential');
  assert.equal(app.requirePkce, true);
  assert.equal(auditLogs.length, 1);
  assert.equal(auditLogs[0].action, 'app.create');

  // 2. Generate a versioned credential
  const credResult = await devService.generateCredential(
    'kespend-app',
    { label: 'Primary Production Secret', expiresInDays: 90 },
    { actorUserId: ownerId }
  );

  assert.ok(credResult.rawSecret.startsWith('opsec_'), 'Secret should be generated');
  assert.ok(credResult.credential.keyId.startsWith('key_'), 'Key ID should be generated');

  // Verify hash was saved using Argon2id
  const savedCred = credentials.find((c) => c.keyId === credResult.credential.keyId);
  assert.ok(savedCred, 'Credential should be saved');
  assert.ok(savedCred.secretHash.startsWith('$argon2id$'), 'Stored with Argon2id');

  // Verify credential authentication
  const isValidSecret = await devService.verifyClientSecret(
    'kespend-app',
    credResult.rawSecret
  );
  assert.equal(isValidSecret, true, 'Valid raw secret must authenticate');

  const isInvalidSecret = await devService.verifyClientSecret(
    'kespend-app',
    'wrong-secret'
  );
  assert.equal(isInvalidSecret, false, 'Invalid secret must be rejected');

  // 3. Zero-downtime rotation: Generate a second credential while first remains active
  const credResult2 = await devService.generateCredential(
    'kespend-app',
    { label: 'Rotated Secondary Secret' },
    { actorUserId: ownerId }
  );

  assert.equal(
    await devService.verifyClientSecret('kespend-app', credResult.rawSecret),
    true,
    'First secret remains valid during rotation'
  );
  assert.equal(
    await devService.verifyClientSecret('kespend-app', credResult2.rawSecret),
    true,
    'Second secret also valid simultaneously'
  );

  // 4. Revoke first credential
  await devService.revokeCredential(
    'kespend-app',
    credResult.credential.keyId,
    { reason: 'Scheduled rotation completed' },
    { actorUserId: ownerId }
  );

  assert.equal(
    await devService.verifyClientSecret('kespend-app', credResult.rawSecret),
    false,
    'Revoked secret must no longer authenticate'
  );
  assert.equal(
    await devService.verifyClientSecret('kespend-app', credResult2.rawSecret),
    true,
    'Active secret continues to authenticate'
  );

  // 5. Test Backward Compatibility: Legacy clientSecretHash fallback
  const legacySecret = 'legacy-opastar-secret-value';
  const legacyHash = await hashPasswordArgon2id(legacySecret);
  oauthClients[0].clientSecretHash = legacyHash;

  // Even if no versioned credential matches, legacy secret authenticates
  assert.equal(
    await devService.verifyClientSecret('kespend-app', legacySecret),
    true,
    'Legacy secret should authenticate if versioned cred not matched'
  );

  // 6. Decommission legacy secret
  await devService.decommissionLegacySecret('kespend-app', {
    actorUserId: ownerId,
  });
  assert.equal(oauthClients[0].clientSecretHash, null);
  assert.equal(
    await devService.verifyClientSecret('kespend-app', legacySecret),
    false,
    'Decommissioned legacy secret must no longer authenticate'
  );

  // 7. Verify append-only audit trail
  const logsResult = await devService.listAuditLogs({ clientId: 'kespend-app' });
  assert.ok(logsResult.total >= 4, 'All mutating events must be logged in audit trail');

  // 8. Delete application permanently & cascade credentials + log app.delete
  const deleteRes = await devService.deleteApp('kespend-app', {
    actorUserId: ownerId,
  });
  assert.deepEqual(deleteRes, { success: true, clientId: 'kespend-app' });
  assert.equal(oauthClients.length, 0, 'Deleted app must be removed from database');
  assert.equal(credentials.length, 0, 'Deleted app credentials must cascade');

  const postDeleteLogs = await devService.listAuditLogs({ clientId: 'kespend-app' });
  assert.equal(postDeleteLogs.logs[0].action, 'app.delete');

  await assert.rejects(
    () => devService.deleteApp('kespend-app', { actorUserId: ownerId }),
    (err: unknown) => err instanceof DeveloperServiceError && err.code === 'APP_NOT_FOUND'
  );
});

test('Developer Console — Strict Frontend & Backend App Registration Validation', async () => {
  const { databaseService, users } = createMockDatabase();
  const ownerId = crypto.randomUUID();

  users.push({
    id: ownerId,
    opastarEmail: 'owner@opastar.com',
    displayName: 'Owner',
    status: 'active',
  });

  // Production mode (allowLocalhost = false)
  const prodDevService = new DeveloperService(databaseService, false);

  const validBase = {
    clientId: 'opastar-web',
    name: 'Opastar',
    domain: 'opastar.com',
    href: 'https://opastar.com',
    description: 'Opastar ecosystem portal',
    clientType: 'confidential' as const,
    redirectUris: ['https://opastar.com/auth/callback', 'https://app.opastar.com/auth/callback'],
    postLogoutRedirectUris: ['https://opastar.com/'],
    allowedScopes: ['openid', 'profile', 'email'],
    status: 'active' as const,
  };

  // Rejects protocol/path in primary domain
  await assert.rejects(
    () =>
      prodDevService.createApp(
        { ...validBase, domain: 'https://opastar.com/home' },
        { actorUserId: ownerId }
      ),
    (err: unknown) =>
      err instanceof DeveloperServiceError &&
      err.code === 'INVALID_INPUT' &&
      /without https:\/\/ or paths/i.test(err.message)
  );

  // Rejects javascript: or non-HTTPS or mismatched homepage URL
  await assert.rejects(
    () =>
      prodDevService.createApp(
        { ...validBase, href: 'javascript:alert(1)' },
        { actorUserId: ownerId }
      ),
    (err: unknown) => err instanceof DeveloperServiceError && err.code === 'INVALID_INPUT'
  );

  await assert.rejects(
    () =>
      prodDevService.createApp(
        { ...validBase, href: 'https://evil-site.com' },
        { actorUserId: ownerId }
      ),
    (err: unknown) =>
      err instanceof DeveloperServiceError &&
      err.code === 'INVALID_INPUT' &&
      /subdomain of opastar\.com/i.test(err.message)
  );

  // Rejects >256 character description
  await assert.rejects(
    () =>
      prodDevService.createApp(
        { ...validBase, description: 'a'.repeat(257) },
        { actorUserId: ownerId }
      ),
    (err: unknown) =>
      err instanceof DeveloperServiceError &&
      err.code === 'INVALID_INPUT' &&
      /256 characters or fewer/i.test(err.message)
  );

  // Rejects mismatched redirect URI domain
  await assert.rejects(
    () =>
      prodDevService.createApp(
        { ...validBase, redirectUris: ['https://other-domain.com/callback'] },
        { actorUserId: ownerId }
      ),
    (err: unknown) =>
      err instanceof DeveloperServiceError &&
      err.code === 'INVALID_INPUT' &&
      /subdomain of opastar\.com/i.test(err.message)
  );

  // Rejects unsupported scope and missing openid
  await assert.rejects(
    () =>
      prodDevService.createApp(
        { ...validBase, allowedScopes: ['profile', 'email'] },
        { actorUserId: ownerId }
      ),
    (err: unknown) =>
      err instanceof DeveloperServiceError &&
      err.code === 'INVALID_INPUT' &&
      /openid/i.test(err.message)
  );

  await assert.rejects(
    () =>
      prodDevService.createApp(
        { ...validBase, allowedScopes: ['openid', 'super_admin'] },
        { actorUserId: ownerId }
      ),
    (err: unknown) =>
      err instanceof DeveloperServiceError &&
      err.code === 'INVALID_INPUT' &&
      /Unsupported scope/i.test(err.message)
  );

  // Frontend form validator catches all errors field-by-field
  const invalidForm = validateCreateAppForm(
    {
      clientId: 'ab',
      name: '   ',
      domain: 'https://bad domain',
      href: 'http://evil.com',
      description: 'x'.repeat(260),
      clientType: 'confidential',
      status: 'active',
      redirectUrisRaw: 'https://opastar.com/callback#frag',
      postLogoutUrisRaw: 'http://insecure.com',
      allowedScopes: ['profile'],
    },
    false
  );
  assert.equal(invalidForm.valid, false);
  assert.ok(invalidForm.fieldErrors.clientId);
  assert.ok(invalidForm.fieldErrors.name);
  assert.ok(invalidForm.fieldErrors.domain);
  assert.ok(invalidForm.fieldErrors.href);
  assert.ok(invalidForm.fieldErrors.description);
  assert.ok(invalidForm.fieldErrors.redirectUris);
  assert.ok(invalidForm.fieldErrors.postLogoutRedirectUris);
  assert.ok(invalidForm.fieldErrors.allowedScopes);

  // Valid creation succeeds and deduplicates URIs
  const created = await prodDevService.createApp(
    {
      ...validBase,
      redirectUris: [
        'https://opastar.com/auth/callback',
        'https://opastar.com/auth/callback',
        'https://app.opastar.com/auth/callback',
      ],
    },
    { actorUserId: ownerId }
  );
  assert.equal(created.redirectUris.length, 2);
});

test('Developer Console — .well-known Domain Verification, SSRF Protection, and Invalidation', async () => {
  // 1. SSRF private/reserved IP detection
  for (const unsafeIp of [
    '127.0.0.1',
    '10.0.0.5',
    '172.16.10.2',
    '192.168.1.1',
    '169.254.169.254',
    '0.0.0.0',
    '::1',
    'fd12:3456:789a::1',
    'fe80::1ff:fe23:4567:890a',
    '::ffff:127.0.0.1',
  ]) {
    assert.equal(isPrivateOrReservedIp(unsafeIp), true, `${unsafeIp} should be blocked`);
  }
  assert.equal(isPrivateOrReservedIp('1.1.1.1'), false);
  assert.equal(isPrivateOrReservedIp('2606:4700:4700::1111'), false);

  const { databaseService, users, oauthClients, auditLogs } = createMockDatabase();
  const ownerId = crypto.randomUUID();
  users.push({
    id: ownerId,
    opastarEmail: 'owner@opastar.com',
    displayName: 'Owner',
    status: 'active',
  });

  let mockFetchResponse = {
    status: 404,
    contentType: 'text/plain',
    bodyText: 'Not found',
  };

  const devService = new DeveloperService(databaseService, false, async () => mockFetchResponse);

  const created = await devService.createApp(
    {
      clientId: 'verify-app',
      name: 'Verify App',
      domain: 'verify.opastar.com',
      href: 'https://verify.opastar.com',
      description: 'Domain verification test app',
      clientType: 'confidential',
      redirectUris: ['https://verify.opastar.com/callback'],
    },
    { actorUserId: ownerId }
  );

  assert.match(created.domainVerificationToken, /^opastar-domain-verification=[0-9a-f]{48}$/);
  assert.equal(
    created.domainVerificationUrl,
    'https://verify.opastar.com/.well-known/opastar-domain-verification.txt'
  );
  assert.equal(created.domainVerified, false);

  // 2. HTTP 404 failure diagnostic
  const fail404 = await devService.verifyDomain('verify-app', { actorUserId: ownerId });
  assert.equal(fail404.verified, false);
  assert.match(fail404.reason || '', /HTTP 404/);

  // 3. HTTP 302 redirect failure
  mockFetchResponse = { status: 302, contentType: 'text/plain', bodyText: '' };
  const failRedirect = await devService.verifyDomain('verify-app', { actorUserId: ownerId });
  assert.equal(failRedirect.verified, false);
  assert.match(failRedirect.reason || '', /redirect/i);

  // 4. SPA HTML rewrite soft-404 detection
  mockFetchResponse = {
    status: 200,
    contentType: 'text/html; charset=utf-8',
    bodyText: '<!doctype html><html><body>SPA</body></html>',
  };
  const failHtml = await devService.verifyDomain('verify-app', { actorUserId: ownerId });
  assert.equal(failHtml.verified, false);
  assert.match(failHtml.reason || '', /HTML page/i);

  // 5. Wrong token content fails
  mockFetchResponse = {
    status: 200,
    contentType: 'text/plain',
    bodyText: 'opastar-domain-verification=wrongtoken',
  };
  const failMismatch = await devService.verifyDomain('verify-app', { actorUserId: ownerId });
  assert.equal(failMismatch.verified, false);
  assert.match(failMismatch.reason || '', /did not match/i);

  // 6. Matching token succeeds (including comments / multiple tokens)
  mockFetchResponse = {
    status: 200,
    contentType: 'text/plain; charset=utf-8',
    bodyText: `# Opastar verification\n${created.domainVerificationToken}\n`,
  };
  const success = await devService.verifyDomain('verify-app', { actorUserId: ownerId });
  assert.equal(success.verified, true);
  assert.ok(success.verifiedAt);
  assert.equal(success.app.domainVerified, true);
  assert.ok(auditLogs.some((l) => l.action === 'app.verify_domain' && l.details?.verified === true));

  // 7. Changing domain in updateApp MUST invalidate verification and issue a new token
  const updatedDomain = await devService.updateApp(
    'verify-app',
    {
      domain: 'new.opastar.com',
      href: 'https://new.opastar.com',
      redirectUris: ['https://new.opastar.com/callback'],
    },
    { actorUserId: ownerId }
  );
  assert.equal(updatedDomain.domainVerified, false);
  assert.equal(updatedDomain.domainVerifiedAt, null);
  assert.notEqual(updatedDomain.domainVerificationToken, created.domainVerificationToken);

  // 8. Re-verify then rotate token resets verified state
  mockFetchResponse = {
    status: 200,
    contentType: 'text/plain',
    bodyText: updatedDomain.domainVerificationToken,
  };
  const reVerified = await devService.verifyDomain('verify-app', { actorUserId: ownerId });
  assert.equal(reVerified.verified, true);

  const rotated = await devService.rotateDomainVerificationToken('verify-app', {
    actorUserId: ownerId,
  });
  assert.equal(rotated.domainVerified, false);
  assert.notEqual(rotated.domainVerificationToken, updatedDomain.domainVerificationToken);
  assert.ok(auditLogs.some((l) => l.action === 'app.rotate_domain_token'));

  // 9. Lazy token generation on legacy rows missing domainVerificationToken
  oauthClients[0].domainVerificationToken = null;
  const lazyLoaded = await devService.getApp('verify-app');
  assert.match(lazyLoaded.domainVerificationToken, /^opastar-domain-verification=[0-9a-f]{48}$/);
});

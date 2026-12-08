import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import {
  DeveloperService,
  DeveloperServiceError,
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

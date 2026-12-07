import 'dotenv/config';
import crypto from 'node:crypto';
import { DatabaseService } from '../services/databaseService.ts';
import { hashPasswordArgon2id } from '../services/cryptoService.ts';

function readSecretFromArgs(): string | undefined {
  const arg = process.argv.find((item) => item.startsWith('--secret='));
  if (!arg) return undefined;
  const val = arg.slice('--secret='.length).trim();
  return val || undefined;
}

async function provisionOpastarWebClientSecret(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  const explicitSecret = readSecretFromArgs();
  const generatedNew = !explicitSecret;
  const rawSecret = explicitSecret || crypto.randomBytes(32).toString('hex');

  if (!databaseUrl) {
    console.error('[provision] Error: DATABASE_URL environment variable is missing or empty.');
    process.exit(1);
  }

  const db = new DatabaseService(databaseUrl);
  if (!db.isConfigured()) {
    console.error('[provision] Error: Database connection is not configured.');
    process.exit(1);
  }

  const prisma = db.getClient();

  try {
    const existing = await prisma.oAuthClient.findUnique({
      where: { clientId: 'opastar-web' },
      select: {
        clientId: true,
        clientType: true,
        clientSecretHash: true,
        status: true,
        redirectUris: true,
        requirePkce: true,
      },
    });

    if (!existing) {
      console.error(
        '[provision] Error: OAuth client "opastar-web" was not found in the database. Ensure database seeds or migrations have been initialized first.'
      );
      await db.disconnect();
      process.exit(1);
    }

    if (existing.clientType !== 'confidential') {
      console.error('[provision] Error: Client "opastar-web" is not configured as a confidential client.');
      await db.disconnect();
      process.exit(1);
    }

    if (existing.status !== 'active') {
      console.error(`[provision] Error: Client "opastar-web" status is "${existing.status}", not active.`);
      await db.disconnect();
      process.exit(1);
    }

    if (existing.clientSecretHash) {
      console.log('[provision] NOTICE: Client "opastar-web" already has a provisioned clientSecretHash.');
      console.log('[provision] STATUS: ALREADY_PROVISIONED (Refusing to overwrite existing secret).');
      await db.disconnect();
      process.exit(0);
    }

    console.log('[provision] Generating Argon2id hash for "opastar-web" secret...');
    const secretHash = await hashPasswordArgon2id(rawSecret);

    await prisma.oAuthClient.update({
      where: { clientId: 'opastar-web' },
      data: { clientSecretHash: secretHash },
    });

    await db.disconnect();

    console.log('--- PROVISIONING COMPLETE ---');
    console.log('Client ID: "opastar-web"');
    console.log('Provisioning status: SUCCESS');
    console.log('Hash algorithm: Argon2id');
    console.log('Database field updated: "clientSecretHash"');
    if (generatedNew) {
      console.log(`Generated Client Secret (save once): ${rawSecret}`);
    }
    process.exit(0);
  } catch (err) {
    await db.disconnect().catch(() => {});
    console.error(
      '[provision] Failed securely provisioning client secret:',
      err instanceof Error ? err.message : String(err)
    );
    process.exit(1);
  }
}

provisionOpastarWebClientSecret();

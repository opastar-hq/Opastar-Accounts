import 'dotenv/config';
import { hashPasswordArgon2id } from '../services/cryptoService.ts';
import { DatabaseService } from '../services/databaseService.ts';
import { seedOAuthClients } from '../services/oauthClientSeed.ts';

async function main(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) {
    console.error('[oauth:seed-clients] Error: DATABASE_URL environment variable is missing.');
    process.exit(1);
  }

  const includeLocalDevRedirects = process.argv.includes('--include-local-dev');
  const db = new DatabaseService(databaseUrl);

  try {
    const result = await seedOAuthClients({
      databaseService: db,
      hashClientSecret: hashPasswordArgon2id,
      confidentialSecrets: {
        'opastar-web': process.env.OPASTAR_WEB_CLIENT_SECRET?.trim() || undefined,
        kespend: process.env.KESPEND_CLIENT_SECRET?.trim() || undefined,
        'notes-app': process.env.NOTES_APP_CLIENT_SECRET?.trim() || undefined,
      },
      includeLocalDevRedirects,
    });

    console.log(
      `[oauth:seed-clients] Verified/seeded first-party OAuth clients (${result.upserted.length}): ${result.upserted.join(', ')}`
    );
    await db.disconnect();
    process.exit(0);
  } catch (err) {
    await db.disconnect().catch(() => {});
    console.error(
      '[oauth:seed-clients] Failed:',
      err instanceof Error ? err.message : String(err)
    );
    process.exit(1);
  }
}

main();

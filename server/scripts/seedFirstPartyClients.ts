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

  // Check if user requested a specific client (e.g. --only=opastar-web or --client=opastar-web)
  const explicitOnly = process.argv.find((arg) => arg.startsWith('--only='))?.split('=')[1]?.trim();
  const explicitClient = process.argv.find((arg) => arg.startsWith('--client='))?.split('=')[1]?.trim();
  const requestedClientId = explicitOnly || explicitClient;

  const filterClientIds = requestedClientId ? [requestedClientId] : undefined;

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
      filterClientIds,
      autoGenerateMissingSecrets: true,
    });

    console.log(
      `\n✅ [oauth:seed-clients] Successfully registered/seeded OAuth client(s) (${result.upserted.length}): ${result.upserted.join(', ')}\n`
    );

    const generatedEntries = Object.entries(result.generatedSecrets || {});
    if (generatedEntries.length > 0) {
      console.log('================================================================================');
      console.log('🔑 GENERATED CONFIDENTIAL CLIENT CREDENTIALS (SAVE IMMEDIATELY):');
      console.log('================================================================================');
      for (const [cId, secret] of generatedEntries) {
        console.log(`   Client ID:     ${cId}`);
        console.log(`   Client Secret: ${secret}`);
        console.log('');
        console.log(`👉 Add to ${cId} environment:`);
        const envPrefix = cId.toUpperCase().replace(/[^A-Z0-9]/g, '_');
        console.log(`   ${envPrefix}_CLIENT_ID="${cId}"`);
        console.log(`   ${envPrefix}_CLIENT_SECRET="${secret}"`);
      }
      console.log('================================================================================\n');
    }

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

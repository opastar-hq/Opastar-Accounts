import 'dotenv/config';
import { DatabaseService } from '../services/databaseService.ts';
import { inspectDatabaseSchema } from './dbVerificationCore.ts';

async function main(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) {
    console.error('[db:verify] Error: DATABASE_URL environment variable is missing.');
    process.exit(1);
  }

  const db = new DatabaseService(databaseUrl);
  const pool = db.getPool();

  try {
    const report = await inspectDatabaseSchema(pool);
    console.log('--- Opastar Database Verification ---');
    console.log(`Database: ${report.databaseName} (schema=${report.currentSchema}, role=${report.currentRole})`);
    console.log(`DDL CREATE privilege on public: ${report.canCreateInPublic}`);
    console.log(`_prisma_migrations table present: ${report.hasMigrationsTable}`);
    console.log(`Recorded migrations (${report.recordedMigrations.length}): ${report.recordedMigrations.join(', ') || 'none'}`);
    console.log(`Missing tables (${report.missingTables.length}): ${report.missingTables.join(', ') || 'none'}`);
    console.log(`Missing enums (${report.missingEnums.length}): ${report.missingEnums.join(', ') || 'none'}`);
    console.log(`Missing custom indexes (${report.missingCustomIndexes.length}): ${report.missingCustomIndexes.join(', ') || 'none'}`);
    console.log(`Missing CHECK constraints (${report.missingCheckConstraints.length}): ${report.missingCheckConstraints.join(', ') || 'none'}`);
    console.log(`Demographics function & trigger present: ${report.hasDemographicsFunction && report.hasDemographicsTrigger}`);
    console.log(
      `Row counts: users=${report.counts.users}, developer_owners=${report.counts.developerOwners}, oauth_clients=${report.counts.oauthClients}, oauth_client_credentials=${report.counts.oauthClientCredentials}, developer_audit_logs=${report.counts.developerAuditLogs}`
    );

    if (!report.passed) {
      console.error('[db:verify] Verification FAILED:');
      for (const issue of report.issues) {
        console.error(` - ${issue}`);
      }
      await db.disconnect();
      process.exit(1);
    }

    console.log('[db:verify] Verification PASSED: Schema, migrations, indexes, constraints, and triggers match.');
    await db.disconnect();
    process.exit(0);
  } catch (err) {
    await db.disconnect().catch(() => {});
    console.error('[db:verify] Failed:', err instanceof Error ? err.message : String(err));
    process.exit(1);
  }
}

main();

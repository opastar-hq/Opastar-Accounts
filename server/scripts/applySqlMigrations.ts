import 'dotenv/config';
import { DatabaseService } from '../services/databaseService.ts';
import { inspectDatabaseSchema } from './dbVerificationCore.ts';
import { applyPendingSqlMigrations } from './migrateSqlCore.ts';

async function main(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) {
    console.error('[db:migrate-sql] Error: DATABASE_URL environment variable is missing.');
    process.exit(1);
  }

  const db = new DatabaseService(databaseUrl);
  const pool = db.getPool();

  try {
    const result = await applyPendingSqlMigrations(pool);
    console.log(
      `[db:migrate-sql] Applied (${result.applied.length}): ${result.applied.join(', ') || 'none'}`
    );
    if (result.skipped.length > 0) {
      console.log(
        `[db:migrate-sql] Already applied (${result.skipped.length}): ${result.skipped.join(', ')}`
      );
    }

    const report = await inspectDatabaseSchema(pool);
    await db.disconnect();

    if (!report.passed) {
      console.error('[db:migrate-sql] Post-migration verification FAILED:');
      for (const issue of report.issues) {
        console.error(` - ${issue}`);
      }
      process.exit(1);
    }

    console.log(
      `[db:migrate-sql] SUCCESS: Schema verified with all ${report.recordedMigrations.length} migrations recorded.`
    );
    process.exit(0);
  } catch (err) {
    await db.disconnect().catch(() => {});
    console.error('[db:migrate-sql] Failed:', err instanceof Error ? err.message : String(err));
    process.exit(1);
  }
}

main();

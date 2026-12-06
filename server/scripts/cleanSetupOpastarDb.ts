import 'dotenv/config';
import { DatabaseService } from '../services/databaseService.ts';
import {
  inspectDatabaseSchema,
  validateCleanResetGuardrails,
} from './dbVerificationCore.ts';
import { applyPendingSqlMigrations } from './migrateSqlCore.ts';

async function main(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) {
    console.error('[db:clean-setup] Error: DATABASE_URL environment variable is missing.');
    process.exit(1);
  }

  const db = new DatabaseService(databaseUrl);
  const pool = db.getPool();

  try {
    const dbRes = await pool.query<{ db_name: string; usr: string; can_create: boolean }>(`
      SELECT
        current_database() AS db_name,
        current_user AS usr,
        has_schema_privilege(current_user, 'public', 'CREATE') AS can_create;
    `);

    const info = dbRes.rows[0];
    if (!info) {
      throw new Error('Unable to inspect connected PostgreSQL database.');
    }

    const guard = validateCleanResetGuardrails({
      argv: process.argv.slice(2),
      actualDatabaseName: info.db_name,
    });

    if (!guard.allowed) {
      console.error(`[db:clean-setup] Refused: ${guard.reason}`);
      console.error(
        'Usage: npm run db:clean-setup -- --confirm-clean-reset --target-db=<exact_database_name>'
      );
      await db.disconnect();
      process.exit(1);
    }

    console.log(
      `[db:clean-setup] Confirmed target database "${info.db_name}" as role "${info.usr}".`
    );

    console.log('[db:clean-setup] Resetting ONLY schema "public" (preserving database/project/branch)...');
    await pool.query('DROP SCHEMA IF EXISTS "public" CASCADE;');
    await pool.query('CREATE SCHEMA "public";');
    await pool.query('GRANT USAGE, CREATE ON SCHEMA "public" TO CURRENT_USER;');
    await db.disconnect();

    console.log('[db:clean-setup] Applying Prisma SQL migrations via portable runner...');
    const runnerDb = new DatabaseService(databaseUrl);
    const runnerPool = runnerDb.getPool();
    try {
      const sqlResult = await applyPendingSqlMigrations(runnerPool);
      console.log(
        `[db:clean-setup] Applied migrations (${sqlResult.applied.length}): ${sqlResult.applied.join(', ')}`
      );
    } finally {
      await runnerDb.disconnect().catch(() => {});
    }

    const verifyDb = new DatabaseService(databaseUrl);
    const verifyPool = verifyDb.getPool();
    const report = await inspectDatabaseSchema(verifyPool);
    await verifyDb.disconnect();

    if (!report.passed) {
      console.error('[db:clean-setup] Post-migration verification FAILED:');
      for (const issue of report.issues) {
        console.error(` - ${issue}`);
      }
      process.exit(1);
    }

    console.log(
      `[db:clean-setup] SUCCESS: Clean schema established with all ${report.recordedMigrations.length} Prisma migrations verified.`
    );
    process.exit(0);
  } catch (err) {
    await db.disconnect().catch(() => {});
    console.error('[db:clean-setup] Failed:', err instanceof Error ? err.message : String(err));
    process.exit(1);
  }
}

main();

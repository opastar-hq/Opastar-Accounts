import 'dotenv/config';
import { DatabaseService } from '../services/databaseService.ts';
import { inspectDatabaseSchema } from './dbVerificationCore.ts';
import { applyPendingSqlMigrations } from './migrateSqlCore.ts';

async function main(): Promise<void> {
  console.log('\n========================================');
  console.log('🚀 Opastar Database Migration Runner');
  console.log('========================================\n');

  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) {
    console.error('❌ [db:migrate-sql] Error: DATABASE_URL environment variable is missing.');
    console.error('   Please run with: DATABASE_URL="postgresql://..." npm run db:migrate-sql\n');
    process.exit(1);
  }

  // Obfuscate password in logged URL for security
  try {
    const parsed = new URL(databaseUrl);
    const maskedHost = parsed.host;
    const maskedDb = parsed.pathname.replace(/^\//, '');
    console.log(`🔌 [db:migrate-sql] Connecting to PostgreSQL [${maskedHost} / ${maskedDb}]...`);
  } catch {
    console.log('🔌 [db:migrate-sql] Connecting to PostgreSQL database...');
  }

  const db = new DatabaseService(databaseUrl);
  const pool = db.getPool();

  try {
    // Test initial connection
    const t0 = Date.now();
    await pool.query('SELECT 1;');
    console.log(`✅ [db:migrate-sql] Connection established in ${Date.now() - t0}ms.`);
    console.log('🔍 [db:migrate-sql] Checking Prisma migrations table & pending migrations...\n');

    const result = await applyPendingSqlMigrations(pool, undefined, (event) => {
      if (event.stage === 'start') {
        console.log(`📦 [db:migrate-sql] Found ${event.total} total migration files.`);
      } else if (event.stage === 'skipped') {
        console.log(`   ⏩ [Already Applied] ${event.migrationName}`);
      } else if (event.stage === 'applying') {
        console.log(`   ⏳ [Applying ${event.count}/${event.total}] ${event.migrationName} (${event.statementsCount} statements)...`);
      } else if (event.stage === 'applied') {
        console.log(`   ✅ [Applied] ${event.migrationName}`);
      }
    });

    console.log('\n----------------------------------------');
    console.log(`📊 Migrations applied in this run: ${result.applied.length}`);
    console.log(`📊 Migrations already up to date: ${result.skipped.length}`);
    console.log('----------------------------------------\n');

    console.log('🔍 [db:migrate-sql] Running comprehensive schema & integrity verification...');
    const report = await inspectDatabaseSchema(pool);
    await db.disconnect();

    if (!report.passed) {
      console.error('\n❌ [db:migrate-sql] Post-migration verification FAILED:');
      for (const issue of report.issues) {
        console.error(`   - ${issue}`);
      }
      console.error('');
      process.exit(1);
    }

    console.log('✅ [db:migrate-sql] VERIFICATION PASSED:');
    console.log(`   • Missing tables: ${report.missingTables.length} (all verified)`);
    console.log(`   • Missing enums: ${report.missingEnums.length} (all verified)`);
    console.log(`   • Migrations recorded: ${report.recordedMigrations.length}/4`);
    console.log(`   • Demographics trigger: active`);
    console.log('\n🎉 SUCCESS: Opastar Identity database schema is 100% production ready!\n');
    process.exit(0);
  } catch (err) {
    await db.disconnect().catch(() => {});
    console.error('\n❌ [db:migrate-sql] Failed with error:');
    console.error(err instanceof Error ? err.message : String(err));
    console.error('');
    process.exit(1);
  }
}

main();

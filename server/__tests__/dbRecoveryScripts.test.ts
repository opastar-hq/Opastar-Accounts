import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyPendingSqlMigrations,
  listPrismaMigrationEntries,
} from '../scripts/migrateSqlCore.ts';
import {
  EXPECTED_CHECK_CONSTRAINTS,
  EXPECTED_CUSTOM_INDEXES,
  EXPECTED_ENUMS,
  EXPECTED_MIGRATIONS,
  EXPECTED_PUBLIC_TABLES,
  inspectDatabaseSchema,
  validateCleanResetGuardrails,
  type QueryablePool,
} from '../scripts/dbVerificationCore.ts';

function createMockPool(overrides?: {
  dbName?: string;
  hasMigrationsTable?: boolean;
  recordedMigrations?: string[];
  missingTable?: string;
  missingEnum?: string;
  missingIndex?: string;
  missingCheck?: string;
  hasDemographicsFn?: boolean;
  hasDemographicsTrg?: boolean;
  birthDateNullable?: boolean;
}): QueryablePool {
  const dbName = overrides?.dbName ?? 'opastar_identity';
  const hasMigrationsTable = overrides?.hasMigrationsTable ?? true;
  const recordedMigrations = overrides?.recordedMigrations ?? [...EXPECTED_MIGRATIONS];
  const tables = EXPECTED_PUBLIC_TABLES.filter((t) => t !== overrides?.missingTable);
  const enums = EXPECTED_ENUMS.filter((e) => e !== overrides?.missingEnum);
  const indexes = EXPECTED_CUSTOM_INDEXES.filter((i) => i !== overrides?.missingIndex);
  const checks = EXPECTED_CHECK_CONSTRAINTS.filter((c) => c !== overrides?.missingCheck);

  return {
    async query<T = Record<string, unknown>>(text: string): Promise<{ rows: T[] }> {
      if (text.includes('current_database()')) {
        return {
          rows: [
            {
              db_name: dbName,
              schema_name: 'public',
              role_name: 'opastar_identity_migrator',
              can_create: true,
            } as unknown as T,
          ],
        };
      }
      if (text.includes("table_name = '_prisma_migrations'")) {
        return { rows: [{ exists: hasMigrationsTable } as unknown as T] };
      }
      if (text.includes('FROM public._prisma_migrations')) {
        return {
          rows: recordedMigrations.map((m) => ({
            migration_name: m,
            finished_at: '2026-12-06T00:00:00Z',
            rolled_back_at: null,
          })) as unknown as T[],
        };
      }
      if (text.includes('FROM information_schema.tables')) {
        return {
          rows: tables.map((t) => ({ table_name: t })) as unknown as T[],
        };
      }
      if (text.includes('FROM pg_type t')) {
        return {
          rows: enums.map((e) => ({
            enum_name: e,
            vals:
              e === 'VerificationTokenPurpose'
                ? 'registration,email_add,email_change'
                : 'active',
          })) as unknown as T[],
        };
      }
      if (text.includes('FROM pg_indexes')) {
        return {
          rows: indexes.map((i) => ({ indexname: i })) as unknown as T[],
        };
      }
      if (text.includes('FROM pg_constraint con')) {
        return {
          rows: checks.map((c) => ({ conname: c })) as unknown as T[],
        };
      }
      if (text.includes('FROM pg_proc p')) {
        return {
          rows: [{ exists: overrides?.hasDemographicsFn ?? true } as unknown as T],
        };
      }
      if (text.includes('FROM pg_trigger tg')) {
        return {
          rows: [{ exists: overrides?.hasDemographicsTrg ?? true } as unknown as T],
        };
      }
      if (text.includes("column_name IN ('birth_date', 'gender')")) {
        return {
          rows: [
            {
              column_name: 'birth_date',
              is_nullable: (overrides?.birthDateNullable ?? true) ? 'YES' : 'NO',
            },
            { column_name: 'gender', is_nullable: 'YES' },
          ] as unknown as T[],
        };
      }
      if (text.includes('AS users_cnt')) {
        return {
          rows: [
            {
              users_cnt: 0,
              owners_cnt: 0,
              clients_cnt: 0,
              creds_cnt: 0,
              audit_cnt: 0,
            } as unknown as T,
          ],
        };
      }
      throw new Error(`Unexpected SQL in mock: ${text}`);
    },
  };
}

test('Clean setup guardrails require explicit confirmation, exact target db match, and reject other product DBs', () => {
  const missingConfirm = validateCleanResetGuardrails({
    argv: ['--target-db=neondb'],
    actualDatabaseName: 'neondb',
  });
  assert.equal(missingConfirm.allowed, false);

  const missingTarget = validateCleanResetGuardrails({
    argv: ['--confirm-clean-reset'],
    actualDatabaseName: 'neondb',
  });
  assert.equal(missingTarget.allowed, false);

  const mismatched = validateCleanResetGuardrails({
    argv: ['--confirm-clean-reset', '--target-db=opastar_identity'],
    actualDatabaseName: 'neondb',
  });
  assert.equal(mismatched.allowed, false);

  for (const forbiddenDb of ['opastar_web', 'kespend_app', 'kespend', 'notes_app']) {
    const blocked = validateCleanResetGuardrails({
      argv: ['--confirm-clean-reset', `--target-db=${forbiddenDb}`],
      actualDatabaseName: forbiddenDb,
    });
    assert.equal(blocked.allowed, false);
    assert.match(blocked.reason || '', /another Opastar product/i);
  }

  const valid = validateCleanResetGuardrails({
    argv: ['--confirm-clean-reset', '--target-db=neondb'],
    actualDatabaseName: 'neondb',
  });
  assert.equal(valid.allowed, true);
});

test('inspectDatabaseSchema passes when all migrations, 24 tables, 17 enums, indexes, checks, and trigger exist', async () => {
  const report = await inspectDatabaseSchema(createMockPool());
  assert.equal(report.passed, true);
  assert.equal(report.issues.length, 0);
  assert.equal(report.recordedMigrations.length, EXPECTED_MIGRATIONS.length);
});

test('inspectDatabaseSchema fails when _prisma_migrations, CHECK constraints, or trigger are missing (db-push drift)', async () => {
  const report = await inspectDatabaseSchema(
    createMockPool({
      hasMigrationsTable: false,
      recordedMigrations: [],
      missingIndex: 'uq_user_emails_primary_per_user',
      missingCheck: 'chk_oauth_clients_public_requires_pkce',
      hasDemographicsTrg: false,
      birthDateNullable: false,
    })
  );
  assert.equal(report.passed, false);
  assert.ok(report.issues.some((i) => i.includes('_prisma_migrations')));
  assert.ok(report.issues.some((i) => i.includes('uq_user_emails_primary_per_user')));
  assert.ok(report.issues.some((i) => i.includes('chk_oauth_clients_public_requires_pkce')));
  assert.ok(report.issues.some((i) => i.includes('trg_users_require_demographics_on_new_rows')));
  assert.ok(report.issues.some((i) => i.includes('nullable')));
});

test('listPrismaMigrationEntries reads all ordered SQL migrations with SHA-256 checksums', () => {
  const entries = listPrismaMigrationEntries();
  assert.deepEqual(
    entries.map((e) => e.name),
    [...EXPECTED_MIGRATIONS]
  );
  for (const entry of entries) {
    assert.match(entry.checksum, /^[0-9a-f]{64}$/);
    assert.ok(entry.sqlStatements.join('\n').length > 20);
  }
});

test('applyPendingSqlMigrations executes only unapplied SQL migrations in order and records them', async () => {
  const executedSqlStatements: string[] = [];
  const rows: Array<{
    id: string;
    migration_name: string;
    finished_at: string | null;
    rolled_back_at: string | null;
  }> = [
    {
      id: 'existing-1',
      migration_name: EXPECTED_MIGRATIONS[0],
      finished_at: '2026-12-06T00:00:00Z',
      rolled_back_at: null,
    },
  ];

  const mockPool: QueryablePool = {
    async query<T = Record<string, unknown>>(
      text: string,
      params?: unknown[]
    ): Promise<{ rows: T[] }> {
      if (text.includes('CREATE TABLE IF NOT EXISTS "public"."_prisma_migrations"')) {
        return { rows: [] };
      }
      if (text.includes('FROM "public"."_prisma_migrations"')) {
        return { rows: rows as unknown as T[] };
      }
      if (text.includes('INSERT INTO "public"."_prisma_migrations"')) {
        rows.push({
          id: String(params?.[0] ?? ''),
          migration_name: String(params?.[2] ?? ''),
          finished_at: null,
          rolled_back_at: null,
        });
        return { rows: [] };
      }
      if (text.includes('UPDATE "public"."_prisma_migrations"') && text.includes('finished_at')) {
        const target = rows.find((r) => r.id === String(params?.[0] ?? ''));
        if (target) target.finished_at = new Date().toISOString();
        return { rows: [] };
      }
      executedSqlStatements.push(text);
      return { rows: [] };
    },
  };

  const result = await applyPendingSqlMigrations(mockPool);
  assert.deepEqual(result.skipped, [EXPECTED_MIGRATIONS[0]]);
  assert.deepEqual(result.applied, [...EXPECTED_MIGRATIONS.slice(1)]);
  assert.equal(result.applied.length, EXPECTED_MIGRATIONS.length - 1);
});

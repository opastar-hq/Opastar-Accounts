import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { QueryablePool } from './dbVerificationCore.ts';

export interface SqlMigrationEntry {
  name: string;
  sqlStatements: string[];
  checksum: string;
}

export type MigrationProgressEvent =
  | { stage: 'start'; total: number }
  | { stage: 'skipped'; migrationName: string }
  | { stage: 'applying'; migrationName: string; count: number; total: number; statementsCount: number }
  | { stage: 'applied'; migrationName: string };

export function listPrismaMigrationEntries(
  migrationsDir: string = path.resolve(process.cwd(), 'prisma', 'migrations')
): SqlMigrationEntry[] {
  if (!fs.existsSync(migrationsDir)) {
    throw new Error(`Migrations directory not found: ${migrationsDir}`);
  }
  const dirs = fs
    .readdirSync(migrationsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();

  const entries: SqlMigrationEntry[] = [];
  for (const dirName of dirs) {
    const sqlPath = path.join(migrationsDir, dirName, 'migration.sql');
    if (!fs.existsSync(sqlPath)) continue;
    const rawSql = fs.readFileSync(sqlPath, 'utf8');
    const checksum = crypto.createHash('sha256').update(rawSql).digest('hex');
    const sqlStatements = splitSqlFileIntoStatements(rawSql);
    entries.push({ name: dirName, sqlStatements, checksum });
  }
  return entries;
}

export function splitSqlFileIntoStatements(sql: string): string[] {
  const statements: string[] = [];
  let current = '';
  let inSingleQuote = false;
  let activeDollarTag: string | null = null;

  let i = 0;
  while (i < sql.length) {
    const char = sql[i];
    const nextChar = sql[i + 1];

    // Single-line comment: ignore until newline if not inside single quote or dollar quote
    if (!inSingleQuote && !activeDollarTag && char === '-' && nextChar === '-') {
      const nextNewline = sql.indexOf('\n', i);
      if (nextNewline === -1) break;
      i = nextNewline + 1;
      continue;
    }

    // Single quote handling (standard SQL literals)
    if (!activeDollarTag && char === "'") {
      if (inSingleQuote && nextChar === "'") {
        current += "''";
        i += 2;
        continue;
      }
      inSingleQuote = !inSingleQuote;
      current += char;
      i++;
      continue;
    }

    // PostgreSQL dollar-quoting ($...$ or $tag$...$tag$)
    if (!inSingleQuote && char === '$') {
      const rest = sql.slice(i);
      const match = rest.match(/^\$([a-zA-Z0-9_]*)\$/);
      if (match) {
        const tag = match[0];
        if (!activeDollarTag) {
          activeDollarTag = tag;
        } else if (activeDollarTag === tag) {
          activeDollarTag = null;
        }
        current += tag;
        i += tag.length;
        continue;
      }
    }

    // Statement boundary: semicolon outside single quotes and dollar quotes
    if (!inSingleQuote && !activeDollarTag && char === ';') {
      const trimmed = current.trim();
      if (trimmed) {
        statements.push(trimmed);
      }
      current = '';
      i++;
      continue;
    }

    current += char;
    i++;
  }

  const leftover = current.trim();
  if (leftover) {
    statements.push(leftover);
  }
  return statements;
}

export function isIgnorableDuplicateError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const err = error as { code?: string; message?: string };
  if (err.code === '42710') return true; // duplicate_object (type, constraint, trigger)
  if (err.code === '42P07') return true; // duplicate_table (table or relation/index already exists)
  if (err.code === '42701') return true; // duplicate_column
  if (typeof err.message === 'string') {
    const msg = err.message.toLowerCase();
    if (
      msg.includes('already exists') ||
      msg.includes('duplicate key value violates unique constraint')
    ) {
      return true;
    }
  }
  return false;
}

export async function ensurePrismaMigrationsTable(pool: QueryablePool): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS "public"."_prisma_migrations" (
      "id" VARCHAR(36) NOT NULL,
      "checksum" VARCHAR(64) NOT NULL,
      "finished_at" TIMESTAMPTZ,
      "migration_name" VARCHAR(255) NOT NULL,
      "logs" TEXT,
      "rolled_back_at" TIMESTAMPTZ,
      "started_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
      "applied_steps_count" INTEGER NOT NULL DEFAULT 0,
      CONSTRAINT "_prisma_migrations_pkey" PRIMARY KEY ("id")
    );
  `);
}

export async function applyPendingSqlMigrations(
  pool: QueryablePool,
  migrationsDir: string = path.resolve(process.cwd(), 'prisma', 'migrations'),
  onProgress?: (event: MigrationProgressEvent) => void
): Promise<{ applied: string[]; skipped: string[] }> {
  const entries = listPrismaMigrationEntries(migrationsDir);
  await ensurePrismaMigrationsTable(pool);

  onProgress?.({ stage: 'start', total: entries.length });

  const existingRes = await pool.query<{
    migration_name: string;
    finished_at: string | null;
    rolled_back_at: string | null;
  }>(`
    SELECT migration_name, finished_at, rolled_back_at
    FROM "public"."_prisma_migrations";
  `);

  const appliedSet = new Set(
    existingRes.rows
      .filter((r) => r.finished_at !== null && r.rolled_back_at === null)
      .map((r) => r.migration_name)
  );

  const applied: string[] = [];
  const skipped: string[] = [];

  let count = 0;
  for (const entry of entries) {
    count++;
    if (appliedSet.has(entry.name)) {
      skipped.push(entry.name);
      onProgress?.({ stage: 'skipped', migrationName: entry.name });
      continue;
    }

    onProgress?.({
      stage: 'applying',
      migrationName: entry.name,
      count,
      total: entries.length,
      statementsCount: entry.sqlStatements.length,
    });

    // Clean up any previously failed/partial attempt record for this migration
    await pool
      .query(
        `
          DELETE FROM "public"."_prisma_migrations"
          WHERE "migration_name" = $1 AND "finished_at" IS NULL;
        `,
        [entry.name]
      )
      .catch(() => {});

    const migrationId = crypto.randomUUID();
    await pool.query(
      `
        INSERT INTO "public"."_prisma_migrations" ("id", "checksum", "migration_name", "applied_steps_count")
        VALUES ($1, $2, $3, 0);
      `,
      [migrationId, entry.checksum, entry.name]
    );

    try {
      for (const stmt of entry.sqlStatements) {
        try {
          await pool.query(stmt);
        } catch (stmtErr) {
          if (isIgnorableDuplicateError(stmtErr)) {
            // Already created in a prior partial run, safe to resume
            continue;
          }
          throw stmtErr;
        }
      }

      await pool.query(
        `
          UPDATE "public"."_prisma_migrations"
          SET "finished_at" = now(), "applied_steps_count" = $2
          WHERE "id" = $1;
        `,
        [migrationId, entry.sqlStatements.length]
      );
      applied.push(entry.name);
      onProgress?.({ stage: 'applied', migrationName: entry.name });
    } catch (error) {
      const errMessage = error instanceof Error ? error.message : String(error);
      await pool
        .query(
          `
            UPDATE "public"."_prisma_migrations"
            SET "logs" = $2
            WHERE "id" = $1;
          `,
          [migrationId, errMessage.slice(0, 4000)]
        )
        .catch(() => {});
      throw error;
    }
  }

  return { applied, skipped };
}

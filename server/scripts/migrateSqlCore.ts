import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { QueryablePool } from './dbVerificationCore.ts';

export interface SqlMigrationEntry {
  name: string;
  sqlStatements: string[];
  checksum: string;
}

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

function splitSqlFileIntoStatements(sql: string): string[] {
  const statements: string[] = [];
  let current = '';
  let inDollarQuote = false;
  const lines = sql.split('\n');
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('--') && !inDollarQuote) {
      continue;
    }
    const dollarMatches = line.match(/\$\$/g);
    if (dollarMatches) {
      for (const _m of dollarMatches) {
        inDollarQuote = !inDollarQuote;
      }
    }
    current += line + '\n';
    if (!inDollarQuote && trimmed.endsWith(';')) {
      const stmt = current.trim();
      if (stmt) {
        statements.push(stmt);
      }
      current = '';
    }
  }
  const leftover = current.trim();
  if (leftover) {
    statements.push(leftover);
  }
  return statements;
}

function orderStatementsForExecution(statements: string[]): string[] {
  const types: string[] = [];
  const tables: string[] = [];
  const indexes: string[] = [];
  const data: string[] = [];
  const constraints: string[] = [];
  const others: string[] = [];

  for (const stmt of statements) {
    const upper = stmt.toUpperCase().trim();
    if (upper.startsWith('CREATE TYPE') || upper.startsWith('ALTER TYPE')) {
      types.push(stmt);
    } else if (upper.startsWith('CREATE TABLE')) {
      tables.push(stmt);
    } else if (upper.startsWith('CREATE UNIQUE INDEX') || upper.startsWith('CREATE INDEX')) {
      indexes.push(stmt);
    } else if (upper.startsWith('INSERT') || upper.startsWith('UPDATE') || upper.startsWith('DELETE')) {
      data.push(stmt);
    } else if (upper.includes('ADD CONSTRAINT') || upper.includes('FOREIGN KEY')) {
      constraints.push(stmt);
    } else {
      others.push(stmt);
    }
  }

  // Execution order to ensure UNIQUE INDEX exists before INSERT ... ON CONFLICT
  return [...types, ...tables, ...indexes, ...data, ...constraints, ...others];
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
  migrationsDir: string = path.resolve(process.cwd(), 'prisma', 'migrations')
): Promise<{ applied: string[]; skipped: string[] }> {
  const entries = listPrismaMigrationEntries(migrationsDir);
  await ensurePrismaMigrationsTable(pool);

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

  for (const entry of entries) {
    if (appliedSet.has(entry.name)) {
      skipped.push(entry.name);
      continue;
    }

    const migrationId = crypto.randomUUID();
    await pool.query(
      `
        INSERT INTO "public"."_prisma_migrations" ("id", "checksum", "migration_name", "applied_steps_count")
        VALUES ($1, $2, $3, 0);
      `,
      [migrationId, entry.checksum, entry.name]
    );

    try {
      const orderedStatements = orderStatementsForExecution(entry.sqlStatements);
      for (const stmt of orderedStatements) {
        await pool.query(stmt);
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

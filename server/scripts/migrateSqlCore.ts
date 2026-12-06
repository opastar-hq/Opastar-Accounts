import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { QueryablePool } from './dbVerificationCore.ts';

export interface SqlMigrationEntry {
  name: string;
  sql: string;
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
    const sql = fs.readFileSync(sqlPath, 'utf8');
    const checksum = crypto.createHash('sha256').update(sql).digest('hex');
    entries.push({ name: dirName, sql, checksum });
  }

  return entries;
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
      // Execute entire migration file as a single multi-statement block
      await pool.query(entry.sql);

      await pool.query(
        `
          UPDATE "public"."_prisma_migrations"
          SET "finished_at" = now(), "applied_steps_count" = 1
          WHERE "id" = $1;
        `,
        [migrationId]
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

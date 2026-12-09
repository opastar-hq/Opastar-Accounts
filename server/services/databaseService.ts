import { PrismaPg } from '@prisma/adapter-pg';
import pg from 'pg';
import { PrismaClient, type Prisma } from '../generated/prisma/client.ts';

const { Pool } = pg;

export interface DatabaseHealthResult {
  configured: boolean;
  connected: boolean;
  latencyMs?: number;
  error?: string;
}

const LEGACY_ALIASES_TO_VERIFY_FULL = new Set(['prefer', 'require', 'verify-ca']);

/**
 * Normalizes legacy PostgreSQL `sslmode` aliases (`prefer`, `require`, `verify-ca`)
 * to explicit `sslmode=verify-full` unless `uselibpqcompat=true` is explicitly set.
 * Preserves current `pg` v8 TLS verification semantics without runtime warnings
 * and prevents silent downgrade when upgrading to `pg` v9 / `pg-connection-string` v3.
 */
export function normalizePostgresConnectionString(databaseUrl: string): string {
  const trimmed = databaseUrl.trim();
  if (!trimmed) return '';

  try {
    const parsed = new URL(trimmed);
    const useLibpqCompat =
      parsed.searchParams.get('uselibpqcompat')?.trim().toLowerCase() === 'true';
    const sslMode = parsed.searchParams.get('sslmode')?.trim().toLowerCase();

    if (!useLibpqCompat && sslMode && LEGACY_ALIASES_TO_VERIFY_FULL.has(sslMode)) {
      parsed.searchParams.set('sslmode', 'verify-full');
      return parsed.toString();
    }
  } catch {
    return trimmed;
  }

  return trimmed;
}

export class DatabaseService {
  private readonly connectionString: string;
  private pool: pg.Pool | null = null;
  private prisma: PrismaClient | null = null;

  constructor(databaseUrl: string) {
    this.connectionString = normalizePostgresConnectionString(databaseUrl);
  }

  isConfigured(): boolean {
    return Boolean(this.connectionString);
  }

  getPool(): pg.Pool {
    if (!this.connectionString) {
      throw new Error(
        'PostgreSQL DATABASE_URL is not configured. Configure DATABASE_URL to connect.'
      );
    }

    if (!this.pool) {
      const isServerless = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
      this.pool = new Pool({
        connectionString: this.connectionString,
        max: isServerless ? 5 : 15,
        idleTimeoutMillis: isServerless ? 20_000 : 30_000,
        connectionTimeoutMillis: 10_000,
        keepAlive: true,
        keepAliveInitialDelayMillis: 10_000,
      });

      this.pool.on('error', (err) => {
        console.error('[db] unexpected idle PostgreSQL pool error:', err.message);
      });
    }

    return this.pool;
  }

  getClient(): PrismaClient {
    const pool = this.getPool();

    if (!this.prisma) {
      const adapter = new PrismaPg(pool);
      this.prisma = new PrismaClient({
        adapter,
        log:
          process.env.NODE_ENV === 'production'
            ? ['error', 'warn']
            : ['error', 'warn'],
      });
    }

    return this.prisma;
  }

  async withTransaction<T>(
    fn: (tx: Prisma.TransactionClient) => Promise<T>
  ): Promise<T> {
    const client = this.getClient();
    return client.$transaction(fn, {
      maxWait: 10_000,
      timeout: 15_000,
    });
  }

  async checkHealth(): Promise<DatabaseHealthResult> {
    if (!this.isConfigured()) {
      return {
        configured: false,
        connected: false,
      };
    }

    const startedAt = Date.now();
    try {
      const client = this.getClient();
      await client.$queryRawUnsafe('SELECT 1');
      return {
        configured: true,
        connected: true,
        latencyMs: Date.now() - startedAt,
      };
    } catch (error) {
      return {
        configured: true,
        connected: false,
        error: error instanceof Error ? error.message : 'Database connection error',
      };
    }
  }

  async disconnect(): Promise<void> {
    if (this.prisma) {
      await this.prisma.$disconnect();
      this.prisma = null;
    }
    if (this.pool) {
      await this.pool.end();
      this.pool = null;
    }
  }
}

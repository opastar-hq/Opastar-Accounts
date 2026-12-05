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

export class DatabaseService {
  private readonly connectionString: string;
  private pool: pg.Pool | null = null;
  private prisma: PrismaClient | null = null;

  constructor(databaseUrl: string) {
    this.connectionString = databaseUrl.trim();
  }

  isConfigured(): boolean {
    return Boolean(this.connectionString);
  }

  getClient(): PrismaClient {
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
      });

      this.pool.on('error', (err) => {
        console.error('[db] unexpected idle PostgreSQL pool error:', err.message);
      });
    }

    if (!this.prisma) {
      const adapter = new PrismaPg(this.pool);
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
    return client.$transaction(fn);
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

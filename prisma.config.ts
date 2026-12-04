import 'dotenv/config';
import { defineConfig } from 'prisma/config';

const FALLBACK_CLI_DATABASE_URL =
  'postgresql://localhost:5432/opastar_identity?schema=public';

function resolveCliDatabaseUrl(): string {
  const direct = process.env.DATABASE_URL?.trim();
  if (direct) return direct;

  const host = process.env.PGHOST?.trim();
  const user = process.env.PGUSER?.trim();
  const password = process.env.PGPASSWORD?.trim();
  const database = process.env.PGDATABASE?.trim();
  const port = process.env.PGPORT?.trim() || '5432';

  if (host && user && password && database) {
    const url = new URL(`postgresql://${host}:${port}/${encodeURIComponent(database)}?schema=public`);
    url.username = user;
    url.password = password;
    return url.toString();
  }

  return FALLBACK_CLI_DATABASE_URL;
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
  },
  datasource: {
    // Allows `prisma generate` and `prisma validate` to succeed without a live DATABASE_URL;
    // runtime connections in DatabaseService strictly require a configured DATABASE_URL.
    url: resolveCliDatabaseUrl(),
  },
});

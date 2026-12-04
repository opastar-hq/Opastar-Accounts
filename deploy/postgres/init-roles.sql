-- ==============================================================================
-- Opastar Central Identity Database & Least-Privilege Role Provisioning
-- Target: PostgreSQL 16 (Ubuntu VPS / Self-Hosted Docker / Private Data Center)
-- ==============================================================================
-- Usage:
--   1. Run as PostgreSQL superuser / cluster admin before running Prisma migrations.
--   2. Replace placeholder passwords using strong random values (`openssl rand -hex 32`).
--   3. Keep `opastar_identity_migrator` for `prisma migrate deploy` ONLY;
--      set `DATABASE_URL` in application runtime to `opastar_identity_app`.
-- ==============================================================================

-- Dedicated schema/migration owner role (used strictly during CI/deploy migrations)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'opastar_identity_migrator') THEN
    CREATE ROLE opastar_identity_migrator WITH LOGIN PASSWORD 'CHANGE_ME_MIGRATOR_PASSWORD' NOSUPERUSER NOCREATEDB NOCREATEROLE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'opastar_identity_app') THEN
    CREATE ROLE opastar_identity_app WITH LOGIN PASSWORD 'CHANGE_ME_APP_PASSWORD' NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
  END IF;
END
$$;

-- Create dedicated central identity database owned by migrator role
SELECT 'CREATE DATABASE opastar_identity OWNER opastar_identity_migrator'
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'opastar_identity')\gexec

\connect opastar_identity

-- Lock down public schema creation rights and grant explicit least-privilege access
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE, CREATE ON SCHEMA public TO opastar_identity_migrator;
GRANT USAGE ON SCHEMA public TO opastar_identity_app;

-- Grant DML-only permissions to runtime application role (no DDL, no DROP/ALTER)
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO opastar_identity_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO opastar_identity_app;

ALTER DEFAULT PRIVILEGES FOR ROLE opastar_identity_migrator IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO opastar_identity_app;

ALTER DEFAULT PRIVILEGES FOR ROLE opastar_identity_migrator IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO opastar_identity_app;

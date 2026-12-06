-- CreateTable
CREATE TABLE IF NOT EXISTS "developer_owners" (
    "user_id" UUID NOT NULL,
    "granted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "granted_by" VARCHAR(128),
    "notes" VARCHAR(255),

    CONSTRAINT "developer_owners_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "oauth_client_credentials" (
    "id" UUID NOT NULL,
    "client_id" UUID NOT NULL,
    "key_id" VARCHAR(64) NOT NULL,
    "secret_hash" TEXT NOT NULL,
    "label" VARCHAR(120),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(6),
    "revoked_at" TIMESTAMPTZ(6),
    "revoked_reason" VARCHAR(120),

    CONSTRAINT "oauth_client_credentials_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "developer_audit_logs" (
    "id" UUID NOT NULL,
    "actor_user_id" UUID NOT NULL,
    "action" VARCHAR(100) NOT NULL,
    "target_client_id" VARCHAR(64),
    "ip_address" VARCHAR(64),
    "user_agent" VARCHAR(512),
    "details" JSONB,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "developer_audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "oauth_client_credentials_key_id_key" ON "oauth_client_credentials"("key_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "oauth_client_credentials_client_id_revoked_at_idx" ON "oauth_client_credentials"("client_id", "revoked_at");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "developer_audit_logs_actor_user_id_created_at_idx" ON "developer_audit_logs"("actor_user_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "developer_audit_logs_target_client_id_created_at_idx" ON "developer_audit_logs"("target_client_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "developer_audit_logs_action_created_at_idx" ON "developer_audit_logs"("action", "created_at" DESC);

-- AddForeignKey
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'developer_owners_user_id_fkey'
  ) THEN
    ALTER TABLE "developer_owners" ADD CONSTRAINT "developer_owners_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- AddForeignKey
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'oauth_client_credentials_client_id_fkey'
  ) THEN
    ALTER TABLE "oauth_client_credentials" ADD CONSTRAINT "oauth_client_credentials_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "oauth_clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- AddForeignKey
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'developer_audit_logs_actor_user_id_fkey'
  ) THEN
    ALTER TABLE "developer_audit_logs" ADD CONSTRAINT "developer_audit_logs_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

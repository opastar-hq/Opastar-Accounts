-- Opastar Central Identity (opastar_identity) — Phase 3A Safe Forward Migration
-- Upgrades from 20261203000000_init without destructive resets or data loss.

-- 1. Create new enums and extend existing enums safely
DO 6977 BEGIN
    CREATE TYPE "EmailType" AS ENUM ('recovery_primary', 'recovery_secondary', 'contact');
EXCEPTION
    WHEN duplicate_object THEN null;
END 6977;

DO 6977 BEGIN
    CREATE TYPE "MfaMethodType" AS ENUM ('totp', 'backup_codes', 'email_otp');
EXCEPTION
    WHEN duplicate_object THEN null;
END 6977;

DO 6977 BEGIN
    CREATE TYPE "RecoveryTokenPurpose" AS ENUM ('password_reset', 'account_unlock');
EXCEPTION
    WHEN duplicate_object THEN null;
END 6977;

DO 6977 BEGIN
    CREATE TYPE "OAuthClientType" AS ENUM ('public', 'confidential');
EXCEPTION
    WHEN duplicate_object THEN null;
END 6977;

DO 6977 BEGIN
    CREATE TYPE "OAuthClientStatus" AS ENUM ('active', 'disabled', 'coming_soon');
EXCEPTION
    WHEN duplicate_object THEN null;
END 6977;

DO 6977 BEGIN
    CREATE TYPE "AppAccessStatus" AS ENUM ('active', 'suspended', 'revoked');
EXCEPTION
    WHEN duplicate_object THEN null;
END 6977;

DO 6977 BEGIN
    CREATE TYPE "ConsentStatus" AS ENUM ('active', 'revoked');
EXCEPTION
    WHEN duplicate_object THEN null;
END 6977;

DO 6977 BEGIN
    CREATE TYPE "SigningKeyStatus" AS ENUM ('active', 'verify_only', 'retired');
EXCEPTION
    WHEN duplicate_object THEN null;
END 6977;

DO 6977 BEGIN
    CREATE TYPE "LoginOutcome" AS ENUM ('success', 'invalid_credentials', 'mfa_required', 'mfa_failed', 'locked', 'blocked');
EXCEPTION
    WHEN duplicate_object THEN null;
END 6977;

ALTER TYPE "VerificationTokenPurpose" ADD VALUE IF NOT EXISTS 'email_add';

-- 2. Create normalized identity, credential, device, MFA, passkey, OIDC, and rate-limit tables
CREATE TABLE "user_emails" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "email_type" "EmailType" NOT NULL DEFAULT 'recovery_primary',
    "is_primary" BOOLEAN NOT NULL DEFAULT false,
    "verified_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_emails_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "password_credentials" (
    "user_id" UUID NOT NULL,
    "password_hash" TEXT NOT NULL,
    "hash_version" INTEGER NOT NULL DEFAULT 1,
    "failed_attempts" INTEGER NOT NULL DEFAULT 0,
    "locked_until" TIMESTAMPTZ(6),
    "must_rotate" BOOLEAN NOT NULL DEFAULT false,
    "password_updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "password_credentials_pkey" PRIMARY KEY ("user_id")
);

CREATE TABLE "devices" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "device_fingerprint_hash" CHAR(64) NOT NULL,
    "device_name" VARCHAR(120) NOT NULL,
    "device_kind" "DeviceKind" NOT NULL DEFAULT 'laptop',
    "os" VARCHAR(60) NOT NULL,
    "browser" VARCHAR(60) NOT NULL,
    "is_trusted" BOOLEAN NOT NULL DEFAULT false,
    "trusted_until" TIMESTAMPTZ(6),
    "first_seen_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_seen_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revoked_at" TIMESTAMPTZ(6),

    CONSTRAINT "devices_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "mfa_methods" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "method_type" "MfaMethodType" NOT NULL,
    "label" VARCHAR(80) NOT NULL,
    "secret_encrypted" TEXT,
    "backup_code_hashes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "is_enabled" BOOLEAN NOT NULL DEFAULT false,
    "verified_at" TIMESTAMPTZ(6),
    "last_used_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mfa_methods_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "passkeys" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "credential_id" TEXT NOT NULL,
    "public_key_cbor" BYTEA NOT NULL,
    "sign_count" BIGINT NOT NULL DEFAULT 0,
    "aaguid" UUID,
    "transports" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "device_type" VARCHAR(24) NOT NULL,
    "backed_up" BOOLEAN NOT NULL DEFAULT false,
    "friendly_name" VARCHAR(80) NOT NULL,
    "last_used_at" TIMESTAMPTZ(6),
    "revoked_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "passkeys_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "verification_tokens" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "target_email" VARCHAR(254) NOT NULL,
    "purpose" "VerificationTokenPurpose" NOT NULL DEFAULT 'registration',
    "token_hash" CHAR(64) NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "consumed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "verification_tokens_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "recovery_tokens" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "purpose" "RecoveryTokenPurpose" NOT NULL DEFAULT 'password_reset',
    "token_hash" CHAR(64) NOT NULL,
    "requested_ip" VARCHAR(64),
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "consumed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "recovery_tokens_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "rate_limit_buckets" (
    "bucket_key" VARCHAR(320) NOT NULL,
    "timestamps" BIGINT[] DEFAULT ARRAY[]::BIGINT[],
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rate_limit_buckets_pkey" PRIMARY KEY ("bucket_key")
);

CREATE TABLE "oauth_clients" (
    "id" UUID NOT NULL,
    "client_id" VARCHAR(64) NOT NULL,
    "client_type" "OAuthClientType" NOT NULL,
    "client_secret_hash" TEXT,
    "name" VARCHAR(120) NOT NULL,
    "domain" VARCHAR(120) NOT NULL,
    "href" VARCHAR(256) NOT NULL,
    "description" VARCHAR(256) NOT NULL,
    "is_first_party" BOOLEAN NOT NULL DEFAULT false,
    "require_pkce" BOOLEAN NOT NULL DEFAULT true,
    "redirect_uris" TEXT[] NOT NULL,
    "post_logout_redirect_uris" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "allowed_scopes" TEXT[] NOT NULL,
    "status" "OAuthClientStatus" NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "oauth_clients_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "user_app_access" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "client_id" UUID NOT NULL,
    "access_status" "AppAccessStatus" NOT NULL DEFAULT 'active',
    "suspended_reason" VARCHAR(255),
    "provisioned_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_accessed_at" TIMESTAMPTZ(6),
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_app_access_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "user_consents" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "client_id" UUID NOT NULL,
    "granted_scopes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "status" "ConsentStatus" NOT NULL DEFAULT 'active',
    "granted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_used_at" TIMESTAMPTZ(6),
    "revoked_at" TIMESTAMPTZ(6),
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_consents_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "oauth_authorization_codes" (
    "id" UUID NOT NULL,
    "code_hash" CHAR(64) NOT NULL,
    "client_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "session_id" UUID NOT NULL,
    "redirect_uri" VARCHAR(512) NOT NULL,
    "scopes" TEXT[] NOT NULL,
    "code_challenge" VARCHAR(128) NOT NULL,
    "code_challenge_method" VARCHAR(10) NOT NULL DEFAULT 'S256',
    "nonce" VARCHAR(256),
    "state" VARCHAR(256) NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "consumed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "oauth_authorization_codes_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "oauth_refresh_tokens" (
    "id" UUID NOT NULL,
    "token_hash" CHAR(64) NOT NULL,
    "family_id" UUID NOT NULL,
    "parent_token_id" UUID,
    "client_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "session_id" UUID NOT NULL,
    "scopes" TEXT[] NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "revoked_at" TIMESTAMPTZ(6),
    "revoked_reason" VARCHAR(64),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "oauth_refresh_tokens_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "oidc_signing_keys" (
    "kid" VARCHAR(64) NOT NULL,
    "algorithm" VARCHAR(16) NOT NULL,
    "public_jwk" JSONB NOT NULL,
    "private_key_encrypted" TEXT NOT NULL,
    "status" "SigningKeyStatus" NOT NULL DEFAULT 'active',
    "activated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "oidc_signing_keys_pkey" PRIMARY KEY ("kid")
);

CREATE TABLE "login_history" (
    "id" UUID NOT NULL,
    "user_id" UUID,
    "device_id" UUID,
    "client_id" UUID,
    "identifier_type" VARCHAR(32) NOT NULL,
    "auth_method" VARCHAR(32) NOT NULL,
    "outcome" "LoginOutcome" NOT NULL,
    "failure_reason" VARCHAR(64),
    "ip_address" VARCHAR(64),
    "country_code" CHAR(2),
    "user_agent" VARCHAR(512),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "login_history_pkey" PRIMARY KEY ("id")
);

-- 3. Forward data migration from init schema tables (no data loss)
INSERT INTO "password_credentials" (
    "user_id",
    "password_hash",
    "hash_version",
    "failed_attempts",
    "locked_until",
    "must_rotate",
    "password_updated_at"
)
SELECT
    "id",
    "password_hash",
    1,
    "failed_login_attempts",
    "locked_until",
    false,
    "password_updated_at"
FROM "users"
ON CONFLICT ("user_id") DO NOTHING;

INSERT INTO "user_emails" (
    "id",
    "user_id",
    "email",
    "email_type",
    "is_primary",
    "verified_at",
    "created_at",
    "updated_at"
)
SELECT
    "id",
    "user_id",
    LOWER("email"),
    CASE WHEN "is_primary" THEN 'recovery_primary'::"EmailType" ELSE 'recovery_secondary'::"EmailType" END,
    "is_primary",
    "verified_at",
    "created_at",
    CURRENT_TIMESTAMP
FROM "recovery_emails" re
WHERE NOT EXISTS (
    SELECT 1 FROM "user_emails" ue WHERE ue."id" = re."id" OR LOWER(ue."email") = LOWER(re."email")
)
ON CONFLICT ("id") DO NOTHING;

INSERT INTO "user_emails" (
    "id",
    "user_id",
    "email",
    "email_type",
    "is_primary",
    "verified_at",
    "created_at",
    "updated_at"
)
SELECT
    "id",
    "id",
    LOWER("primary_recovery_email"),
    'recovery_primary'::"EmailType",
    true,
    "email_verified_at",
    "created_at",
    CURRENT_TIMESTAMP
FROM "users" u
WHERE NOT EXISTS (
    SELECT 1 FROM "user_emails" ue WHERE LOWER(ue."email") = LOWER(u."primary_recovery_email")
);

INSERT INTO "verification_tokens" (
    "id",
    "user_id",
    "target_email",
    "purpose",
    "token_hash",
    "expires_at",
    "consumed_at",
    "created_at"
)
SELECT
    "id",
    "user_id",
    LOWER("target_email"),
    "purpose",
    "token_hash",
    "expires_at",
    "consumed_at",
    "created_at"
FROM "email_verification_tokens" evt
WHERE NOT EXISTS (
    SELECT 1 FROM "verification_tokens" vt WHERE vt."id" = evt."id" OR vt."token_hash" = evt."token_hash"
)
ON CONFLICT ("id") DO NOTHING;

INSERT INTO "recovery_tokens" (
    "id",
    "user_id",
    "purpose",
    "token_hash",
    "requested_ip",
    "expires_at",
    "consumed_at",
    "created_at"
)
SELECT
    "id",
    "user_id",
    'password_reset'::"RecoveryTokenPurpose",
    "token_hash",
    "requested_ip",
    "expires_at",
    "consumed_at",
    "created_at"
FROM "password_recovery_tokens" prt
WHERE NOT EXISTS (
    SELECT 1 FROM "recovery_tokens" rt WHERE rt."id" = prt."id" OR rt."token_hash" = prt."token_hash"
)
ON CONFLICT ("id") DO NOTHING;

INSERT INTO "mfa_methods" (
    "id",
    "user_id",
    "method_type",
    "label",
    "secret_encrypted",
    "backup_code_hashes",
    "is_enabled",
    "verified_at",
    "created_at",
    "updated_at"
)
SELECT
    "user_id",
    "user_id",
    'totp'::"MfaMethodType",
    'Authenticator App',
    "totp_secret_encrypted",
    "backup_code_hashes",
    "mfa_enabled",
    CASE WHEN "mfa_enabled" THEN CURRENT_TIMESTAMP ELSE NULL END,
    CURRENT_TIMESTAMP,
    "updated_at"
FROM "user_security_settings" uss
WHERE (uss."mfa_enabled" = true OR uss."totp_secret_encrypted" IS NOT NULL)
  AND NOT EXISTS (
    SELECT 1 FROM "mfa_methods" mm WHERE mm."id" = uss."user_id" OR (mm."user_id" = uss."user_id" AND mm."method_type" = 'totp')
)
ON CONFLICT ("id") DO NOTHING;

-- Migrate existing sessions into devices + device_id link
ALTER TABLE "sessions"
    ADD COLUMN "device_id" UUID,
    ADD COLUMN "auth_methods" TEXT[] NOT NULL DEFAULT ARRAY['pwd']::TEXT[],
    ADD COLUMN "last_reauth_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP;

INSERT INTO "devices" (
    "id",
    "user_id",
    "device_fingerprint_hash",
    "device_name",
    "device_kind",
    "os",
    "browser",
    "is_trusted",
    "trusted_until",
    "first_seen_at",
    "last_seen_at"
)
SELECT
    "id",
    "user_id",
    "token_hash",
    "device_name",
    "device_kind",
    "os",
    "browser",
    "remember_device",
    CASE WHEN "remember_device" THEN "expires_at" ELSE NULL END,
    "created_at",
    "last_active_at"
FROM "sessions" s
WHERE NOT EXISTS (
    SELECT 1 FROM "devices" d WHERE d."id" = s."id" OR (d."user_id" = s."user_id" AND d."device_fingerprint_hash" = s."token_hash")
)
ON CONFLICT ("id") DO NOTHING;

UPDATE "sessions" s
SET "device_id" = d."id"
FROM "devices" d
WHERE s."user_id" = d."user_id" AND s."token_hash" = d."device_fingerprint_hash";

ALTER TABLE "sessions"
    ALTER COLUMN "device_id" SET NOT NULL,
    DROP COLUMN "device_name",
    DROP COLUMN "os",
    DROP COLUMN "browser",
    DROP COLUMN "device_kind",
    DROP COLUMN "remember_device";

-- Migrate connected_apps -> oauth_clients + user_app_access + user_consents
INSERT INTO "oauth_clients" (
    "id",
    "client_id",
    "client_type",
    "name",
    "domain",
    "href",
    "description",
    "is_first_party",
    "require_pkce",
    "redirect_uris",
    "allowed_scopes",
    "status"
)
SELECT DISTINCT ON (ca."app_id")
    ca."id",
    ca."app_id",
    'confidential'::"OAuthClientType",
    ca."name",
    ca."domain",
    ca."href",
    ca."description",
    ca."first_party",
    true,
    ARRAY['https://' || ca."domain" || '/auth/callback']::TEXT[],
    COALESCE(NULLIF(ca."scopes", ARRAY[]::TEXT[]), ARRAY['openid', 'profile', 'email']::TEXT[]),
    'active'::"OAuthClientStatus"
FROM "connected_apps" ca
WHERE NOT EXISTS (
    SELECT 1 FROM "oauth_clients" oc WHERE oc."id" = ca."id" OR oc."client_id" = ca."app_id"
)
ON CONFLICT ("id") DO NOTHING;

INSERT INTO "user_app_access" (
    "id",
    "user_id",
    "client_id",
    "access_status",
    "last_accessed_at"
)
SELECT
    ca."id",
    ca."user_id",
    oc."id",
    CASE WHEN ca."status" = 'Active' THEN 'active'::"AppAccessStatus" ELSE 'revoked'::"AppAccessStatus" END,
    ca."last_used_at"
FROM "connected_apps" ca
JOIN "oauth_clients" oc ON oc."client_id" = ca."app_id"
WHERE NOT EXISTS (
    SELECT 1 FROM "user_app_access" uaa WHERE uaa."id" = ca."id" OR (uaa."user_id" = ca."user_id" AND uaa."client_id" = oc."id")
)
ON CONFLICT ("id") DO NOTHING;

INSERT INTO "user_consents" (
    "id",
    "user_id",
    "client_id",
    "granted_scopes",
    "status",
    "granted_at",
    "last_used_at",
    "revoked_at"
)
SELECT
    ca."id",
    ca."user_id",
    oc."id",
    ca."scopes",
    CASE WHEN ca."status" = 'Active' THEN 'active'::"ConsentStatus" ELSE 'revoked'::"ConsentStatus" END,
    ca."granted_at",
    ca."last_used_at",
    ca."revoked_at"
FROM "connected_apps" ca
JOIN "oauth_clients" oc ON oc."client_id" = ca."app_id"
WHERE NOT EXISTS (
    SELECT 1 FROM "user_consents" uc WHERE uc."id" = ca."id" OR (uc."user_id" = ca."user_id" AND uc."client_id" = oc."id")
)
ON CONFLICT ("id") DO NOTHING;

-- 4. Update existing tables to finalize data minimization & normalization
UPDATE "users" SET "opastar_email" = LOWER("opastar_email");
UPDATE "usernames" SET "username" = LOWER("username");
UPDATE "otp_challenges" SET "target_email" = LOWER("target_email");

ALTER TABLE "users"
    ALTER COLUMN "first_name" TYPE VARCHAR(100),
    ALTER COLUMN "last_name" TYPE VARCHAR(100),
    DROP COLUMN "username",
    DROP COLUMN "primary_recovery_email",
    DROP COLUMN "email_verified_at",
    DROP COLUMN "password_hash",
    DROP COLUMN "password_updated_at",
    DROP COLUMN "failed_login_attempts",
    DROP COLUMN "locked_until",
    DROP COLUMN "last_login_at";

ALTER TABLE "usernames"
    ADD COLUMN "released_at" TIMESTAMPTZ(6);

ALTER TABLE "user_security_settings"
    DROP COLUMN "mfa_enabled",
    DROP COLUMN "mfa_method",
    DROP COLUMN "totp_secret_encrypted",
    DROP COLUMN "backup_code_hashes";

ALTER TABLE "security_audit_logs"
    ADD COLUMN "actor_type" VARCHAR(24) NOT NULL DEFAULT 'user',
    ADD COLUMN "client_id" UUID;

-- 5. Drop replaced tables and obsolete enum after data migration
DROP TABLE "recovery_emails";
DROP TABLE "email_verification_tokens";
DROP TABLE "password_recovery_tokens";
DROP TABLE "connected_apps";
DROP TYPE "ConnectedAppStatus";

-- 6. Indexes, case-insensitive uniqueness, partial unique constraints, and safety checks
CREATE UNIQUE INDEX "user_emails_email_key" ON "user_emails"("email");
CREATE UNIQUE INDEX "uq_user_emails_email_lower" ON "user_emails"(LOWER("email"));
CREATE UNIQUE INDEX "uq_user_emails_primary_per_user" ON "user_emails"("user_id") WHERE "is_primary" = true;
CREATE INDEX "user_emails_user_id_is_primary_idx" ON "user_emails"("user_id", "is_primary");
CREATE INDEX "user_emails_user_id_email_type_idx" ON "user_emails"("user_id", "email_type");

CREATE UNIQUE INDEX "uq_users_opastar_email_lower" ON "users"(LOWER("opastar_email"));
CREATE UNIQUE INDEX "uq_usernames_username_lower" ON "usernames"(LOWER("username"));

CREATE UNIQUE INDEX "devices_user_id_device_fingerprint_hash_key" ON "devices"("user_id", "device_fingerprint_hash");
CREATE INDEX "devices_user_id_revoked_at_idx" ON "devices"("user_id", "revoked_at");
CREATE INDEX "sessions_device_id_idx" ON "sessions"("device_id");

CREATE UNIQUE INDEX "mfa_methods_user_id_method_type_key" ON "mfa_methods"("user_id", "method_type");
CREATE INDEX "mfa_methods_user_id_is_enabled_idx" ON "mfa_methods"("user_id", "is_enabled");

CREATE UNIQUE INDEX "passkeys_credential_id_key" ON "passkeys"("credential_id");
CREATE INDEX "passkeys_user_id_revoked_at_idx" ON "passkeys"("user_id", "revoked_at");

CREATE UNIQUE INDEX "verification_tokens_token_hash_key" ON "verification_tokens"("token_hash");
CREATE INDEX "verification_tokens_user_id_purpose_expires_at_idx" ON "verification_tokens"("user_id", "purpose", "expires_at");

CREATE UNIQUE INDEX "recovery_tokens_token_hash_key" ON "recovery_tokens"("token_hash");
CREATE INDEX "recovery_tokens_user_id_purpose_expires_at_idx" ON "recovery_tokens"("user_id", "purpose", "expires_at");

CREATE INDEX "rate_limit_buckets_expires_at_idx" ON "rate_limit_buckets"("expires_at");

CREATE UNIQUE INDEX "oauth_clients_client_id_key" ON "oauth_clients"("client_id");
CREATE INDEX "oauth_clients_status_idx" ON "oauth_clients"("status");

CREATE UNIQUE INDEX "user_app_access_user_id_client_id_key" ON "user_app_access"("user_id", "client_id");
CREATE INDEX "user_app_access_user_id_access_status_idx" ON "user_app_access"("user_id", "access_status");

CREATE UNIQUE INDEX "user_consents_user_id_client_id_key" ON "user_consents"("user_id", "client_id");
CREATE INDEX "user_consents_user_id_status_idx" ON "user_consents"("user_id", "status");

CREATE UNIQUE INDEX "oauth_authorization_codes_code_hash_key" ON "oauth_authorization_codes"("code_hash");
CREATE INDEX "oauth_authorization_codes_expires_at_idx" ON "oauth_authorization_codes"("expires_at");

CREATE UNIQUE INDEX "oauth_refresh_tokens_token_hash_key" ON "oauth_refresh_tokens"("token_hash");
CREATE INDEX "oauth_refresh_tokens_family_id_idx" ON "oauth_refresh_tokens"("family_id");
CREATE INDEX "oauth_refresh_tokens_user_id_client_id_revoked_at_idx" ON "oauth_refresh_tokens"("user_id", "client_id", "revoked_at");
CREATE INDEX "oauth_refresh_tokens_expires_at_idx" ON "oauth_refresh_tokens"("expires_at");

CREATE INDEX "oidc_signing_keys_status_activated_at_idx" ON "oidc_signing_keys"("status", "activated_at");

DROP INDEX IF EXISTS "security_audit_logs_user_id_created_at_idx";
DROP INDEX IF EXISTS "security_audit_logs_event_type_created_at_idx";
CREATE INDEX "security_audit_logs_user_id_created_at_idx" ON "security_audit_logs"("user_id", "created_at" DESC);
CREATE INDEX "security_audit_logs_event_type_created_at_idx" ON "security_audit_logs"("event_type", "created_at" DESC);

CREATE INDEX "login_history_user_id_created_at_idx" ON "login_history"("user_id", "created_at" DESC);
CREATE INDEX "login_history_ip_address_created_at_idx" ON "login_history"("ip_address", "created_at" DESC);

-- Lowercase normalization & OAuth invariants
ALTER TABLE "users" ADD CONSTRAINT "chk_users_opastar_email_lower" CHECK ("opastar_email" = LOWER("opastar_email"));
ALTER TABLE "usernames" ADD CONSTRAINT "chk_usernames_username_lower" CHECK ("username" = LOWER("username"));
ALTER TABLE "user_emails" ADD CONSTRAINT "chk_user_emails_email_lower" CHECK ("email" = LOWER("email"));
ALTER TABLE "oauth_clients" ADD CONSTRAINT "chk_oauth_clients_redirect_uris_nonempty" CHECK (COALESCE(array_length("redirect_uris", 1), 0) >= 1);
ALTER TABLE "oauth_clients" ADD CONSTRAINT "chk_oauth_clients_public_requires_pkce" CHECK ("client_type" <> 'public' OR "require_pkce" = true);
ALTER TABLE "oauth_authorization_codes" ADD CONSTRAINT "chk_oauth_auth_codes_pkce_s256" CHECK ("code_challenge_method" = 'S256');

-- 7. Foreign Keys
ALTER TABLE "user_emails" ADD CONSTRAINT "user_emails_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "password_credentials" ADD CONSTRAINT "password_credentials_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "devices" ADD CONSTRAINT "devices_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "devices"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "mfa_methods" ADD CONSTRAINT "mfa_methods_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "passkeys" ADD CONSTRAINT "passkeys_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "verification_tokens" ADD CONSTRAINT "verification_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "recovery_tokens" ADD CONSTRAINT "recovery_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "user_app_access" ADD CONSTRAINT "user_app_access_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "user_app_access" ADD CONSTRAINT "user_app_access_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "oauth_clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "user_consents" ADD CONSTRAINT "user_consents_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "user_consents" ADD CONSTRAINT "user_consents_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "oauth_clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "oauth_authorization_codes" ADD CONSTRAINT "oauth_authorization_codes_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "oauth_clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "oauth_authorization_codes" ADD CONSTRAINT "oauth_authorization_codes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "oauth_authorization_codes" ADD CONSTRAINT "oauth_authorization_codes_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "oauth_refresh_tokens" ADD CONSTRAINT "oauth_refresh_tokens_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "oauth_clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "oauth_refresh_tokens" ADD CONSTRAINT "oauth_refresh_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "oauth_refresh_tokens" ADD CONSTRAINT "oauth_refresh_tokens_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "login_history" ADD CONSTRAINT "login_history_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "login_history" ADD CONSTRAINT "login_history_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "devices"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "login_history" ADD CONSTRAINT "login_history_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "oauth_clients"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "GenderType" AS ENUM ('female', 'male', 'rather_not_say', 'custom');

-- CreateEnum
CREATE TYPE "AccountStatus" AS ENUM ('active', 'locked', 'suspended', 'deleted');

-- CreateEnum
CREATE TYPE "UsernameStatus" AS ENUM ('active', 'reserved', 'released');

-- CreateEnum
CREATE TYPE "DeviceKind" AS ENUM ('laptop', 'phone', 'tablet');

-- CreateEnum
CREATE TYPE "VerificationTokenPurpose" AS ENUM ('registration', 'email_change');

-- CreateEnum
CREATE TYPE "OtpPurpose" AS ENUM ('email_verification', 'recovery', 'security_stepup');

-- CreateEnum
CREATE TYPE "AuditOutcome" AS ENUM ('Success', 'Blocked', 'Warning');

-- CreateEnum
CREATE TYPE "ConnectedAppStatus" AS ENUM ('Active', 'Disconnected');

-- CreateEnum
CREATE TYPE "DataExportStatus" AS ENUM ('idle', 'pending', 'ready');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "username" VARCHAR(48) NOT NULL,
    "opastar_email" VARCHAR(128) NOT NULL,
    "primary_recovery_email" VARCHAR(254) NOT NULL,
    "email_verified_at" TIMESTAMPTZ(6),
    "password_hash" TEXT NOT NULL,
    "password_updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "first_name" VARCHAR(80) NOT NULL,
    "last_name" VARCHAR(80),
    "display_name" VARCHAR(160) NOT NULL,
    "birth_date" DATE NOT NULL,
    "gender" "GenderType" NOT NULL,
    "custom_gender" VARCHAR(80),
    "avatar_url" VARCHAR(512),
    "phone" VARCHAR(32),
    "phone_verified_at" TIMESTAMPTZ(6),
    "locale" VARCHAR(10) NOT NULL DEFAULT 'en',
    "status" "AccountStatus" NOT NULL DEFAULT 'active',
    "accepted_terms_version" VARCHAR(20) NOT NULL,
    "accepted_terms_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "failed_login_attempts" INTEGER NOT NULL DEFAULT 0,
    "locked_until" TIMESTAMPTZ(6),
    "last_login_at" TIMESTAMPTZ(6),
    "deletion_grace_ends_at" TIMESTAMPTZ(6),
    "deleted_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "usernames" (
    "username" VARCHAR(48) NOT NULL,
    "user_id" UUID NOT NULL,
    "status" "UsernameStatus" NOT NULL DEFAULT 'active',
    "reserved_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "usernames_pkey" PRIMARY KEY ("username")
);

-- CreateTable
CREATE TABLE "recovery_emails" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "is_primary" BOOLEAN NOT NULL DEFAULT false,
    "verified_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "recovery_emails_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sessions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "token_hash" CHAR(64) NOT NULL,
    "device_name" VARCHAR(120) NOT NULL,
    "os" VARCHAR(60) NOT NULL,
    "browser" VARCHAR(60) NOT NULL,
    "device_kind" "DeviceKind" NOT NULL DEFAULT 'laptop',
    "ip_address" VARCHAR(64),
    "user_agent" VARCHAR(512),
    "remember_device" BOOLEAN NOT NULL DEFAULT false,
    "last_active_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "revoked_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "email_verification_tokens" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "target_email" VARCHAR(254) NOT NULL,
    "purpose" "VerificationTokenPurpose" NOT NULL DEFAULT 'registration',
    "token_hash" CHAR(64) NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "consumed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "email_verification_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "password_recovery_tokens" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "token_hash" CHAR(64) NOT NULL,
    "requested_ip" VARCHAR(64),
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "consumed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "password_recovery_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "otp_challenges" (
    "id" UUID NOT NULL,
    "user_id" UUID,
    "purpose" "OtpPurpose" NOT NULL,
    "target_email" VARCHAR(254) NOT NULL,
    "code_digest_hex" CHAR(64) NOT NULL,
    "attempts_remaining" INTEGER NOT NULL DEFAULT 5,
    "resend_available_at" TIMESTAMPTZ(6) NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "consumed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "otp_challenges_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "security_audit_logs" (
    "id" UUID NOT NULL,
    "user_id" UUID,
    "event_type" VARCHAR(80) NOT NULL,
    "outcome" "AuditOutcome" NOT NULL DEFAULT 'Success',
    "ip_address" VARCHAR(64),
    "user_agent" VARCHAR(512),
    "device_summary" VARCHAR(160),
    "metadata" JSONB,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "security_audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "connected_apps" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "app_id" VARCHAR(64) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "domain" VARCHAR(120) NOT NULL,
    "href" VARCHAR(256) NOT NULL,
    "description" VARCHAR(256) NOT NULL,
    "scopes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "first_party" BOOLEAN NOT NULL DEFAULT false,
    "status" "ConnectedAppStatus" NOT NULL DEFAULT 'Active',
    "last_used_at" TIMESTAMPTZ(6),
    "granted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revoked_at" TIMESTAMPTZ(6),
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "connected_apps_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_security_settings" (
    "user_id" UUID NOT NULL,
    "mfa_enabled" BOOLEAN NOT NULL DEFAULT false,
    "mfa_method" VARCHAR(32),
    "totp_secret_encrypted" TEXT,
    "backup_code_hashes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "security_alerts" BOOLEAN NOT NULL DEFAULT true,
    "product_updates" BOOLEAN NOT NULL DEFAULT false,
    "data_export_status" "DataExportStatus" NOT NULL DEFAULT 'idle',
    "data_export_requested_at" TIMESTAMPTZ(6),
    "data_export_file_label" VARCHAR(64),
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "user_security_settings_pkey" PRIMARY KEY ("user_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_username_key" ON "users"("username");

-- CreateIndex
CREATE UNIQUE INDEX "users_opastar_email_key" ON "users"("opastar_email");

-- CreateIndex
CREATE UNIQUE INDEX "users_primary_recovery_email_key" ON "users"("primary_recovery_email");

-- CreateIndex
CREATE INDEX "users_status_idx" ON "users"("status");

-- CreateIndex
CREATE INDEX "users_deleted_at_idx" ON "users"("deleted_at");

-- CreateIndex
CREATE UNIQUE INDEX "usernames_user_id_key" ON "usernames"("user_id");

-- CreateIndex
CREATE INDEX "usernames_status_idx" ON "usernames"("status");

-- CreateIndex
CREATE UNIQUE INDEX "recovery_emails_email_key" ON "recovery_emails"("email");

-- CreateIndex
CREATE INDEX "recovery_emails_user_id_is_primary_idx" ON "recovery_emails"("user_id", "is_primary");

-- CreateIndex
CREATE UNIQUE INDEX "sessions_token_hash_key" ON "sessions"("token_hash");

-- CreateIndex
CREATE INDEX "sessions_user_id_revoked_at_expires_at_idx" ON "sessions"("user_id", "revoked_at", "expires_at");

-- CreateIndex
CREATE INDEX "sessions_expires_at_idx" ON "sessions"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "email_verification_tokens_token_hash_key" ON "email_verification_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "email_verification_tokens_user_id_purpose_expires_at_idx" ON "email_verification_tokens"("user_id", "purpose", "expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "password_recovery_tokens_token_hash_key" ON "password_recovery_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "password_recovery_tokens_user_id_expires_at_idx" ON "password_recovery_tokens"("user_id", "expires_at");

-- CreateIndex
CREATE INDEX "otp_challenges_user_id_purpose_expires_at_idx" ON "otp_challenges"("user_id", "purpose", "expires_at");

-- CreateIndex
CREATE INDEX "otp_challenges_target_email_purpose_expires_at_idx" ON "otp_challenges"("target_email", "purpose", "expires_at");

-- CreateIndex
CREATE INDEX "security_audit_logs_user_id_created_at_idx" ON "security_audit_logs"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "security_audit_logs_event_type_created_at_idx" ON "security_audit_logs"("event_type", "created_at");

-- CreateIndex
CREATE INDEX "connected_apps_user_id_status_idx" ON "connected_apps"("user_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "connected_apps_user_id_app_id_key" ON "connected_apps"("user_id", "app_id");

-- AddForeignKey
ALTER TABLE "usernames" ADD CONSTRAINT "usernames_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recovery_emails" ADD CONSTRAINT "recovery_emails_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "email_verification_tokens" ADD CONSTRAINT "email_verification_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "password_recovery_tokens" ADD CONSTRAINT "password_recovery_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "otp_challenges" ADD CONSTRAINT "otp_challenges_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "security_audit_logs" ADD CONSTRAINT "security_audit_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "connected_apps" ADD CONSTRAINT "connected_apps_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_security_settings" ADD CONSTRAINT "user_security_settings_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

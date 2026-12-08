-- Add domain verification tracking columns for .well-known verification
ALTER TABLE "public"."oauth_clients"
  ADD COLUMN IF NOT EXISTS "domain_verification_token" VARCHAR(128),
  ADD COLUMN IF NOT EXISTS "domain_verified_at" TIMESTAMPTZ(6),
  ADD COLUMN IF NOT EXISTS "domain_verification_checked_at" TIMESTAMPTZ(6);

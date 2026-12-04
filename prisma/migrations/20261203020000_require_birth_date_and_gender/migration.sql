-- Opastar Central Identity — Consistent Nullability & Safe Registration Trigger Strategy
-- 1. Keeps users.birth_date and users.gender nullable across all database environments (clean or legacy).
-- 2. Eliminates conditional NOT NULL schema drift.
-- 3. Enforces mandatory demographics on all NEW inserts via a safe BEFORE INSERT trigger.
-- 4. Allows legacy NULL updates, profile completion, and prevents clearing non-NULL demographic values on UPDATE.

-- Remove any legacy-blocking CHECK constraint if present from earlier iterations
ALTER TABLE "users"
  DROP CONSTRAINT IF EXISTS "chk_users_required_registration_demographics";

-- Ensure columns remain nullable in PostgreSQL for consistent schema comparison and legacy safety
ALTER TABLE "users"
  ALTER COLUMN "birth_date" DROP NOT NULL,
  ALTER COLUMN "gender" DROP NOT NULL;

-- Create robust trigger function for new inserts and safe legacy updates
CREATE OR REPLACE FUNCTION "opastar_enforce_new_user_demographics"()
RETURNS TRIGGER AS $fn$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW."birth_date" IS NULL THEN
      RAISE EXCEPTION 'birth_date is required for newly registered accounts';
    END IF;
    IF NEW."gender" IS NULL THEN
      RAISE EXCEPTION 'gender is required for newly registered accounts';
    END IF;
    IF NEW."gender" = 'custom' AND (NEW."custom_gender" IS NULL OR btrim(NEW."custom_gender") = '') THEN
      RAISE EXCEPTION 'custom_gender is required when gender is custom';
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    -- Prevent clearing previously populated demographic values
    IF OLD."birth_date" IS NOT NULL AND NEW."birth_date" IS NULL THEN
      RAISE EXCEPTION 'birth_date cannot be cleared once set';
    END IF;
    IF OLD."gender" IS NOT NULL AND NEW."gender" IS NULL THEN
      RAISE EXCEPTION 'gender cannot be cleared once set';
    END IF;
    -- If updating custom gender, validate non-empty text
    IF NEW."gender" = 'custom'
      AND (NEW."gender" IS DISTINCT FROM OLD."gender" OR NEW."custom_gender" IS DISTINCT FROM OLD."custom_gender")
      AND (NEW."custom_gender" IS NULL OR btrim(NEW."custom_gender") = '') THEN
      RAISE EXCEPTION 'custom_gender is required when setting gender to custom';
    END IF;
  END IF;

  RETURN NEW;
END;
$fn$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS "trg_users_require_demographics_on_new_rows" ON "users";
CREATE TRIGGER "trg_users_require_demographics_on_new_rows"
  BEFORE INSERT OR UPDATE ON "users"
  FOR EACH ROW
  EXECUTE FUNCTION "opastar_enforce_new_user_demographics"();

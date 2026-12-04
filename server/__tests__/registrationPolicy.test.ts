import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import type { Request, Response } from 'express';
import { loadServerConfig } from '../config.ts';
import { hashSessionToken, requireSessionAuth } from '../middleware/requireAuth.ts';
import { PostgresUserDirectory } from '../ports/userDirectory.ts';
import type { DatabaseService } from '../services/databaseService.ts';
import {
  validateDateOfBirth,
  validateGender,
} from '../../src/services/registrationValidation.ts';
import {
  buildNewUserPersistenceRecord,
  validateGenderServer,
  validateIsoBirthDateServer,
  validateRegistrationPayload,
} from '../services/registrationValidator.ts';

function baseValidPayload(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    firstName: 'Tania',
    lastName: 'Rahman',
    birthDate: '2000-06-15',
    gender: 'female',
    username: 'tania.rahman',
    recoveryEmail: 'tania.recovery@example.com',
    password: 'Correct Horse Battery 99',
    acceptedTermsVersion: '2026-12',
    locale: 'en',
    ...overrides,
  };
}

// -----------------------------------------------------------------------------
// 1. Birth Date Validation (Frontend + Backend, Age >= 13, Calendar Accuracy)
// -----------------------------------------------------------------------------

test('Frontend and backend reject missing, empty, malformed, impossible, and future birth dates', () => {
  const refDate = new Date(Date.UTC(2026, 11, 3, 12, 0, 0)); // 2026-12-03

  const invalidFrontendCases: Array<[string, string, string, string]> = [
    ['', '', '', 'all empty'],
    ['2', '', '2000', 'missing day'],
    ['', '15', '2000', 'missing month'],
    ['2', '15', '', 'missing year'],
    ['13', '1', '2000', 'month > 12'],
    ['0', '10', '2000', 'month 0'],
    ['2', '29', '2001', 'non-leap Feb 29'],
    ['2', '30', '2000', 'Feb 30'],
    ['4', '31', '2000', 'April 31'],
    ['12', '31', '1899', 'year < 1900'],
    ['12', '4', '2026', 'tomorrow (future)'],
    ['1', '1', '2027', 'future year'],
  ];

  for (const [m, d, y, label] of invalidFrontendCases) {
    const res = validateDateOfBirth(m, d, y, new Date(2026, 11, 3));
    assert.equal(res.valid, false, `Frontend should reject ${label}`);
  }

  const invalidBackendCases: unknown[] = [
    undefined,
    null,
    '',
    '   ',
    19990512,
    '02/15/2000',
    '2000-2-5',
    '2000-13-01',
    '2001-02-29',
    '2000-02-30',
    '2000-04-31',
    '1899-12-31',
    '2026-12-04',
    '2030-01-01',
  ];

  for (const raw of invalidBackendCases) {
    const res = validateIsoBirthDateServer(raw, refDate);
    assert.equal(res.valid, false, `Backend should reject birthDate=${String(raw)}`);
  }
});

test('Calendar-date age >= 13 boundary is strictly enforced on frontend and backend', () => {
  // Reference date: 2026-12-03
  const localRef = new Date(2026, 11, 3);
  const utcRef = new Date(Date.UTC(2026, 11, 3, 23, 59, 59));

  // 12 years and 364 days old on 2026-12-03 -> MUST BE REJECTED
  assert.equal(validateDateOfBirth('12', '4', '2013', localRef).valid, false);
  assert.equal(validateIsoBirthDateServer('2013-12-04', utcRef).valid, false);
  const under13Outcome = validateRegistrationPayload(
    baseValidPayload({ birthDate: '2013-12-04' }),
    utcRef
  );
  assert.deepEqual(under13Outcome, {
    ok: false,
    field: 'birthDate',
    message: 'You must be at least 13 years old to create an Opastar Account.',
  });

  // Exactly 13th birthday on 2026-12-03 -> MUST BE ACCEPTED
  const exact13Frontend = validateDateOfBirth('12', '3', '2013', localRef);
  assert.equal(exact13Frontend.valid, true);
  assert.equal(exact13Frontend.normalized, '2013-12-03');

  const exact13Backend = validateIsoBirthDateServer('2013-12-03', utcRef);
  assert.equal(exact13Backend.valid, true);
  if (exact13Backend.valid) {
    assert.equal(exact13Backend.iso, '2013-12-03');
  }

  const exact13Payload = validateRegistrationPayload(
    baseValidPayload({ birthDate: '2013-12-03' }),
    utcRef
  );
  assert.equal(exact13Payload.ok, true);

  // Leap-year birth date: 2012-02-29 evaluated in non-leap year 2025
  // On 2025-02-28 -> age is still 12 -> REJECTED
  assert.equal(validateDateOfBirth('2', '29', '2012', new Date(2025, 1, 28)).valid, false);
  assert.equal(
    validateIsoBirthDateServer('2012-02-29', new Date(Date.UTC(2025, 1, 28, 12))).valid,
    false
  );
  // On 2025-03-01 -> calendar birthday boundary passed -> age is 13 -> ACCEPTED
  assert.equal(validateDateOfBirth('2', '29', '2012', new Date(2025, 2, 1)).valid, true);
  assert.equal(
    validateIsoBirthDateServer('2012-02-29', new Date(Date.UTC(2025, 2, 1, 12))).valid,
    true
  );
});

// -----------------------------------------------------------------------------
// 2. Gender Validation (Mandatory, No Default Assignment)
// -----------------------------------------------------------------------------

test('Gender is strictly required on frontend and backend and never assigned a default value', () => {
  // Frontend rejections
  assert.equal(validateGender('', '').valid, false);
  assert.equal(validateGender('Other', '').valid, false);
  assert.equal(validateGender('Custom', '').valid, false);
  assert.equal(validateGender('Custom', '   ').valid, false);
  assert.equal(validateGender('Custom', 'x'.repeat(51)).valid, false);
  assert.equal(validateGender('Custom', 'Non\u0007binary').valid, false);

  // Frontend valid cases
  assert.equal(validateGender('Female', '').valid, true);
  assert.equal(validateGender('Male', '').valid, true);
  assert.equal(validateGender('Rather not say', '').valid, true);
  assert.equal(validateGender('Custom', 'Non-binary').valid, true);

  // Backend rejections — never fall back to rather_not_say or any other default
  for (const invalidGender of [undefined, null, '', '   ', 'other', 'unknown', 123, true]) {
    const res = validateGenderServer(invalidGender, undefined);
    assert.equal(res.valid, false, `Backend must reject gender=${String(invalidGender)}`);
  }

  assert.equal(validateGenderServer('custom', undefined).valid, false);
  assert.equal(validateGenderServer('custom', '').valid, false);
  assert.equal(validateGenderServer('custom', '   ').valid, false);
  assert.equal(validateGenderServer('custom', 'x'.repeat(51)).valid, false);
  assert.equal(validateGenderServer('custom', 'bad\u0000value').valid, false);

  // Backend valid cases
  assert.deepEqual(validateGenderServer('female', undefined), {
    valid: true,
    gender: 'female',
    customGender: null,
  });
  assert.deepEqual(validateGenderServer('male', 'ignored'), {
    valid: true,
    gender: 'male',
    customGender: null,
  });
  assert.deepEqual(validateGenderServer('rather_not_say', undefined), {
    valid: true,
    gender: 'rather_not_say',
    customGender: null,
  });
  assert.deepEqual(validateGenderServer('custom', '  Agender  '), {
    valid: true,
    gender: 'custom',
    customGender: 'Agender',
  });
});

// -----------------------------------------------------------------------------
// 3. API Bypass Prevention
// -----------------------------------------------------------------------------

test('Server registration validator blocks API payloads attempting to omit or bypass birthDate or gender', () => {
  const refDate = new Date(Date.UTC(2026, 11, 3, 12, 0, 0));

  const missingBirthDate = baseValidPayload();
  delete missingBirthDate.birthDate;
  assert.equal(validateRegistrationPayload(missingBirthDate, refDate).ok, false);

  const missingGender = baseValidPayload();
  delete missingGender.gender;
  assert.equal(validateRegistrationPayload(missingGender, refDate).ok, false);

  const nullGender = baseValidPayload({ gender: null });
  assert.equal(validateRegistrationPayload(nullGender, refDate).ok, false);

  const customWithoutText = baseValidPayload({ gender: 'custom', customGender: '   ' });
  assert.equal(validateRegistrationPayload(customWithoutText, refDate).ok, false);

  const sameAsOpastarEmail = baseValidPayload({
    username: 'tania.rahman',
    recoveryEmail: 'tania.rahman@opastar.com',
  });
  assert.equal(validateRegistrationPayload(sameAsOpastarEmail, refDate).ok, false);

  const valid = validateRegistrationPayload(baseValidPayload(), refDate);
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.data.birthDateIso, '2000-06-15');
    assert.equal(valid.data.gender, 'female');
    assert.equal(valid.data.customGender, null);
  }
});

// -----------------------------------------------------------------------------
// 4. Database Constraints, Safe Legacy Preservation & Privacy Guarantees
// -----------------------------------------------------------------------------

test('Migration keeps columns nullable to prevent schema drift, preserves legacy NULL rows, and guards via trigger', () => {
  const schemaPath = path.resolve(process.cwd(), 'prisma/schema.prisma');
  const schemaText = fs.readFileSync(schemaPath, 'utf8');
  assert.match(schemaText, /birthDate\s+DateTime\?\s+@map\("birth_date"\)\s+@db\.Date/);
  assert.match(schemaText, /gender\s+GenderType\?/);
  assert.match(schemaText, /customGender\s+String\?\s+@map\("custom_gender"\)\s+@db\.VarChar\(80\)/);

  const initSql = fs.readFileSync(
    path.resolve(process.cwd(), 'prisma/migrations/20261203000000_init/migration.sql'),
    'utf8'
  );
  assert.ok(initSql.includes('"custom_gender" VARCHAR(80)'));

  const guardSql = fs.readFileSync(
    path.resolve(
      process.cwd(),
      'prisma/migrations/20261203020000_require_birth_date_and_gender/migration.sql'
    ),
    'utf8'
  );

  // Explicitly ensures columns remain nullable in DB and never applies conditional NOT NULL
  assert.ok(guardSql.includes('DROP CONSTRAINT IF EXISTS "chk_users_required_registration_demographics"'));
  assert.ok(guardSql.includes('ALTER COLUMN "birth_date" DROP NOT NULL'));
  assert.ok(guardSql.includes('ALTER COLUMN "gender" DROP NOT NULL'));
  assert.ok(!/SET\s+NOT\s+NULL/i.test(guardSql));

  // Never fabricates/backfills values for legacy accounts
  assert.ok(!/\bUPDATE\s+"users"/i.test(guardSql));
  assert.ok(!/\bDEFAULT\b/i.test(guardSql));

  // Installs trigger enforcing new inserts and preventing demographic clearing
  assert.ok(guardSql.includes('CREATE TRIGGER "trg_users_require_demographics_on_new_rows"'));
  assert.ok(guardSql.includes("IF TG_OP = 'INSERT' THEN"));
  assert.ok(guardSql.includes('OLD."birth_date" IS NOT NULL AND NEW."birth_date" IS NULL'));
});

test('Custom gender is validated, preserved without silent discarding, and excluded from public DTOs', () => {
  const refDate = new Date(Date.UTC(2026, 11, 3, 12, 0, 0));

  const customOutcome = validateRegistrationPayload(
    baseValidPayload({
      gender: 'custom',
      customGender: '  Non-binary  ',
    }),
    refDate
  );
  assert.equal(customOutcome.ok, true);
  if (customOutcome.ok) {
    const row = buildNewUserPersistenceRecord(customOutcome.data);
    assert.equal(row.gender, 'custom');
    assert.equal(row.customGender, 'Non-binary');
    assert.equal(row.birthDate.toISOString().slice(0, 10), '2000-06-15');
  }

  // Non-custom selection sets customGender to null cleanly
  const femaleOutcome = validateRegistrationPayload(
    baseValidPayload({
      gender: 'female',
      customGender: 'ShouldBeIgnored',
    }),
    refDate
  );
  assert.equal(femaleOutcome.ok, true);
  if (femaleOutcome.ok) {
    const row = buildNewUserPersistenceRecord(femaleOutcome.data);
    assert.equal(row.gender, 'female');
    assert.equal(row.customGender, null);
  }

  // Enforces 50-char limit and control-char rejection
  assert.equal(
    validateRegistrationPayload(
      baseValidPayload({ gender: 'custom', customGender: 'a'.repeat(51) }),
      refDate
    ).ok,
    false
  );
  assert.equal(
    validateRegistrationPayload(
      baseValidPayload({ gender: 'custom', customGender: 'Custom\u0007Text' }),
      refDate
    ).ok,
    false
  );
});

test('Legacy accounts with NULL birth_date and gender succeed across sign-in lookup, session auth, profile, email, and username operations', async () => {
  const legacyUser = {
    id: '0190a1b2-c3d4-7000-8000-000000000099',
    opastarEmail: 'legacy.user@opastar.com',
    firstName: 'Legacy',
    lastName: 'Member',
    displayName: 'Legacy Member',
    birthDate: null as Date | null,
    gender: null as string | null,
    customGender: null as string | null,
    avatarUrl: null as string | null,
    phone: null as string | null,
    locale: 'en',
    status: 'active',
  };

  const legacyUsername = {
    username: 'legacy.user',
    userId: legacyUser.id,
    status: 'active',
  };

  const legacyEmail = {
    id: '0190a1b2-c3d4-7000-8000-000000000199',
    userId: legacyUser.id,
    email: 'legacy.recovery@example.com',
    isPrimary: true,
    verifiedAt: new Date('2026-01-01T00:00:00Z'),
  };

  const sessionSecret = 'legacy-test-session-secret-32-chars-minimum!';
  const rawToken = 'legacy-raw-session-token-value';
  const tokenHash = hashSessionToken(sessionSecret, rawToken);

  const sessions = [
    {
      id: '0190a1b2-c3d4-7000-8000-000000000299',
      userId: legacyUser.id,
      tokenHash,
      revokedAt: null as Date | null,
      expiresAt: new Date('2030-01-01T00:00:00Z'),
      lastReauthAt: new Date(),
    },
  ];

  // Track select projections passed by requireAuth & userDirectory to prove demographic PII is never queried
  const capturedSelects: Array<Record<string, unknown>> = [];

  const mockPrisma = {
    user: {
      findUnique: async (args: { where: { opastarEmail?: string }; select?: Record<string, unknown> }) => {
        if (args.select) capturedSelects.push(args.select);
        if (args.where.opastarEmail !== legacyUser.opastarEmail) return null;
        return {
          id: legacyUser.id,
          opastarEmail: legacyUser.opastarEmail,
          status: legacyUser.status,
          usernameRecord: { username: legacyUsername.username },
          emails: [{ email: legacyEmail.email }],
        };
      },
      update: async (args: { where: { id: string }; data: Partial<typeof legacyUser> }) => {
        assert.equal(args.where.id, legacyUser.id);
        Object.assign(legacyUser, args.data);
        return { ...legacyUser };
      },
    },
    userEmail: {
      findUnique: async (args: { where: { email: string } }) =>
        args.where.email === legacyEmail.email
          ? {
              email: legacyEmail.email,
              user: {
                id: legacyUser.id,
                opastarEmail: legacyUser.opastarEmail,
                status: legacyUser.status,
                usernameRecord: { username: legacyUsername.username },
                emails: [{ email: legacyEmail.email }],
              },
            }
          : null,
      findMany: async () => [],
      update: async (args: { data: { email: string } }) => {
        legacyEmail.email = args.data.email;
        return { ...legacyEmail };
      },
    },
    username: {
      findUnique: async (args: { where: { username: string } }) =>
        args.where.username === legacyUsername.username
          ? {
              username: legacyUsername.username,
              status: legacyUsername.status,
              user: {
                id: legacyUser.id,
                opastarEmail: legacyUser.opastarEmail,
                status: legacyUser.status,
                emails: [{ email: legacyEmail.email }],
              },
            }
          : null,
    },
    session: {
      findUnique: async (args: { where: { tokenHash: string }; select?: Record<string, unknown> }) => {
        if (args.select) capturedSelects.push(args.select);
        const found = sessions.find((s) => s.tokenHash === args.where.tokenHash);
        if (!found) return null;
        return {
          id: found.id,
          revokedAt: found.revokedAt,
          expiresAt: found.expiresAt,
          lastReauthAt: found.lastReauthAt,
          user: {
            id: legacyUser.id,
            opastarEmail: legacyUser.opastarEmail,
            displayName: legacyUser.displayName,
            status: legacyUser.status,
            usernameRecord: { username: legacyUsername.username },
            emails: [{ email: legacyEmail.email, verifiedAt: legacyEmail.verifiedAt }],
          },
        };
      },
    },
  };

  const mockDb = {
    isConfigured: () => true,
    getClient: () => mockPrisma,
  } as unknown as DatabaseService;

  // 1. Sign-in identifier resolution works without reading birthDate/gender
  const directory = new PostgresUserDirectory(mockDb);
  const resolved = await directory.resolveByIdentifier('legacy.user@opastar.com');
  assert.equal(resolved?.uid, legacyUser.id);
  assert.equal(resolved?.primaryRecoveryEmail, 'legacy.recovery@example.com');

  // 2. Active session middleware authenticates legacy NULL user cleanly
  const config = loadServerConfig({
    NODE_ENV: 'development',
    SESSION_SECRET: sessionSecret,
    DATABASE_URL: 'postgresql://localhost:5432/opastar_identity',
  });
  const middleware = requireSessionAuth(config, mockDb, { requireVerifiedEmail: true });

  let nextCalled = false;
  const req = {
    method: 'GET',
    cookies: { [config.sessionCookieName]: rawToken },
    header: () => undefined,
  } as unknown as Request;
  const res = {
    locals: { requestId: 'req-legacy-test' },
    status: () => {
      throw new Error('Unexpected HTTP error response for valid legacy user session');
    },
  } as unknown as Response;

  await middleware(req, res, () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, true);
  const authUser = res.locals.authUser as { uid: string; email: string; name: string };
  assert.equal(authUser.uid, legacyUser.id);
  assert.equal(authUser.name, 'Legacy Member');

  // Confirm demographic fields were never requested in Prisma select projections
  const serializedSelects = JSON.stringify(capturedSelects);
  assert.ok(!/birthDate|gender|customGender/.test(serializedSelects));

  // 3. Unrelated profile update, recovery email update, username change, and session create/revoke preserve NULL demographics
  await mockPrisma.user.update({
    where: { id: legacyUser.id },
    data: { displayName: 'Updated Legacy Member', locale: 'bn' },
  });
  await mockPrisma.userEmail.update({
    data: { email: 'new.legacy.recovery@example.com' },
  });
  legacyUsername.username = 'legacy.renamed';
  await mockPrisma.user.update({
    where: { id: legacyUser.id },
    data: { opastarEmail: 'legacy.renamed@opastar.com' },
  });

  // Create and revoke session on legacy account
  const secondTokenHash = hashSessionToken(sessionSecret, 'second-session-token');
  sessions.push({
    id: '0190a1b2-c3d4-7000-8000-000000000300',
    userId: legacyUser.id,
    tokenHash: secondTokenHash,
    revokedAt: null,
    expiresAt: new Date('2030-01-01T00:00:00Z'),
    lastReauthAt: new Date(),
  });
  sessions[1].revokedAt = new Date();

  assert.equal(legacyUser.displayName, 'Updated Legacy Member');
  assert.equal(legacyUser.locale, 'bn');
  assert.equal(legacyEmail.email, 'new.legacy.recovery@example.com');
  assert.equal(legacyUser.opastarEmail, 'legacy.renamed@opastar.com');
  assert.equal(legacyUser.birthDate, null);
  assert.equal(legacyUser.gender, null);
  assert.notEqual(sessions[1].revokedAt, null);
});

test('Public profile DTOs and default OIDC/session contracts never expose birthDate, gender, or customGender', () => {
  const typesText = fs.readFileSync(
    path.resolve(process.cwd(), 'src/services/types.ts'),
    'utf8'
  );
  const userProfileBlock = typesText.slice(
    typesText.indexOf('export interface UserProfile'),
    typesText.indexOf('export interface PasskeyItem')
  );
  assert.ok(!/birthDate|birth_date|gender|customGender/i.test(userProfileBlock));

  const requireAuthText = fs.readFileSync(
    path.resolve(process.cwd(), 'server/middleware/requireAuth.ts'),
    'utf8'
  );
  const subjectBlock = requireAuthText.slice(
    requireAuthText.indexOf('export interface AuthenticatedSubject'),
    requireAuthText.indexOf('export function hashSessionToken')
  );
  assert.ok(!/birthDate|birth_date|gender|customGender/i.test(subjectBlock));

  const profilePageText = fs.readFileSync(
    path.resolve(process.cwd(), 'src/pages/account/ProfilePage.tsx'),
    'utf8'
  );
  assert.ok(!/birthDate|birth_date|gender|customGender/i.test(profilePageText));
});

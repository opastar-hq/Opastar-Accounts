import {
  evaluateRegistrationPassword,
  validateDateOfBirth,
  validateFirstName,
  validateLastName,
  validateRecoveryEmail,
  validateUsername,
} from '../../src/services/registrationValidation.ts';

export type AllowedRegistrationGender =
  | 'female'
  | 'male'
  | 'rather_not_say'
  | 'custom';

const ALLOWED_GENDERS = new Set<AllowedRegistrationGender>([
  'female',
  'male',
  'rather_not_say',
  'custom',
]);

// eslint-disable-next-line no-control-regex
const CONTROL_CHARS_REGEX = /[\u0000-\u001F\u007F-\u009F]/;

export interface ValidatedRegistrationData {
  firstName: string;
  lastName: string | null;
  displayName: string;
  birthDate: Date;
  birthDateIso: string;
  gender: AllowedRegistrationGender;
  customGender: string | null;
  username: string;
  opastarEmail: string;
  recoveryEmail: string;
  password: string;
  acceptedTermsVersion: string;
  locale: 'en' | 'bn';
}

export type RegistrationValidationOutcome =
  | { ok: true; data: ValidatedRegistrationData }
  | { ok: false; field: string; message: string };

/**
 * Parses and validates an ISO YYYY-MM-DD birth date string using UTC calendar arithmetic,
 * ensuring invalid calendar dates, future dates, and users younger than 13 are strictly rejected.
 */
export function validateIsoBirthDateServer(
  rawBirthDate: unknown,
  referenceDate: Date = new Date()
): { valid: true; date: Date; iso: string } | { valid: false; error: string } {
  if (typeof rawBirthDate !== 'string') {
    return { valid: false, error: 'Birth date is required.' };
  }

  const trimmed = rawBirthDate.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) {
    return { valid: false, error: 'Enter a valid birth date in YYYY-MM-DD format.' };
  }

  const [, yearStr, monthStr, dayStr] = match;
  const utcReference = new Date(
    referenceDate.getUTCFullYear(),
    referenceDate.getUTCMonth(),
    referenceDate.getUTCDate()
  );
  const calendarCheck = validateDateOfBirth(
    String(Number(monthStr)),
    String(Number(dayStr)),
    yearStr,
    utcReference
  );

  if (!calendarCheck.valid || !calendarCheck.normalized) {
    return { valid: false, error: calendarCheck.error || 'Enter a valid date of birth.' };
  }

  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);

  return {
    valid: true,
    iso: calendarCheck.normalized,
    date: new Date(Date.UTC(year, month - 1, day)),
  };
}

/**
 * Validates required gender strictly without ever assigning a default value.
 */
export function validateGenderServer(
  rawGender: unknown,
  rawCustomGender: unknown
):
  | { valid: true; gender: AllowedRegistrationGender; customGender: string | null }
  | { valid: false; field: 'gender' | 'customGender'; error: string } {
  if (typeof rawGender !== 'string') {
    return { valid: false, field: 'gender', error: 'Gender selection is required.' };
  }

  const normalized = rawGender.trim().toLowerCase() as AllowedRegistrationGender;
  if (!ALLOWED_GENDERS.has(normalized)) {
    return { valid: false, field: 'gender', error: 'Select a valid gender option.' };
  }

  if (normalized === 'custom') {
    if (typeof rawCustomGender !== 'string' || !rawCustomGender.trim()) {
      return { valid: false, field: 'customGender', error: 'Enter your gender.' };
    }
    const trimmedCustom = rawCustomGender.trim();
    if (CONTROL_CHARS_REGEX.test(trimmedCustom)) {
      return { valid: false, field: 'customGender', error: 'Enter a valid gender.' };
    }
    if (trimmedCustom.length > 50) {
      return {
        valid: false,
        field: 'customGender',
        error: 'Custom gender must be 50 characters or fewer.',
      };
    }
    return { valid: true, gender: 'custom', customGender: trimmedCustom };
  }

  return { valid: true, gender: normalized, customGender: null };
}

/**
 * Authoritative server-side registration validator.
 * Ensures API clients cannot bypass birth_date (>= 13) or gender requirements.
 * Never logs raw personal demographic fields or credentials.
 */
export function validateRegistrationPayload(
  rawBody: unknown,
  referenceDate: Date = new Date()
): RegistrationValidationOutcome {
  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    return { ok: false, field: 'body', message: 'Invalid registration request body.' };
  }

  const body = rawBody as Record<string, unknown>;

  const fnRes = validateFirstName(typeof body.firstName === 'string' ? body.firstName : '');
  if (!fnRes.valid || !fnRes.normalized) {
    return { ok: false, field: 'firstName', message: fnRes.error };
  }

  const lnRes = validateLastName(typeof body.lastName === 'string' ? body.lastName : '');
  if (!lnRes.valid) {
    return { ok: false, field: 'lastName', message: lnRes.error };
  }

  const dobRes = validateIsoBirthDateServer(body.birthDate, referenceDate);
  if (!dobRes.valid) {
    return { ok: false, field: 'birthDate', message: dobRes.error };
  }

  const genderRes = validateGenderServer(body.gender, body.customGender);
  if (!genderRes.valid) {
    return { ok: false, field: genderRes.field, message: genderRes.error };
  }

  const userRes = validateUsername(typeof body.username === 'string' ? body.username : '');
  if (!userRes.valid || !userRes.normalized) {
    return { ok: false, field: 'username', message: userRes.error };
  }

  const emailRes = validateRecoveryEmail(
    typeof body.recoveryEmail === 'string' ? body.recoveryEmail : ''
  );
  if (!emailRes.valid || !emailRes.normalized) {
    return { ok: false, field: 'recoveryEmail', message: emailRes.error };
  }

  const opastarEmail = `${userRes.normalized}@opastar.com`;
  if (emailRes.normalized.toLowerCase() === opastarEmail) {
    return {
      ok: false,
      field: 'recoveryEmail',
      message: 'Recovery email must be separate from your @opastar.com address.',
    };
  }

  const pwRaw = typeof body.password === 'string' ? body.password : '';
  const pwEval = evaluateRegistrationPassword(pwRaw);
  if (pwEval.error) {
    return { ok: false, field: 'password', message: pwEval.error };
  }

  const termsVersion =
    typeof body.acceptedTermsVersion === 'string' ? body.acceptedTermsVersion.trim() : '';
  if (!termsVersion || termsVersion.length > 20) {
    return {
      ok: false,
      field: 'acceptedTermsVersion',
      message: 'You must accept the Terms and Conditions and Privacy Policy.',
    };
  }

  const locale = body.locale === 'bn' ? 'bn' : 'en';
  const lastName = lnRes.normalized ? lnRes.normalized : null;
  const displayName = lastName ? `${fnRes.normalized} ${lastName}` : fnRes.normalized;

  return {
    ok: true,
    data: {
      firstName: fnRes.normalized,
      lastName,
      displayName,
      birthDate: dobRes.date,
      birthDateIso: dobRes.iso,
      gender: genderRes.gender,
      customGender: genderRes.customGender,
      username: userRes.normalized,
      opastarEmail,
      recoveryEmail: emailRes.normalized,
      password: pwRaw,
      acceptedTermsVersion: termsVersion,
      locale,
    },
  };
}

export interface NewUserPersistenceRecord {
  opastarEmail: string;
  firstName: string;
  lastName: string | null;
  displayName: string;
  birthDate: Date;
  gender: AllowedRegistrationGender;
  customGender: string | null;
  acceptedTermsVersion: string;
  locale: 'en' | 'bn';
}

/**
 * Maps validated registration data into the canonical `users` persistence payload,
 * ensuring `birthDate`, `gender`, and `customGender` (when `gender === 'custom'`) are preserved.
 */
export function buildNewUserPersistenceRecord(
  validated: ValidatedRegistrationData
): NewUserPersistenceRecord {
  return {
    opastarEmail: validated.opastarEmail,
    firstName: validated.firstName,
    lastName: validated.lastName,
    displayName: validated.displayName,
    birthDate: validated.birthDate,
    gender: validated.gender,
    customGender: validated.gender === 'custom' ? validated.customGender : null,
    acceptedTermsVersion: validated.acceptedTermsVersion,
    locale: validated.locale,
  };
}

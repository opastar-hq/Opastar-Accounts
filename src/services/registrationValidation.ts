import { isReservedUsername } from '../config/reservedUsernames';

export interface FieldValidationResult {
  valid: boolean;
  error: string;
  normalized?: string;
}

export type PasswordStrengthTier = 'empty' | 'too-short' | 'weak' | 'fair' | 'strong';

export interface PasswordEvaluation {
  score: 0 | 1 | 2 | 3 | 4;
  tier: PasswordStrengthTier;
  label: string;
  minLength: boolean;
  maxLengthOk: boolean;
  notWhitespaceOnly: boolean;
  notCommonOrPredictable: boolean;
  hasDiversityOrPassphrase: boolean;
  error: string;
}

/**
 * Reject ASCII and C1 control characters while preserving Unicode letters,
 * combining marks, ZWNJ/ZWJ (used in Bengali/Arabic), spaces, and punctuation.
 */
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS_REGEX = /[\u0000-\u001F\u007F-\u009F]/;

export const REGISTRATION_LIMITS = {
  NAME_MAX: 100,
  CUSTOM_GENDER_MAX: 50,
  USERNAME_MIN: 3,
  USERNAME_MAX: 48,
  EMAIL_MAX: 254,
  PASSWORD_MIN: 12,
  PASSWORD_MAX: 128,
  MIN_AGE_YEARS: 13,
} as const;

export const GENDER_OPTIONS = ['Male', 'Female', 'Rather not say', 'Custom'] as const;
export type GenderOption = (typeof GENDER_OPTIONS)[number];

export const MONTH_OPTIONS = [
  { value: '1', label: 'January' },
  { value: '2', label: 'February' },
  { value: '3', label: 'March' },
  { value: '4', label: 'April' },
  { value: '5', label: 'May' },
  { value: '6', label: 'June' },
  { value: '7', label: 'July' },
  { value: '8', label: 'August' },
  { value: '9', label: 'September' },
  { value: '10', label: 'October' },
  { value: '11', label: 'November' },
  { value: '12', label: 'December' },
] as const;

export function validateFirstName(raw: string): FieldValidationResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: false, error: 'Enter your first name.' };
  }
  if (CONTROL_CHARS_REGEX.test(trimmed)) {
    return { valid: false, error: 'Enter a valid first name.' };
  }
  if (trimmed.length > REGISTRATION_LIMITS.NAME_MAX) {
    return { valid: false, error: 'First name is too long.' };
  }
  return { valid: true, error: '', normalized: trimmed };
}

export function validateLastName(raw: string): FieldValidationResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: true, error: '', normalized: '' };
  }
  if (CONTROL_CHARS_REGEX.test(trimmed)) {
    return { valid: false, error: 'Enter a valid last name.' };
  }
  if (trimmed.length > REGISTRATION_LIMITS.NAME_MAX) {
    return { valid: false, error: 'Last name is too long.' };
  }
  return { valid: true, error: '', normalized: trimmed };
}

export function validateDateOfBirth(
  monthStr: string,
  dayStr: string,
  yearStr: string,
  referenceDate: Date = new Date()
): FieldValidationResult {
  const mTrim = monthStr.trim();
  const dTrim = dayStr.trim();
  const yTrim = yearStr.trim();

  if (!mTrim && !dTrim && !yTrim) {
    return { valid: false, error: 'Enter your date of birth.' };
  }
  if (!mTrim || !dTrim || !yTrim) {
    return { valid: false, error: 'Enter a valid date of birth.' };
  }

  if (!/^\d+$/.test(mTrim) || !/^\d+$/.test(dTrim) || !/^\d{4}$/.test(yTrim)) {
    return { valid: false, error: 'Enter a valid date of birth.' };
  }

  const month = Number(mTrim);
  const day = Number(dTrim);
  const year = Number(yTrim);

  if (
    !Number.isInteger(month) ||
    !Number.isInteger(day) ||
    !Number.isInteger(year) ||
    month < 1 ||
    month > 12 ||
    year < 1900
  ) {
    return { valid: false, error: 'Enter a valid date of birth.' };
  }

  const isLeapYear = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const daysInMonth = [31, isLeapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const maxDay = daysInMonth[month - 1];

  if (day < 1 || day > maxDay) {
    return { valid: false, error: 'Enter a valid date of birth.' };
  }

  const todayYear = referenceDate.getFullYear();
  const todayMonth = referenceDate.getMonth() + 1;
  const todayDay = referenceDate.getDate();

  if (
    year > todayYear ||
    (year === todayYear && month > todayMonth) ||
    (year === todayYear && month === todayMonth && day > todayDay)
  ) {
    return { valid: false, error: 'Date of birth cannot be in the future.' };
  }

  let age = todayYear - year;
  if (todayMonth < month || (todayMonth === month && todayDay < day)) {
    age -= 1;
  }

  if (age < REGISTRATION_LIMITS.MIN_AGE_YEARS) {
    return {
      valid: false,
      error: 'You must be at least 13 years old to create an Opastar Account.',
    };
  }

  const isoDate = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(
    day
  ).padStart(2, '0')}`;
  return { valid: true, error: '', normalized: isoDate };
}

export function validateGender(
  selectedGender: string,
  customGender: string
): { valid: boolean; genderError: string; customGenderError: string } {
  if (!GENDER_OPTIONS.includes(selectedGender as GenderOption)) {
    return { valid: false, genderError: 'Select your gender.', customGenderError: '' };
  }

  if (selectedGender === 'Custom') {
    const trimmedCustom = customGender.trim();
    if (!trimmedCustom) {
      return { valid: false, genderError: '', customGenderError: 'Enter your gender.' };
    }
    if (CONTROL_CHARS_REGEX.test(trimmedCustom)) {
      return { valid: false, genderError: '', customGenderError: 'Enter a valid gender.' };
    }
    if (trimmedCustom.length > REGISTRATION_LIMITS.CUSTOM_GENDER_MAX) {
      return {
        valid: false,
        genderError: '',
        customGenderError: 'Custom gender must be 50 characters or fewer.',
      };
    }
  }

  return { valid: true, genderError: '', customGenderError: '' };
}

export function validateUsername(raw: string): FieldValidationResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: false, error: 'Choose a username.' };
  }
  if (/\s/.test(trimmed)) {
    return { valid: false, error: 'Username cannot contain spaces.' };
  }

  const normalized = trimmed.toLowerCase();

  if (normalized.length < REGISTRATION_LIMITS.USERNAME_MIN) {
    return { valid: false, error: 'Username must be at least 3 characters.' };
  }
  if (normalized.length > REGISTRATION_LIMITS.USERNAME_MAX) {
    return { valid: false, error: 'Username must be 48 characters or fewer.' };
  }
  if (!/^[a-z0-9.]+$/.test(normalized)) {
    return {
      valid: false,
      error: 'You can use letters, numbers & periods.',
    };
  }
  if (
    normalized.startsWith('.') ||
    normalized.endsWith('.') ||
    normalized.includes('..')
  ) {
    return { valid: false, error: 'This username format is not allowed.' };
  }
  if (isReservedUsername(normalized)) {
    return {
      valid: false,
      error: 'That username is taken. Try another.',
    };
  }

  return { valid: true, error: '', normalized };
}

const EMAIL_LOCAL_REGEX = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+$/;
const EMAIL_LABEL_REGEX = /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$/;
const EMAIL_TLD_REGEX = /^[a-zA-Z]{2,}$/;

export function validateRecoveryEmail(raw: string): FieldValidationResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: false, error: 'Enter your recovery email address.' };
  }
  if (/\s/.test(trimmed) || CONTROL_CHARS_REGEX.test(trimmed)) {
    return { valid: false, error: 'Enter a valid email address.' };
  }
  if (trimmed.length > REGISTRATION_LIMITS.EMAIL_MAX) {
    return { valid: false, error: 'Enter a valid email address.' };
  }

  const parts = trimmed.split('@');
  if (parts.length !== 2) {
    return { valid: false, error: 'Enter a valid email address.' };
  }

  const [localPart, domainPart] = parts;
  if (
    !localPart ||
    localPart.length > 64 ||
    localPart.startsWith('.') ||
    localPart.endsWith('.') ||
    localPart.includes('..') ||
    !EMAIL_LOCAL_REGEX.test(localPart)
  ) {
    return { valid: false, error: 'Enter a valid email address.' };
  }

  if (
    !domainPart ||
    domainPart.length > 253 ||
    !domainPart.includes('.') ||
    domainPart.startsWith('.') ||
    domainPart.endsWith('.') ||
    domainPart.includes('..')
  ) {
    return { valid: false, error: 'Enter a valid email address.' };
  }

  const labels = domainPart.split('.');
  if (labels.length < 2) {
    return { valid: false, error: 'Enter a valid email address.' };
  }
  if (!labels.every((label) => EMAIL_LABEL_REGEX.test(label))) {
    return { valid: false, error: 'Enter a valid email address.' };
  }
  const tld = labels[labels.length - 1];
  if (!EMAIL_TLD_REGEX.test(tld)) {
    return { valid: false, error: 'Enter a valid email address.' };
  }

  return {
    valid: true,
    error: '',
    normalized: `${localPart}@${domainPart.toLowerCase()}`,
  };
}

const COMMON_WEAK_PASSWORDS = new Set<string>([
  'password1234',
  'password12345',
  'password123456',
  '123456789012',
  '1234567890123',
  '012345678910',
  'qwertyuiopas',
  'qwerty123456',
  'opastar12345',
  'opastar123456',
  'opastaraccount',
  'letmein12345',
  'welcome12345',
  'iloveyou1234',
  'admin1234567',
  'administrator',
  'abcdefghijkl',
]);

function hasExcessiveRepetition(password: string): boolean {
  if (!password) return false;
  if (/(.)\1{4,}/.test(password)) return true;
  const uniqueChars = new Set(password).size;
  if (uniqueChars <= 2) return true;
  for (let cycleLen = 1; cycleLen <= 3; cycleLen++) {
    const pattern = password.slice(0, cycleLen);
    if (pattern.repeat(Math.ceil(password.length / cycleLen)).slice(0, password.length) === password) {
      return true;
    }
  }
  return false;
}

function hasPredictableSequence(password: string): boolean {
  const lower = password.toLowerCase();
  const sequences = [
    '01234567890123456789',
    '98765432109876543210',
    'abcdefghijklmnopqrstuvwxyz',
    'zyxwvutsrqponmlkjihgfedcba',
    'qwertyuiopasdfghjklzxcvbnm',
  ];
  for (const seq of sequences) {
    for (let i = 0; i <= seq.length - 6; i++) {
      const slice = seq.slice(i, i + 6);
      if (lower.includes(slice)) {
        // Only treat as purely predictable if most of the password is just that sequence
        if (slice.length / lower.length >= 0.45) {
          return true;
        }
      }
    }
  }
  return false;
}

export function evaluateRegistrationPassword(password: string): PasswordEvaluation {
  if (password.length === 0) {
    return {
      score: 0,
      tier: 'empty',
      label: 'Min 12 chars',
      minLength: false,
      maxLengthOk: true,
      notWhitespaceOnly: false,
      notCommonOrPredictable: false,
      hasDiversityOrPassphrase: false,
      error: 'Enter a password.',
    };
  }

  const notWhitespaceOnly = password.trim().length > 0;
  const minLength = password.length >= REGISTRATION_LIMITS.PASSWORD_MIN;
  const maxLengthOk = password.length <= REGISTRATION_LIMITS.PASSWORD_MAX;

  if (!notWhitespaceOnly) {
    return {
      score: 1,
      tier: 'weak',
      label: 'Weak',
      minLength: false,
      maxLengthOk,
      notWhitespaceOnly: false,
      notCommonOrPredictable: false,
      hasDiversityOrPassphrase: false,
      error: 'Choose a stronger password.',
    };
  }

  if (!maxLengthOk) {
    return {
      score: 1,
      tier: 'weak',
      label: 'Too long',
      minLength,
      maxLengthOk: false,
      notWhitespaceOnly,
      notCommonOrPredictable: false,
      hasDiversityOrPassphrase: false,
      error: 'Password must be 128 characters or fewer.',
    };
  }

  const lower = password.toLowerCase();
  const isCommon = COMMON_WEAK_PASSWORDS.has(lower);
  const isRepetitive = hasExcessiveRepetition(password);
  const isSequential = hasPredictableSequence(password);
  const notCommonOrPredictable = !isCommon && !isRepetitive && !isSequential;

  const hasLower = /[a-z]/.test(password);
  const hasUpper = /[A-Z]/.test(password);
  const hasDigit = /\d/.test(password);
  const hasSymbol = /[^a-zA-Z0-9\s]/.test(password);
  const wordCount = password
    .trim()
    .split(/[\s\-_]+/)
    .filter((w) => w.length >= 2).length;
  const classCount = [hasLower, hasUpper, hasDigit, hasSymbol].filter(Boolean).length;
  const uniqueCount = new Set(password).size;
  const hasDiversityOrPassphrase = classCount >= 2 || wordCount >= 3 || (password.length >= 16 && uniqueCount >= 8);

  if (!minLength) {
    return {
      score: 1,
      tier: 'too-short',
      label: 'Weak',
      minLength: false,
      maxLengthOk: true,
      notWhitespaceOnly,
      notCommonOrPredictable,
      hasDiversityOrPassphrase,
      error: 'Password must be at least 12 characters.',
    };
  }

  if (!notCommonOrPredictable) {
    return {
      score: 1,
      tier: 'weak',
      label: 'Weak',
      minLength: true,
      maxLengthOk: true,
      notWhitespaceOnly,
      notCommonOrPredictable: false,
      hasDiversityOrPassphrase,
      error: 'Choose a stronger password.',
    };
  }

  // Evaluate Fair vs Strong (passphrases or rich 16+ char passwords reach Strong without mandatory symbols)
  const isStrong =
    (password.length >= 16 && uniqueCount >= 9 && (classCount >= 2 || wordCount >= 3)) ||
    (password.length >= 14 && classCount >= 3 && uniqueCount >= 8) ||
    (password.length >= 20 && uniqueCount >= 10);

  if (isStrong) {
    return {
      score: 4,
      tier: 'strong',
      label: 'Your password is strong.',
      minLength: true,
      maxLengthOk: true,
      notWhitespaceOnly,
      notCommonOrPredictable: true,
      hasDiversityOrPassphrase: true,
      error: '',
    };
  }

  if (!hasDiversityOrPassphrase && uniqueCount < 6) {
    return {
      score: 1,
      tier: 'weak',
      label: 'Weak',
      minLength: true,
      maxLengthOk: true,
      notWhitespaceOnly,
      notCommonOrPredictable: true,
      hasDiversityOrPassphrase: false,
      error: 'Choose a stronger password.',
    };
  }

  return {
    score: 2,
    tier: 'fair',
    label: 'Fair',
    minLength: true,
    maxLengthOk: true,
    notWhitespaceOnly,
    notCommonOrPredictable: true,
    hasDiversityOrPassphrase,
    error: '',
  };
}

export interface PasswordValidation {
  minLength: boolean;
  hasLowerAndUpper: boolean;
  hasNumberOrSymbol: boolean;
  score: 0 | 1 | 2 | 3 | 4;
}

export function evaluatePasswordStrength(password: string): PasswordValidation {
  const evaluated = evaluateRegistrationPassword(password);
  const hasLowerAndUpper = /[a-z]/.test(password) && /[A-Z]/.test(password);
  const hasNumberOrSymbol = /[\d!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?`~]/.test(password);

  return {
    minLength: evaluated.minLength,
    hasLowerAndUpper,
    hasNumberOrSymbol,
    score: evaluated.score,
  };
}


/**
 * Centralized, extensible reserved username configuration for Opastar Accounts.
 *
 * Covers:
 * - Opastar brand, product, and official/support/admin names
 * - Required protected community, religious, and personal/impersonation names
 * - Common administrative, system, service, and security usernames
 * - Publicly known Google-related and Apple-related brand and service names
 *   (no claim is made to access Google's or Apple's internal reserved lists)
 */

export const RESERVED_EXACT_GROUPS = {
  opastarBrand: [
    'opastar',
    'opastaraccount',
    'opastaraccounts',
    'kespend',
    'opastarnotes',
    'kairo',
  ],
  protectedCommunityAndPersonal: [
    'khairul',
    'shilpy',
    'khadija',
    'siam',
    'islam',
    'islamic',
    'muslim',
    'muslims',
    'hindu',
    'hindus',
    'cristhian',
    'christian',
    'christians',
    'boddisht',
    'buddhist',
    'buddhists',
  ],
  officialAndSupport: [
    'admin',
    'admins',
    'administrator',
    'administrators',
    'suport',
    'support',
    'supports',
    'contact',
    'contacts',
    'official',
    'officials',
  ],
  systemAndSecurity: [
    'root',
    'system',
    'security',
    'staff',
    'team',
    'webmaster',
    'developer',
    'developers',
    'help',
    'helpdesk',
    'billing',
    'abuse',
    'privacy',
    'terms',
    'legal',
    'compliance',
    'noreply',
    'no-reply',
    'no_reply',
    'mail',
    'email',
    'accounts',
    'account',
    'login',
    'signin',
    'sign_in',
    'signup',
    'sign_up',
    'register',
    'auth',
    'oauth',
    'sso',
    'owner',
    'moderator',
    'moderators',
    'verification',
    'verify',
    'verified',
    'service',
    'services',
    'api',
    'postmaster',
    'hostmaster',
    'mailerdaemon',
    'mailer_daemon',
    'info',
    'hello',
    'status',
    'www',
    'ftp',
    'dns',
    'smtp',
    'imap',
    'pop',
    'null',
    'undefined',
    'anonymous',
    'guest',
  ],
  publicGoogleAndAppleBrands: [
    // Publicly known Google brand and service names
    'google',
    'gmail',
    'googlemail',
    'googledrive',
    'googlepay',
    'googlecloud',
    'googleplay',
    'youtube',
    'android',
    'chrome',
    'chromebook',
    'pixel',
    'gemini',
    'workspace',
    'firebase',
    // Publicly known Apple brand and service names
    'apple',
    'appleid',
    'icloud',
    'iphone',
    'ipad',
    'ipados',
    'mac',
    'macos',
    'macbook',
    'ios',
    'imessage',
    'facetime',
    'itunes',
    'appstore',
    'applepay',
    'applecare',
    'safari',
    'siri',
    'airpods',
    'watchos',
    'tvos',
    'visionos',
    'xcode',
  ],
} as const;

const ALL_RESERVED_NAMES: string[] = Object.values(RESERVED_EXACT_GROUPS).flat();

export const RESERVED_EXACT_SET = new Set<string>(
  ALL_RESERVED_NAMES.map((name) => name.toLowerCase())
);

export const RESERVED_STRIPPED_SET = new Set<string>(
  ALL_RESERVED_NAMES.map((name) => name.toLowerCase().replace(/[._-]/g, ''))
);

/**
 * High-risk brand and authority roots where any token appearance (e.g. `opastar.team`,
 * `apple.help`, `admin.khairul`) signals impersonation.
 */
const HIGH_RISK_TOKEN_ROOTS = new Set<string>([
  'opastar',
  'opastaraccount',
  'opastaraccounts',
  'kespend',
  'admin',
  'administrator',
  'root',
  'system',
  'security',
  'official',
  'officials',
  'support',
  'suport',
  'supports',
  'helpdesk',
  'noreply',
  'postmaster',
  'hostmaster',
  'google',
  'gmail',
  'googlemail',
  'youtube',
  'apple',
  'appleid',
  'icloud',
]);

/**
 * Common impersonation affixes that, when combined with any reserved name via
 * periods or underscores (e.g. `khairul.official`, `siam_support`, `contact_team`),
 * constitute an impersonation variation.
 */
const IMPERSONATION_AFFIXES = new Set<string>([
  'official',
  'officials',
  'real',
  'the',
  'hq',
  'app',
  'id',
  'account',
  'accounts',
  'verify',
  'verified',
  'verification',
  'support',
  'suport',
  'supports',
  'help',
  'helpdesk',
  'admin',
  'admins',
  'administrator',
  'mod',
  'moderator',
  'moderators',
  'staff',
  'team',
  'security',
  'service',
  'services',
  'mail',
  'email',
  'dev',
  'developer',
  'developers',
  'contact',
  'contacts',
  'login',
  'signin',
  'signup',
  'org',
  'inc',
  'corp',
  'bot',
  'system',
  'ops',
  'care',
  'center',
  'centre',
  'desk',
]);

const COMPOUND_PROTECTED_STEMS = [
  'opastar',
  'google',
  'apple',
  'icloud',
  'gmail',
  'admin',
  'support',
  'suport',
  'official',
  'security',
  'khairul',
  'shilpy',
  'khadija',
  'siam',
] as const;

const COMPOUND_AFFIXES = [
  'official',
  'officials',
  'support',
  'suport',
  'supports',
  'admin',
  'team',
  'staff',
  'security',
  'verify',
  'verified',
  'help',
  'helpdesk',
  'service',
  'services',
  'account',
  'accounts',
  'id',
  'hq',
  'mail',
  'care',
] as const;

export function isReservedUsername(normalizedUsername: string): boolean {
  const lower = normalizedUsername.trim().toLowerCase();
  if (!lower) return false;

  // 1. Exact reserved match
  if (RESERVED_EXACT_SET.has(lower)) {
    return true;
  }

  // 2. Separator-stripped match (catches obfuscations like `o.p.a.s.t.a.r`, `no_reply`, `apple.id`)
  const stripped = lower.replace(/[._]/g, '');
  if (RESERVED_STRIPPED_SET.has(stripped)) {
    return true;
  }

  // 3. Token-based impersonation checks across `.` and `_` separators
  const tokens = lower.split(/[._]+/).filter(Boolean);
  if (tokens.length > 1) {
    if (tokens.some((token) => HIGH_RISK_TOKEN_ROOTS.has(token))) {
      return true;
    }

    const hasProtectedToken = tokens.some((token) => RESERVED_EXACT_SET.has(token));
    if (hasProtectedToken) {
      const allTokensReservedOrAffixOrNumeric = tokens.every(
        (token) =>
          RESERVED_EXACT_SET.has(token) ||
          IMPERSONATION_AFFIXES.has(token) ||
          /^\d+$/.test(token)
      );
      if (allTokensReservedOrAffixOrNumeric) {
        return true;
      }
    }
  }

  // 4. Direct concatenated impersonation patterns (e.g. `opastarofficial`, `applesupport`)
  for (const stem of COMPOUND_PROTECTED_STEMS) {
    if (!stripped.includes(stem)) continue;
    for (const affix of COMPOUND_AFFIXES) {
      if (stripped === `${stem}${affix}` || stripped === `${affix}${stem}`) {
        return true;
      }
    }
  }

  return false;
}

export const APP_FIELD_LIMITS = {
  clientIdMin: 3,
  clientIdMax: 64,
  nameMin: 2,
  nameMax: 120,
  domainMax: 120,
  hrefMax: 256,
  descriptionMax: 256,
  uriMaxLength: 512,
  maxRedirectUris: 20,
  maxPostLogoutRedirectUris: 10,
} as const;

export const ALLOWED_OAUTH_SCOPES = [
  'openid',
  'profile',
  'email',
  'offline_access',
] as const;

export type AllowedOAuthScope = (typeof ALLOWED_OAUTH_SCOPES)[number];

export const CLIENT_ID_REGEX = /^[a-z0-9][a-z0-9_-]{1,62}[a-z0-9]$/;
const DNS_LABEL_REGEX = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const TLD_REGEX = /^(?:[a-z]{2,63}|xn--[a-z0-9]{2,59})$/;
const CONTROL_CHARS_REGEX = /[\u0000-\u001F\u007F]/;

export type ValidationResult<T> =
  | { valid: true; value: T }
  | { valid: false; error: string };

export function isValidDnsHostname(hostname: string, allowLocalhost = false): boolean {
  const host = hostname.trim().toLowerCase();
  if (!host || host.length > APP_FIELD_LIMITS.domainMax) return false;
  if (allowLocalhost && (host === 'localhost' || host === '127.0.0.1')) {
    return true;
  }
  if (!host.includes('.') || host.startsWith('.') || host.endsWith('.')) {
    return false;
  }
  const labels = host.split('.');
  if (labels.length < 2) return false;
  for (let i = 0; i < labels.length; i++) {
    const label = labels[i];
    if (!DNS_LABEL_REGEX.test(label)) return false;
    if (i === labels.length - 1 && !TLD_REGEX.test(label)) return false;
  }
  return true;
}

export function isHostnameMatchingDomain(
  hostname: string,
  primaryDomain: string,
  allowLocalhost = false
): boolean {
  const host = hostname.trim().toLowerCase();
  const domain = primaryDomain.trim().toLowerCase();
  if (!host || !domain) return false;
  if (allowLocalhost && (host === 'localhost' || host === '127.0.0.1')) {
    return true;
  }
  return host === domain || host.endsWith(`.${domain}`);
}

export function validateClientId(raw: unknown): ValidationResult<string> {
  if (typeof raw !== 'string') {
    return { valid: false, error: 'Client ID is required.' };
  }
  const value = raw.trim().toLowerCase();
  if (!value) {
    return { valid: false, error: 'Client ID is required.' };
  }
  if (value.length < APP_FIELD_LIMITS.clientIdMin || value.length > APP_FIELD_LIMITS.clientIdMax) {
    return {
      valid: false,
      error: `Client ID must be ${APP_FIELD_LIMITS.clientIdMin}–${APP_FIELD_LIMITS.clientIdMax} characters long.`,
    };
  }
  if (!CLIENT_ID_REGEX.test(value)) {
    return {
      valid: false,
      error:
        'Use only lowercase letters, numbers, hyphens (-), and underscores (_), starting and ending with a letter or number.',
    };
  }
  return { valid: true, value };
}

export function validateAppName(raw: unknown): ValidationResult<string> {
  if (typeof raw !== 'string') {
    return { valid: false, error: 'Application name is required.' };
  }
  const value = raw.trim();
  if (!value) {
    return { valid: false, error: 'Application name is required.' };
  }
  if (CONTROL_CHARS_REGEX.test(value)) {
    return { valid: false, error: 'Application name contains invalid control characters.' };
  }
  if (value.length < APP_FIELD_LIMITS.nameMin) {
    return {
      valid: false,
      error: `Application name must be at least ${APP_FIELD_LIMITS.nameMin} characters.`,
    };
  }
  if (value.length > APP_FIELD_LIMITS.nameMax) {
    return {
      valid: false,
      error: `Application name must be ${APP_FIELD_LIMITS.nameMax} characters or fewer.`,
    };
  }
  return { valid: true, value };
}

export function validatePrimaryDomain(
  raw: unknown,
  allowLocalhost = false
): ValidationResult<string> {
  if (typeof raw !== 'string') {
    return { valid: false, error: 'Primary domain is required.' };
  }
  const value = raw.trim().toLowerCase();
  if (!value) {
    return { valid: false, error: 'Primary domain is required.' };
  }
  if (value.length > APP_FIELD_LIMITS.domainMax) {
    return {
      valid: false,
      error: `Primary domain must be ${APP_FIELD_LIMITS.domainMax} characters or fewer.`,
    };
  }
  if (value.includes('://') || value.includes('/') || value.includes('?') || value.includes('#')) {
    return {
      valid: false,
      error: 'Enter only the domain name (e.g. opastar.com), without https:// or paths.',
    };
  }
  if (value.includes(':') || value.includes('@') || value.includes('*') || /\s/.test(value)) {
    return {
      valid: false,
      error: 'Primary domain cannot contain spaces, ports, wildcards, or @ symbols.',
    };
  }
  if (!isValidDnsHostname(value, allowLocalhost)) {
    return {
      valid: false,
      error: 'Enter a valid domain name (e.g. opastar.com or app.opastar.com).',
    };
  }
  return { valid: true, value };
}

export function validateHomepageUrl(
  raw: unknown,
  allowLocalhost = false,
  primaryDomain?: string
): ValidationResult<string> {
  if (typeof raw !== 'string') {
    return { valid: false, error: 'Homepage URL is required.' };
  }
  const value = raw.trim();
  if (!value) {
    return { valid: false, error: 'Homepage URL is required.' };
  }
  if (value.length > APP_FIELD_LIMITS.hrefMax) {
    return {
      valid: false,
      error: `Homepage URL must be ${APP_FIELD_LIMITS.hrefMax} characters or fewer.`,
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return { valid: false, error: 'Enter a valid URL starting with https://.' };
  }

  if (parsed.username || parsed.password) {
    return { valid: false, error: 'Homepage URL must not contain embedded credentials.' };
  }
  if (parsed.hash) {
    return { valid: false, error: 'Homepage URL must not contain URL fragments (#).' };
  }

  const isLocalHttp =
    allowLocalhost &&
    parsed.protocol === 'http:' &&
    (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');

  if (parsed.protocol !== 'https:' && !isLocalHttp) {
    return { valid: false, error: 'Homepage URL must use HTTPS (https://...).' };
  }

  if (!isValidDnsHostname(parsed.hostname, allowLocalhost)) {
    return { valid: false, error: 'Homepage URL must include a valid hostname.' };
  }

  if (primaryDomain && !isHostnameMatchingDomain(parsed.hostname, primaryDomain, allowLocalhost)) {
    return {
      valid: false,
      error: `Homepage URL host (${parsed.hostname}) must match or be a subdomain of ${primaryDomain}.`,
    };
  }

  return { valid: true, value };
}

export function validateAppDescription(raw: unknown): ValidationResult<string> {
  if (raw === undefined || raw === null) {
    return { valid: true, value: '' };
  }
  if (typeof raw !== 'string') {
    return { valid: false, error: 'Description must be plain text.' };
  }
  const value = raw.trim();
  if (CONTROL_CHARS_REGEX.test(value.replace(/[\r\n\t]/g, ' '))) {
    return { valid: false, error: 'Description contains invalid control characters.' };
  }
  if (value.length > APP_FIELD_LIMITS.descriptionMax) {
    return {
      valid: false,
      error: `Description must be ${APP_FIELD_LIMITS.descriptionMax} characters or fewer.`,
    };
  }
  return { valid: true, value };
}

export function validateUriList(
  input: unknown,
  options: {
    label: string;
    required: boolean;
    maxCount: number;
    allowLocalhost: boolean;
    primaryDomain?: string;
  }
): ValidationResult<string[]> {
  let rawList: string[];

  if (input === undefined || input === null) {
    rawList = [];
  } else if (typeof input === 'string') {
    rawList = input
      .split('\n')
      .map((item) => item.trim())
      .filter(Boolean);
  } else if (Array.isArray(input)) {
    if (!input.every((item) => typeof item === 'string')) {
      return { valid: false, error: `${options.label} entries must be text URLs.` };
    }
    rawList = input.map((item) => item.trim()).filter(Boolean);
  } else {
    return { valid: false, error: `${options.label} must be a list of URLs.` };
  }

  const deduped = Array.from(new Set(rawList));

  if (options.required && deduped.length === 0) {
    return {
      valid: false,
      error: `At least one valid HTTPS ${options.label.toLowerCase()} is required.`,
    };
  }

  if (deduped.length > options.maxCount) {
    return {
      valid: false,
      error: `You can register up to ${options.maxCount} ${options.label.toLowerCase()}s.`,
    };
  }

  for (const raw of deduped) {
    if (raw.length > APP_FIELD_LIMITS.uriMaxLength) {
      return {
        valid: false,
        error: `${options.label} exceeds ${APP_FIELD_LIMITS.uriMaxLength} characters: ${raw}`,
      };
    }
    if (raw.includes('*')) {
      return { valid: false, error: `Wildcards (*) are forbidden in ${options.label}: ${raw}` };
    }

    let parsed: URL;
    try {
      parsed = new URL(raw);
    } catch {
      return { valid: false, error: `Malformed ${options.label}: ${raw}` };
    }

    if (parsed.username || parsed.password) {
      return {
        valid: false,
        error: `${options.label} must not contain embedded credentials: ${raw}`,
      };
    }
    if (parsed.hash) {
      return {
        valid: false,
        error: `${options.label} must not contain URL fragments (#): ${raw}`,
      };
    }

    const isLocalHttp =
      options.allowLocalhost &&
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');

    if (parsed.protocol !== 'https:' && !isLocalHttp) {
      return {
        valid: false,
        error: `${options.label} must use HTTPS: ${raw}`,
      };
    }

    if (!isValidDnsHostname(parsed.hostname, options.allowLocalhost)) {
      return {
        valid: false,
        error: `${options.label} must use a valid hostname: ${raw}`,
      };
    }

    if (
      options.primaryDomain &&
      !isHostnameMatchingDomain(parsed.hostname, options.primaryDomain, options.allowLocalhost)
    ) {
      return {
        valid: false,
        error: `${options.label} host (${parsed.hostname}) must match or be a subdomain of ${options.primaryDomain}.`,
      };
    }
  }

  return { valid: true, value: deduped };
}

export function validateClientType(raw: unknown): ValidationResult<'confidential' | 'public'> {
  if (raw === 'confidential' || raw === 'public') {
    return { valid: true, value: raw };
  }
  return { valid: false, error: 'Client type must be either "confidential" or "public".' };
}

export function validateAppStatus(
  raw: unknown,
  allowComingSoon = false
): ValidationResult<'active' | 'disabled' | 'coming_soon'> {
  if (raw === 'active' || raw === 'disabled' || (allowComingSoon && raw === 'coming_soon')) {
    return { valid: true, value: raw };
  }
  return { valid: false, error: 'Status must be either "active" or "disabled".' };
}

export function validateAllowedScopes(
  raw: unknown,
  options?: { defaultIfUndefined?: boolean }
): ValidationResult<AllowedOAuthScope[]> {
  if (raw === undefined) {
    if (options?.defaultIfUndefined) {
      return { valid: true, value: [...ALLOWED_OAUTH_SCOPES] };
    }
    return { valid: false, error: 'Allowed scopes must include "openid".' };
  }

  if (!Array.isArray(raw) || !raw.every((s) => typeof s === 'string')) {
    return { valid: false, error: 'Allowed scopes must be an array of scope strings.' };
  }

  const normalized = Array.from(
    new Set(raw.map((s) => s.trim().toLowerCase()).filter(Boolean))
  );

  if (normalized.length === 0) {
    return { valid: false, error: 'At least the "openid" scope must be selected.' };
  }

  const validScopeSet = new Set<string>(ALLOWED_OAUTH_SCOPES);
  const invalid = normalized.filter((s) => !validScopeSet.has(s));
  if (invalid.length > 0) {
    return {
      valid: false,
      error: `Unsupported scope(s): ${invalid.join(', ')}. Allowed scopes: ${ALLOWED_OAUTH_SCOPES.join(', ')}.`,
    };
  }

  if (!normalized.includes('openid')) {
    return { valid: false, error: 'Allowed scopes must include "openid".' };
  }

  return { valid: true, value: normalized as AllowedOAuthScope[] };
}

export type CreateAppFieldErrors = Partial<
  Record<
    | 'clientId'
    | 'name'
    | 'domain'
    | 'href'
    | 'description'
    | 'clientType'
    | 'status'
    | 'redirectUris'
    | 'postLogoutRedirectUris'
    | 'allowedScopes',
    string
  >
>;

export type UpdateAppFieldErrors = Omit<CreateAppFieldErrors, 'clientId' | 'clientType'>;

export function validateCreateAppForm(
  raw: {
    clientId: string;
    name: string;
    domain: string;
    href: string;
    description: string;
    clientType: string;
    status: string;
    redirectUrisRaw: string;
    postLogoutUrisRaw: string;
    allowedScopes: string[];
  },
  allowLocalhost = false
): {
  valid: boolean;
  fieldErrors: CreateAppFieldErrors;
  cleaned?: {
    clientId: string;
    name: string;
    domain: string;
    href: string;
    description: string;
    clientType: 'confidential' | 'public';
    status: 'active' | 'disabled';
    redirectUris: string[];
    postLogoutRedirectUris: string[];
    allowedScopes: AllowedOAuthScope[];
  };
} {
  const fieldErrors: CreateAppFieldErrors = {};

  const clientIdRes = validateClientId(raw.clientId);
  if (!clientIdRes.valid) fieldErrors.clientId = clientIdRes.error;

  const nameRes = validateAppName(raw.name);
  if (!nameRes.valid) fieldErrors.name = nameRes.error;

  const domainRes = validatePrimaryDomain(raw.domain, allowLocalhost);
  if (!domainRes.valid) fieldErrors.domain = domainRes.error;

  const validDomain = domainRes.valid ? domainRes.value : undefined;

  const hrefRes = validateHomepageUrl(raw.href, allowLocalhost, validDomain);
  if (!hrefRes.valid) fieldErrors.href = hrefRes.error;

  const descRes = validateAppDescription(raw.description);
  if (!descRes.valid) fieldErrors.description = descRes.error;

  const clientTypeRes = validateClientType(raw.clientType);
  if (!clientTypeRes.valid) fieldErrors.clientType = clientTypeRes.error;

  const statusRes = validateAppStatus(raw.status, false);
  if (!statusRes.valid) fieldErrors.status = statusRes.error;

  const redirectRes = validateUriList(raw.redirectUrisRaw, {
    label: 'Redirect URI',
    required: true,
    maxCount: APP_FIELD_LIMITS.maxRedirectUris,
    allowLocalhost,
    primaryDomain: validDomain,
  });
  if (!redirectRes.valid) fieldErrors.redirectUris = redirectRes.error;

  const postLogoutRes = validateUriList(raw.postLogoutUrisRaw, {
    label: 'Post-logout redirect URI',
    required: false,
    maxCount: APP_FIELD_LIMITS.maxPostLogoutRedirectUris,
    allowLocalhost,
    primaryDomain: validDomain,
  });
  if (!postLogoutRes.valid) fieldErrors.postLogoutRedirectUris = postLogoutRes.error;

  const scopesRes = validateAllowedScopes(raw.allowedScopes, { defaultIfUndefined: false });
  if (!scopesRes.valid) fieldErrors.allowedScopes = scopesRes.error;

  if (
    Object.keys(fieldErrors).length > 0 ||
    !clientIdRes.valid ||
    !nameRes.valid ||
    !domainRes.valid ||
    !hrefRes.valid ||
    !descRes.valid ||
    !clientTypeRes.valid ||
    !statusRes.valid ||
    !redirectRes.valid ||
    !postLogoutRes.valid ||
    !scopesRes.valid
  ) {
    return { valid: false, fieldErrors };
  }

  return {
    valid: true,
    fieldErrors: {},
    cleaned: {
      clientId: clientIdRes.value,
      name: nameRes.value,
      domain: domainRes.value,
      href: hrefRes.value,
      description: descRes.value,
      clientType: clientTypeRes.value,
      status: statusRes.value as 'active' | 'disabled',
      redirectUris: redirectRes.value,
      postLogoutRedirectUris: postLogoutRes.value,
      allowedScopes: scopesRes.value,
    },
  };
}

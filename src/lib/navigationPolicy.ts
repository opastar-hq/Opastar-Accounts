const PUBLIC_AUTH_REDIRECT_PATHS = new Set<string>([
  '/signin',
  '/register',
  '/signed-out',
  '/forgot-password',
  '/recover-username',
  '/mfa',
  '/passkey',
  '/session-expired',
  '/locked',
]);

const NON_RETURNABLE_AUTH_PREFIXES = [
  '/signin',
  '/register',
  '/verify-email',
  '/signed-out',
  '/session-expired',
  '/locked',
  '/mfa',
  '/passkey',
  '/forgot-password',
  '/recover-username',
  '/reset-password',
  '/error',
];

export function isAccountRoutePath(pathname: string): boolean {
  return pathname === '/account' || pathname.startsWith('/account/');
}

export function isPublicAuthEntryRoute(pathname: string): boolean {
  return PUBLIC_AUTH_REDIRECT_PATHS.has(pathname);
}

export function shouldRedirectFromVerifyEmail(params: {
  signedIn: boolean;
  emailVerified: boolean;
  hasTokenParam: boolean;
  isEmailChangeFlow: boolean;
}): boolean {
  return (
    params.signedIn &&
    params.emailVerified &&
    !params.hasTokenParam &&
    !params.isEmailChangeFlow
  );
}

export function shouldRedirectFromResetPassword(params: {
  signedIn: boolean;
  hasTokenParam: boolean;
  isExpiredFlag: boolean;
}): boolean {
  return params.signedIn && !params.hasTokenParam && !params.isExpiredFlag;
}

export function resolveSafeReturnPath(
  rawFrom: unknown,
  fallback = '/account'
): string {
  if (typeof rawFrom !== 'string') return fallback;
  const trimmed = rawFrom.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) {
    return fallback;
  }
  const pathOnly = trimmed.split('?')[0]?.split('#')[0] ?? trimmed;
  if (
    NON_RETURNABLE_AUTH_PREFIXES.some(
      (prefix) => pathOnly === prefix || pathOnly.startsWith(`${prefix}/`)
    )
  ) {
    return fallback;
  }
  return trimmed;
}

export function extractRawReturnPath(location: {
  state?: unknown;
  search?: string;
}): string | undefined {
  const stateFrom = (location.state as { from?: unknown } | null)?.from;
  if (typeof stateFrom === 'string' && stateFrom.trim()) {
    return stateFrom.trim();
  }
  if (location.search) {
    const queryFrom = new URLSearchParams(location.search).get('from');
    if (queryFrom && queryFrom.trim()) {
      return queryFrom.trim();
    }
  }
  return undefined;
}

export function extractSafeReturnPath(
  location: { state?: unknown; search?: string },
  fallback = '/account'
): string {
  return resolveSafeReturnPath(extractRawReturnPath(location), fallback);
}

export function isServerOAuthNavigationPath(path: string): boolean {
  return path === '/oauth/authorize' || path.startsWith('/oauth/authorize?');
}

export function shouldBypassAutoRedirectOnSignIn(location: {
  pathname: string;
  search?: string;
}): boolean {
  if (location.pathname !== '/signin' || !location.search) {
    return false;
  }
  return new URLSearchParams(location.search).get('prompt') === 'login';
}

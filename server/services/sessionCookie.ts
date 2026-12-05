import type { CookieOptions, Request, Response } from 'express';
import type { ServerConfig } from '../config.ts';

function isHttpsRequest(req: Request): boolean {
  if (req.secure) return true;
  const protoHeader = (req.header('x-forwarded-proto') || '')
    .split(',')[0]
    ?.trim()
    .toLowerCase();
  return protoHeader === 'https';
}

function buildCookieOptions(
  req: Request,
  config: ServerConfig,
  maxAgeMs?: number
): CookieOptions {
  const useNone = config.cookieSameSite === 'none';
  const secure = useNone || config.isProduction || isHttpsRequest(req);

  return {
    httpOnly: true,
    path: '/',
    sameSite: useNone ? 'none' : 'lax',
    secure,
    ...(maxAgeMs !== undefined ? { maxAge: maxAgeMs } : {}),
  };
}

function appendPartitionedIfNeeded(res: Response, cookieName: string, partitioned: boolean): void {
  if (!partitioned) return;
  const existing = res.getHeader('Set-Cookie');
  if (!existing) return;

  const list = Array.isArray(existing) ? existing.map(String) : [String(existing)];
  const updated = list.map((header) => {
    if (!header.startsWith(`${cookieName}=`)) return header;
    if (/;\s*Partitioned\b/i.test(header)) return header;
    return `${header}; Partitioned`;
  });
  res.setHeader('Set-Cookie', updated);
}

export function setNamedHttpOnlyCookie(
  req: Request,
  res: Response,
  config: ServerConfig,
  cookieName: string,
  value: string,
  maxAgeMs: number
): void {
  const options = buildCookieOptions(req, config, maxAgeMs);
  res.cookie(cookieName, value, options);
  appendPartitionedIfNeeded(res, cookieName, Boolean(options.secure && options.sameSite === 'none'));
}

export function clearNamedHttpOnlyCookie(
  req: Request,
  res: Response,
  config: ServerConfig,
  cookieName: string
): void {
  const options = buildCookieOptions(req, config);
  res.clearCookie(cookieName, options);
  appendPartitionedIfNeeded(res, cookieName, Boolean(options.secure && options.sameSite === 'none'));
}

export function setSessionCookie(
  req: Request,
  res: Response,
  config: ServerConfig,
  rawToken: string,
  maxAgeMs: number
): void {
  setNamedHttpOnlyCookie(req, res, config, config.sessionCookieName, rawToken, maxAgeMs);
}

export function clearSessionCookie(
  req: Request,
  res: Response,
  config: ServerConfig
): void {
  clearNamedHttpOnlyCookie(req, res, config, config.sessionCookieName);
}

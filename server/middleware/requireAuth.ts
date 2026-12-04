import type { NextFunction, Request, Response } from 'express';
import type { ServerConfig } from '../config.ts';
import { hmacSha256Hex } from '../services/cryptoService.ts';
import type { DatabaseService } from '../services/databaseService.ts';
import { isAllowedRequestOrigin } from './securityHeaders.ts';

export interface AuthenticatedSubject {
  uid: string;
  sessionId: string;
  email: string;
  opastarEmail: string;
  username: string;
  emailVerified: boolean;
  name: string;
  lastReauthAt: Date;
}

export function hashSessionToken(secret: string, rawToken: string): string {
  return hmacSha256Hex(secret, rawToken);
}

/**
 * Strict CSRF protection for cookie-authenticated state-changing requests.
 * If an `Origin` header is present, it MUST match an allowed origin (never bypassed by X-Requested-With).
 * Only when `Origin` is absent may `Referer` origin or `X-Requested-With` serve as fallback.
 */
export function validateCookieMutationCsrf(req: Request, config: ServerConfig): boolean {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return true;
  }

  const origin = req.header('origin')?.trim();
  if (origin) {
    return isAllowedRequestOrigin(origin, req, config);
  }

  const referer = req.header('referer')?.trim();
  if (referer) {
    try {
      const refererOrigin = new URL(referer).origin;
      return isAllowedRequestOrigin(refererOrigin, req, config);
    } catch {
      return false;
    }
  }

  return Boolean(req.header('x-requested-with')?.trim());
}

export function requireSessionAuth(
  config: ServerConfig,
  databaseService: DatabaseService,
  options?: { requireVerifiedEmail?: boolean; maxReauthAgeSeconds?: number }
): (req: Request, res: Response, next: NextFunction) => Promise<void> {
  const requireVerified = options?.requireVerifiedEmail ?? true;
  const maxReauthAgeMs =
    options?.maxReauthAgeSeconds !== undefined
      ? options.maxReauthAgeSeconds * 1000
      : null;

  return async (req, res, next) => {
    const requestId = String(res.locals.requestId ?? '');

    if (!databaseService.isConfigured()) {
      res.status(503).json({
        error: {
          code: 'SERVICE_UNAVAILABLE',
          message: 'PostgreSQL database is not configured in this environment.',
          requestId,
        },
      });
      return;
    }

    const cookies = (req.cookies ?? {}) as Record<string, unknown>;
    const cookieToken =
      typeof cookies[config.sessionCookieName] === 'string'
        ? String(cookies[config.sessionCookieName]).trim()
        : '';

    const authHeader = req.header('authorization') || '';
    const bearerMatch = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
    const bearerToken = bearerMatch?.[1]?.trim() || '';

    const rawToken = bearerToken || cookieToken;
    const authenticatedViaCookie = !bearerToken && Boolean(cookieToken);

    if (!rawToken) {
      res.status(401).json({
        error: {
          code: 'REAUTH_REQUIRED',
          message: 'Authentication required. Please sign in again.',
          requestId,
        },
      });
      return;
    }

    if (authenticatedViaCookie && !validateCookieMutationCsrf(req, config)) {
      res.status(403).json({
        error: {
          code: 'REAUTH_REQUIRED',
          message: 'Cross-site state change rejected.',
          requestId,
        },
      });
      return;
    }

    try {
      const prisma = databaseService.getClient();
      const tokenHash = hashSessionToken(config.sessionSecret, rawToken);
      const now = new Date();

      const session = await prisma.session.findUnique({
        where: { tokenHash },
        select: {
          id: true,
          revokedAt: true,
          expiresAt: true,
          lastReauthAt: true,
          user: {
            select: {
              id: true,
              opastarEmail: true,
              displayName: true,
              status: true,
              usernameRecord: {
                select: {
                  username: true,
                },
              },
              emails: {
                where: { isPrimary: true },
                take: 1,
                select: {
                  email: true,
                  verifiedAt: true,
                },
              },
            },
          },
        },
      });

      if (
        !session ||
        session.revokedAt !== null ||
        session.expiresAt <= now ||
        !session.user ||
        session.user.status !== 'active'
      ) {
        res.status(401).json({
          error: {
            code: 'REAUTH_REQUIRED',
            message: 'Your session is invalid or expired. Please sign in again.',
            requestId,
          },
        });
        return;
      }

      const primaryEmail = session.user.emails[0];
      const emailVerified = Boolean(primaryEmail?.verifiedAt);
      if (requireVerified && !emailVerified) {
        res.status(403).json({
          error: {
            code: 'REAUTH_REQUIRED',
            message: 'Please verify your recovery email address before continuing.',
            requestId,
          },
        });
        return;
      }

      if (
        maxReauthAgeMs !== null &&
        now.getTime() - session.lastReauthAt.getTime() > maxReauthAgeMs
      ) {
        res.status(403).json({
          error: {
            code: 'REAUTH_REQUIRED',
            message: 'Recent authentication is required for this security action.',
            requestId,
          },
        });
        return;
      }

      res.locals.authUser = {
        uid: session.user.id,
        sessionId: session.id,
        email: primaryEmail?.email ?? '',
        opastarEmail: session.user.opastarEmail,
        username: session.user.usernameRecord?.username ?? '',
        emailVerified,
        name: session.user.displayName,
        lastReauthAt: session.lastReauthAt,
      } satisfies AuthenticatedSubject;

      next();
    } catch (error) {
      console.error(
        '[auth] session lookup failed:',
        error instanceof Error ? error.message : 'Database error'
      );
      res.status(503).json({
        error: {
          code: 'SERVICE_UNAVAILABLE',
          message: 'Authentication database is temporarily unavailable.',
          requestId,
        },
      });
    }
  };
}

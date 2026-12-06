import type { NextFunction, Request, Response } from 'express';
import type { ServerConfig } from '../config.ts';
import type { DatabaseService } from '../services/databaseService.ts';
import { hashSessionToken, validateCookieMutationCsrf, type AuthenticatedSubject } from './requireAuth.ts';

export async function bootstrapDeveloperOwner(
  databaseService: DatabaseService,
  ownerUserId?: string
): Promise<boolean> {
  const configuredOwnerId = (ownerUserId ?? process.env.OPASTAR_OWNER_USER_ID)?.trim();
  if (!configuredOwnerId || !databaseService.isConfigured()) {
    return false;
  }

  const prisma = databaseService.getClient();
  try {
    const user = await prisma.user.findUnique({
      where: { id: configuredOwnerId },
      select: { id: true, status: true },
    });

    if (!user || user.status !== 'active') {
      return false;
    }

    await prisma.developerOwner.upsert({
      where: { userId: user.id },
      create: {
        userId: user.id,
        grantedBy: 'SYSTEM_BOOTSTRAP',
        notes: 'Initial Opastar Owner bootstrap',
      },
      update: {},
    });
    return true;
  } catch (err) {
    console.error('[developer-console] Failed to bootstrap developer owner:', err);
    return false;
  }
}

export function requireDeveloperOwner(
  config: ServerConfig,
  databaseService: DatabaseService,
  options?: { maxReauthAgeSeconds?: number }
): (req: Request, res: Response, next: NextFunction) => Promise<void> {
  const maxReauthAgeMs =
    options?.maxReauthAgeSeconds !== undefined
      ? options.maxReauthAgeSeconds * 1000
      : null;

  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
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
          message: 'Authentication required. Please sign in with your Opastar Owner account.',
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
          userId: true,
          revokedAt: true,
          expiresAt: true,
          lastReauthAt: true,
          authMethods: true,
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
              mfaMethods: {
                where: { isEnabled: true },
                select: {
                  methodType: true,
                  isEnabled: true,
                },
              },
              developerOwner: {
                select: {
                  userId: true,
                  grantedAt: true,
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

      // Check primary email verification
      const primaryEmail = session.user.emails[0];
      const emailVerified = Boolean(primaryEmail?.verifiedAt);
      if (!emailVerified) {
        res.status(403).json({
          error: {
            code: 'EMAIL_VERIFICATION_REQUIRED',
            message: 'Owner access requires a verified primary email address.',
            requestId,
          },
        });
        return;
      }

      // MFA Requirement:
      // Must have active TOTP configured AND completed in current session
      const hasActiveTotp = session.user.mfaMethods.some(
        (m) => m.methodType === 'totp' && m.isEnabled
      );
      const sessionCompletedMfa = session.authMethods.some((m) =>
        ['totp', 'mfa', 'backup_code'].includes(m)
      );

      if (!hasActiveTotp || !sessionCompletedMfa) {
        res.status(403).json({
          error: {
            code: 'MFA_REQUIRED',
            message: 'Developer Console requires two-factor authentication (TOTP) to be active and verified in this session.',
            requestId,
          },
        });
        return;
      }

      // Check developer owner status or bootstrap if matches OPASTAR_OWNER_USER_ID
      const configuredOwnerId = process.env.OPASTAR_OWNER_USER_ID?.trim();
      let isOwner = Boolean(session.user.developerOwner);

      if (!isOwner && configuredOwnerId && configuredOwnerId === session.user.id) {
        await bootstrapDeveloperOwner(databaseService, session.user.id);
        isOwner = true;
      }

      if (!isOwner) {
        res.status(403).json({
          error: {
            code: 'FORBIDDEN',
            message: 'Access denied. The Developer Console is restricted exclusively to authorized Opastar Owners.',
            requestId,
          },
        });
        return;
      }

      // Re-authentication check for sensitive operations (900 seconds / 15 minutes)
      if (
        maxReauthAgeMs !== null &&
        now.getTime() - session.lastReauthAt.getTime() > maxReauthAgeMs
      ) {
        res.status(403).json({
          error: {
            code: 'REAUTH_REQUIRED',
            message: 'Recent authentication is required for this developer console operation. Please re-authenticate.',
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
        '[developer-auth] session/owner lookup failed:',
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

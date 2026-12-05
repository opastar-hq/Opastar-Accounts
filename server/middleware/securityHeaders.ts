import crypto from 'node:crypto';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import helmet from 'helmet';
import type { ServerConfig } from '../config.ts';

export function requestIdMiddleware(req: Request, res: Response, next: NextFunction): void {
  const incoming = req.header('x-request-id');
  const validIncoming =
    incoming && /^[a-zA-Z0-9_-]{8,64}$/.test(incoming) ? incoming : null;
  const requestId = validIncoming ?? crypto.randomUUID();

  res.locals.requestId = requestId;
  res.setHeader('x-request-id', requestId);
  next();
}

/**
 * Configures Helmet security headers while omitting X-Frame-Options so iframe
 * preview embedding remains functional, plus strict no-store cache headers on /api/*.
 */
export function securityHeadersMiddleware(config: ServerConfig): RequestHandler {
  const helmetMiddleware = helmet({
    contentSecurityPolicy: false,
    xFrameOptions: false,
    crossOriginEmbedderPolicy: false,
    hsts: config.isProduction
      ? { maxAge: 31_536_000, includeSubDomains: true }
      : false,
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  });

  return (req, res, next) => {
    helmetMiddleware(req, res, (err) => {
      if (err) {
        next(err);
        return;
      }

      res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');

      if (req.path.startsWith('/api/')) {
        res.setHeader('Cache-Control', 'no-store, max-age=0');
        res.setHeader('Pragma', 'no-cache');
      }

      next();
    });
  };
}

export function isAllowedRequestOrigin(origin: string, req: Request, config: ServerConfig): boolean {
  try {
    const parsedOrigin = new URL(origin);
    const rawHost = req.header('x-forwarded-host') || req.header('host') || '';
    const requestHost = rawHost.split(',')[0]?.trim().toLowerCase();
    if (requestHost && parsedOrigin.host.toLowerCase() === requestHost) {
      return true;
    }
  } catch {
    return false;
  }

  if (config.allowedOrigins.includes(origin)) {
    return true;
  }

  if (
    !config.isProduction &&
    /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)
  ) {
    return true;
  }

  return false;
}

/**
 * Validates cross-origin API requests using an explicit origin allowlist (never wildcard `*`),
 * supports credentialed httpOnly session cookies, and validates JSON content types.
 */
export function apiOriginMiddleware(
  config: ServerConfig
): (req: Request, res: Response, next: NextFunction) => void {
  return (req, res, next) => {
    const origin = req.header('origin');
    if (origin) {
      if (!isAllowedRequestOrigin(origin, req, config)) {
        res.status(403).json({
          error: {
            code: 'INVALID_CREDENTIALS',
            message: 'Origin is not permitted for this API endpoint.',
            requestId: String(res.locals.requestId ?? ''),
          },
        });
        return;
      }

      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, PUT, DELETE, OPTIONS');
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Authorization, Content-Type, X-Request-Id, X-Requested-With'
      );
    }

    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }

    if (
      (req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH') &&
      req.headers['content-length'] !== '0'
    ) {
      const contentType = (req.header('content-type') || '').toLowerCase();
      const isOAuthFormRoute =
        req.path === '/token' ||
        req.path === '/revoke' ||
        req.originalUrl.startsWith('/oauth/');
      const isJson = contentType.includes('application/json');
      const isFormUrlEncoded = contentType.includes('application/x-www-form-urlencoded');

      if (contentType && !isJson && !(isOAuthFormRoute && isFormUrlEncoded)) {
        res.status(415).json({
          error: {
            code: 'INVALID_CREDENTIALS',
            message: isOAuthFormRoute
              ? 'Unsupported Content-Type. Expected application/x-www-form-urlencoded or application/json.'
              : 'Unsupported Content-Type. Expected application/json.',
            requestId: String(res.locals.requestId ?? ''),
          },
        });
        return;
      }
    }

    next();
  };
}

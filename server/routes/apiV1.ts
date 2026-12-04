import express, { type Request, type Response, type Router } from 'express';
import type { ServerConfig } from '../config.ts';
import {
  createRateLimiter,
  extractClientIp,
  type RateLimitStore,
} from '../middleware/rateLimit.ts';
import {
  requireSessionAuth,
  type AuthenticatedSubject,
} from '../middleware/requireAuth.ts';
import type { UserDirectoryPort } from '../ports/userDirectory.ts';
import type { DatabaseService } from '../services/databaseService.ts';
import {
  EmailService,
  type SecurityAlertEventType,
} from '../services/emailService.ts';
import { OtpSecurityStore } from '../services/otpStore.ts';

const ALLOWED_SECURITY_EVENTS = new Set<SecurityAlertEventType>([
  'new_signin',
  'password_changed',
  'email_change_requested',
  'session_revoked',
]);

function sendSuccess<T>(res: Response, status: number, data: T): void {
  res.status(status).json({
    data,
    meta: {
      requestId: String(res.locals.requestId ?? ''),
      timestamp: new Date().toISOString(),
      apiVersion: 'v1',
    },
  });
}

function sendError(
  res: Response,
  status: number,
  code: string,
  message: string,
  retryAfterSeconds?: number
): void {
  res.status(status).json({
    error: {
      code,
      message,
      requestId: String(res.locals.requestId ?? ''),
      ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
    },
  });
}

function summarizeUserAgent(req: Request, clientDeviceHint?: unknown): string {
  if (typeof clientDeviceHint === 'string' && clientDeviceHint.trim()) {
    return clientDeviceHint.trim().slice(0, 120);
  }
  const ua = (req.header('user-agent') || '').trim();
  if (!ua) return 'Web browser session';

  const browser = ua.includes('Edg/')
    ? 'Microsoft Edge'
    : ua.includes('Firefox/')
      ? 'Firefox'
      : ua.includes('Chrome/') && !ua.includes('Edg/')
        ? 'Chrome'
        : ua.includes('Safari/') && !ua.includes('Chrome/')
          ? 'Safari'
          : 'Browser';

  const os = ua.includes('Android')
    ? 'Android'
    : ua.includes('iPhone') || ua.includes('iPad')
      ? 'iOS'
      : ua.includes('Windows')
        ? 'Windows'
        : ua.includes('Mac OS')
          ? 'macOS'
          : ua.includes('Linux')
            ? 'Linux'
            : 'Web';

  return `${browser} on ${os}`;
}

export function createApiV1Router(deps: {
  config: ServerConfig;
  databaseService: DatabaseService;
  emailService: EmailService;
  otpStore: OtpSecurityStore;
  rateLimitStore?: RateLimitStore;
  userDirectory: UserDirectoryPort;
}): Router {
  const router = express.Router();
  const { config, databaseService, emailService, otpStore, rateLimitStore, userDirectory } = deps;

  const verifyAuthenticated = requireSessionAuth(config, databaseService, {
    requireVerifiedEmail: false,
  });
  const verifyVerifiedUser = requireSessionAuth(config, databaseService, {
    requireVerifiedEmail: true,
  });

  const resolveLimiter = createRateLimiter({
    bucket: 'auth_resolve',
    maxRequests: 20,
    windowSeconds: 900,
    keyResolver: (req) => extractClientIp(req),
    store: rateLimitStore,
  });

  const recoveryLimiter = createRateLimiter({
    bucket: 'recovery_username',
    maxRequests: 3,
    windowSeconds: 900,
    keyResolver: (req) => {
      const email =
        req.body && typeof req.body === 'object' && 'recoveryEmail' in req.body
          ? String((req.body as { recoveryEmail?: unknown }).recoveryEmail ?? '')
              .trim()
              .toLowerCase()
              .slice(0, 254)
          : '';
      return `${extractClientIp(req)}:${email || 'none'}`;
    },
    store: rateLimitStore,
  });

  const otpSendLimiter = createRateLimiter({
    bucket: 'verification_email_otp_send',
    maxRequests: 5,
    windowSeconds: 900,
    keyResolver: (req, res) => {
      const authUser = res.locals.authUser as AuthenticatedSubject | undefined;
      return authUser?.uid || extractClientIp(req);
    },
    store: rateLimitStore,
  });

  const otpVerifyLimiter = createRateLimiter({
    bucket: 'verification_email_otp_verify',
    maxRequests: 10,
    windowSeconds: 900,
    keyResolver: (req, res) => {
      const authUser = res.locals.authUser as AuthenticatedSubject | undefined;
      return authUser?.uid || extractClientIp(req);
    },
    store: rateLimitStore,
  });

  const securityAlertLimiter = createRateLimiter({
    bucket: 'security_alert',
    maxRequests: 20,
    windowSeconds: 900,
    keyResolver: (req, res) => {
      const authUser = res.locals.authUser as AuthenticatedSubject | undefined;
      return authUser?.uid || extractClientIp(req);
    },
    store: rateLimitStore,
  });

  router.get('/health', async (_req, res) => {
    const dbHealth = await databaseService.checkHealth();
    const status =
      dbHealth.configured && !dbHealth.connected ? 'degraded' : 'ok';

    sendSuccess(res, 200, {
      status,
      provider: 'opastar-postgresql-express',
      capabilities: {
        databaseConfigured: dbHealth.configured,
        databaseConnected: dbHealth.connected,
        emailDeliveryConfigured: emailService.isConfigured(),
        emailTransport: emailService.getTransportName(),
        usernameResolutionConfigured: userDirectory.isReady(),
      },
      ...(dbHealth.latencyMs !== undefined ? { databaseLatencyMs: dbHealth.latencyMs } : {}),
    });
  });

  router.post('/auth/resolve-identifier', resolveLimiter, async (req, res) => {
    const rawIdentifier =
      req.body && typeof req.body === 'object' && 'identifier' in req.body
        ? (req.body as { identifier?: unknown }).identifier
        : undefined;

    if (typeof rawIdentifier !== 'string') {
      sendError(res, 400, 'INVALID_CREDENTIALS', 'Enter a valid email or username.');
      return;
    }

    const trimmed = rawIdentifier.trim();
    if (trimmed.length < 3 || trimmed.length > 254) {
      sendError(res, 400, 'INVALID_CREDENTIALS', 'Enter a valid email or username.');
      return;
    }

    if (!userDirectory.isReady()) {
      sendError(
        res,
        503,
        'SERVICE_UNAVAILABLE',
        'PostgreSQL database is not configured in this environment yet.'
      );
      return;
    }

    // Non-enumerating response: format validated; existence is never leaked prior to authentication
    sendSuccess(res, 200, {
      exists: true,
      requiresEmailChallenge: false,
    });
  });

  router.post('/recovery/username', recoveryLimiter, async (req, res) => {
    const rawEmail =
      req.body && typeof req.body === 'object' && 'recoveryEmail' in req.body
        ? (req.body as { recoveryEmail?: unknown }).recoveryEmail
        : undefined;

    if (
      typeof rawEmail !== 'string' ||
      rawEmail.trim().length < 5 ||
      rawEmail.trim().length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail.trim())
    ) {
      sendError(res, 400, 'INVALID_CREDENTIALS', 'Enter a valid recovery email address.');
      return;
    }

    if (!userDirectory.isReady() || !emailService.isConfigured()) {
      sendError(
        res,
        503,
        'SERVICE_UNAVAILABLE',
        'Account recovery requires PostgreSQL and Resend configuration.'
      );
      return;
    }

    sendSuccess(res, 202, {
      accepted: true,
    });
  });

  router.post(
    '/auth/security-alert',
    verifyVerifiedUser,
    securityAlertLimiter,
    async (req, res) => {
      const authUser = res.locals.authUser as AuthenticatedSubject;
      const body =
        req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
      const eventTypeRaw = typeof body.eventType === 'string' ? body.eventType.trim() : '';

      if (!ALLOWED_SECURITY_EVENTS.has(eventTypeRaw as SecurityAlertEventType)) {
        sendError(res, 400, 'INVALID_CREDENTIALS', 'Unsupported security event type.');
        return;
      }

      if (!emailService.isConfigured()) {
        sendSuccess(res, 200, {
          delivered: false,
          reason: 'email_not_configured',
        });
        return;
      }

      const result = await emailService.sendSecurityAlertEmail({
        toEmail: authUser.email,
        displayName: authUser.name,
        eventType: eventTypeRaw as SecurityAlertEventType,
        deviceSummary: summarizeUserAgent(req, body.deviceSummary),
        occurredAtIso: new Date().toISOString(),
      });

      if (!result.sent) {
        sendError(
          res,
          503,
          'SERVICE_UNAVAILABLE',
          'Security notification could not be dispatched right now.'
        );
        return;
      }

      sendSuccess(res, 200, {
        delivered: true,
        provider: 'resend',
      });
    }
  );

  router.post(
    '/verification/email-otp/send',
    verifyAuthenticated,
    otpSendLimiter,
    async (req, res) => {
      const authUser = res.locals.authUser as AuthenticatedSubject;
      if (!authUser.email) {
        sendError(
          res,
          400,
          'INVALID_CREDENTIALS',
          'No target recovery email address is associated with this session.'
        );
        return;
      }

      if (!emailService.isConfigured()) {
        sendError(
          res,
          503,
          'SERVICE_UNAVAILABLE',
          'Transactional email delivery is not configured yet. Configure RESEND_API_KEY on the server.'
        );
        return;
      }

      const issued = await otpStore.issueCode(authUser.uid, 'email_verification', authUser.email);
      if (issued.ok === false) {
        res.setHeader('Retry-After', String(issued.retryAfterSeconds));
        sendError(
          res,
          429,
          'RATE_LIMITED',
          `Please wait ${issued.retryAfterSeconds}s before requesting another code.`,
          issued.retryAfterSeconds
        );
        return;
      }

      const delivery = await emailService.sendVerificationOtpEmail({
        toEmail: authUser.email,
        displayName: authUser.name,
        code: issued.code,
        expiresInMinutes: Math.max(1, Math.round(issued.expiresInSeconds / 60)),
      });

      if (!delivery.sent) {
        sendError(
          res,
          503,
          'SERVICE_UNAVAILABLE',
          'Unable to deliver verification email right now. Please try again shortly.'
        );
        return;
      }

      sendSuccess(res, 200, {
        sent: true,
        expiresInSeconds: issued.expiresInSeconds,
      });
    }
  );

  router.post(
    '/verification/email-otp/verify',
    verifyAuthenticated,
    otpVerifyLimiter,
    async (req, res) => {
      const authUser = res.locals.authUser as AuthenticatedSubject;
      const body =
        req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
      const code = typeof body.code === 'string' ? body.code.trim() : '';

      if (!/^\d{6}$/.test(code)) {
        sendError(res, 400, 'INVALID_CODE', 'Enter a valid 6-digit verification code.');
        return;
      }

      const result = await otpStore.verifyCode(
        authUser.uid,
        'email_verification',
        authUser.email,
        code
      );

      if (result.ok === false) {
        if (result.reason === 'expired' || result.reason === 'missing') {
          sendError(
            res,
            400,
            'EXPIRED_TOKEN',
            'Your verification code has expired or was not found. Request a new code.'
          );
          return;
        }
        if (result.reason === 'attempts_exceeded') {
          sendError(
            res,
            429,
            'RATE_LIMITED',
            'Too many incorrect attempts. Please request a new verification code.',
            60
          );
          return;
        }
        sendError(res, 400, 'INVALID_CODE', 'The verification code is incorrect.');
        return;
      }

      sendSuccess(res, 200, {
        verified: true,
      });
    }
  );

  router.use((_req, res) => {
    if (!databaseService.isConfigured()) {
      sendError(
        res,
        503,
        'SERVICE_UNAVAILABLE',
        'PostgreSQL backend service is awaiting configuration or Phase 3 endpoint activation.'
      );
      return;
    }
    sendError(res, 404, 'SERVICE_UNAVAILABLE', 'API endpoint not implemented yet.');
  });

  return router;
}

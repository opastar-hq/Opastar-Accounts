import express, { type Request, type Response, type Router } from 'express';
import { validateRecoveryEmail } from '../../src/services/registrationValidation.ts';
import type { ServerConfig } from '../config.ts';
import {
  createRateLimiter,
  extractClientIp,
  formatRetryWait,
  MemoryRateLimitStore,
  type RateLimitStore,
} from '../middleware/rateLimit.ts';
import {
  requireSessionAuth,
  validateCookieMutationCsrf,
  type AuthenticatedSubject,
} from '../middleware/requireAuth.ts';
import type { UserDirectoryPort } from '../ports/userDirectory.ts';
import { AccountService } from '../services/accountService.ts';
import {
  AuthService,
  DomainServiceError,
  MFA_CHALLENGE_COOKIE_NAME,
} from '../services/authService.ts';
import type { DatabaseService } from '../services/databaseService.ts';
import {
  EmailService,
  type SecurityAlertEventType,
} from '../services/emailService.ts';
import { OtpSecurityStore } from '../services/otpStore.ts';
import {
  clearNamedHttpOnlyCookie,
  clearSessionCookie,
  setNamedHttpOnlyCookie,
  setSessionCookie,
} from '../services/sessionCookie.ts';
import { resolvePublicOriginFromRequest } from '../services/userMapper.ts';
import { DeveloperService } from '../services/developerService.ts';
import {
  buildOAuthRedirectUrl,
  OAuthProtocolError,
  OidcService,
} from '../services/oidcService.ts';
import { createDeveloperRouter } from './developer.ts';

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
  if (retryAfterSeconds !== undefined) {
    res.setHeader('Retry-After', String(retryAfterSeconds));
  }
  res.status(status).json({
    error: {
      code,
      message,
      requestId: String(res.locals.requestId ?? ''),
      ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
    },
  });
}

function handleRouteError(res: Response, error: unknown, contextLabel: string): void {
  if (error instanceof DomainServiceError) {
    sendError(
      res,
      error.status,
      error.code,
      error.message,
      error.retryAfterSeconds
    );
    return;
  }

  console.error(
    `[api:v1] ${contextLabel} error:`,
    error instanceof Error ? error.message : 'Unexpected server error'
  );
  sendError(
    res,
    500,
    'SERVICE_UNAVAILABLE',
    'An unexpected server error occurred. Please try again.'
  );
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
  oidcService?: OidcService;
}): Router {
  const router = express.Router();
  const { config, databaseService, emailService, otpStore, rateLimitStore, userDirectory } = deps;
  const activeRateLimitStore: RateLimitStore = rateLimitStore ?? new MemoryRateLimitStore();
  const RESEND_COOLDOWN_SECONDS = 60;

  const authService = new AuthService({
    config,
    databaseService,
    otpStore,
    userDirectory,
  });
  const accountService = new AccountService({
    config,
    databaseService,
  });
  const oidcService =
    deps.oidcService ??
    new OidcService(
      config,
      databaseService,
      new DeveloperService(databaseService, config.nodeEnv !== 'production')
    );

  const authorizeLimiter = createRateLimiter({
    bucket: 'oauth_authorize',
    maxRequests: 20,
    windowSeconds: 600,
    keyResolver: (req, res) => {
      const authUser = res.locals.authUser as AuthenticatedSubject | undefined;
      return authUser?.uid || extractClientIp(req);
    },
    store: rateLimitStore,
  });

  const verifyAuthenticated = requireSessionAuth(config, databaseService, {
    requireVerifiedEmail: false,
  });
  const verifyVerifiedUser = requireSessionAuth(config, databaseService, {
    requireVerifiedEmail: true,
  });
  const verifyRecentReauthUser = requireSessionAuth(config, databaseService, {
    requireVerifiedEmail: true,
    maxReauthAgeSeconds: 600,
  });

  const resolveLimiter = createRateLimiter({
    bucket: 'auth_resolve',
    maxRequests: 25,
    windowSeconds: 900,
    keyResolver: (req) => extractClientIp(req),
    store: rateLimitStore,
  });

  const usernameAvailLimiter = createRateLimiter({
    bucket: 'auth_username_availability',
    maxRequests: 40,
    windowSeconds: 300,
    keyResolver: (req) => extractClientIp(req),
    store: rateLimitStore,
  });

  const registerLimiter = createRateLimiter({
    bucket: 'auth_register',
    maxRequests: 8,
    windowSeconds: 900,
    keyResolver: (req) => extractClientIp(req),
    store: rateLimitStore,
  });

  const signInLimiter = createRateLimiter({
    bucket: 'auth_signin',
    maxRequests: 20,
    windowSeconds: 900,
    keyResolver: (req) => {
      const id =
        req.body && typeof req.body === 'object' && 'identifier' in req.body
          ? String((req.body as { identifier?: unknown }).identifier ?? '')
              .trim()
              .toLowerCase()
              .slice(0, 120)
          : '';
      return `${extractClientIp(req)}:${id || 'anon'}`;
    },
    store: rateLimitStore,
  });

  const recoveryLimiter = createRateLimiter({
    bucket: 'recovery_request',
    maxRequests: 5,
    windowSeconds: 900,
    keyResolver: (req) => {
      const body =
        req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
      const email = String(body.recoveryEmail ?? body.email ?? '')
        .trim()
        .toLowerCase()
        .slice(0, 254);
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

  // ---------------------------------------------------------------------------
  // Health
  // ---------------------------------------------------------------------------
  router.get('/health', async (_req, res) => {
    const dbHealth = await databaseService.checkHealth();
    const status = dbHealth.configured && !dbHealth.connected ? 'degraded' : 'ok';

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

  // ---------------------------------------------------------------------------
  // Public Authentication & Registration
  // ---------------------------------------------------------------------------
  router.get('/auth/username-availability', usernameAvailLimiter, async (req, res) => {
    try {
      const username = typeof req.query.username === 'string' ? req.query.username : '';
      const result = await authService.checkUsernameAvailability(username);
      sendSuccess(res, 200, result);
    } catch (error) {
      handleRouteError(res, error, 'username-availability');
    }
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

  router.post('/auth/register', registerLimiter, async (req, res) => {
    try {
      const registered = await authService.registerAccount(req.body, req);
      setSessionCookie(req, res, config, registered.rawSessionToken, registered.sessionMaxAgeMs);

      const publicOrigin = resolvePublicOriginFromRequest(req, config);
      const verificationUrl = `${publicOrigin}/verify-email?token=${encodeURIComponent(
        registered.verificationToken
      )}`;

      let emailSent = false;
      if (emailService.isConfigured()) {
        const delivery = await emailService.sendVerificationOtpEmail({
          toEmail: registered.email,
          displayName: registered.displayName,
          code: registered.verificationCode,
          expiresInMinutes: Math.max(1, Math.round(registered.otpExpiresInSeconds / 60)),
          verificationUrl,
        });
        emailSent = delivery.sent;
      }

      sendSuccess(res, 201, {
        email: registered.email,
        opastarEmail: registered.opastarEmail,
        emailSent,
      });
    } catch (error) {
      handleRouteError(res, error, 'auth-register');
    }
  });

  router.post('/auth/signin', signInLimiter, async (req, res) => {
    try {
      const body =
        req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
      const identifier = typeof body.identifier === 'string' ? body.identifier : '';
      const password = typeof body.password === 'string' ? body.password : '';
      const rememberDevice = Boolean(body.rememberDevice);

      const outcome = await authService.signInWithPassword(
        identifier,
        password,
        rememberDevice,
        req
      );

      if (outcome.mfaChallengeToken) {
        setNamedHttpOnlyCookie(
          req,
          res,
          config,
          MFA_CHALLENGE_COOKIE_NAME,
          outcome.mfaChallengeToken,
          5 * 60 * 1000
        );
      } else if (outcome.rawSessionToken && outcome.sessionMaxAgeMs) {
        setSessionCookie(
          req,
          res,
          config,
          outcome.rawSessionToken,
          outcome.sessionMaxAgeMs
        );
      }

      if (outcome.result.requiresEmailVerification && emailService.isConfigured()) {
        const issued = await otpStore.issueCode(
          outcome.userId,
          'email_verification',
          outcome.primaryEmail
        );
        if (issued.ok) {
          const linkToken = await authService.createVerificationLinkToken(
            outcome.userId,
            outcome.primaryEmail,
            'registration'
          );
          const publicOrigin = resolvePublicOriginFromRequest(req, config);
          await emailService.sendVerificationOtpEmail({
            toEmail: outcome.primaryEmail,
            displayName: outcome.displayName,
            code: issued.code,
            expiresInMinutes: Math.max(1, Math.round(issued.expiresInSeconds / 60)),
            verificationUrl: `${publicOrigin}/verify-email?token=${encodeURIComponent(linkToken)}`,
          });
        }
      }

      sendSuccess(res, 200, outcome.result);
    } catch (error) {
      handleRouteError(res, error, 'auth-signin');
    }
  });

  router.post('/auth/mfa/verify', signInLimiter, async (req, res) => {
    if (!validateCookieMutationCsrf(req, config)) {
      sendError(res, 403, 'REAUTH_REQUIRED', 'Cross-site state change rejected.');
      return;
    }

    try {
      const cookies = (req.cookies ?? {}) as Record<string, unknown>;
      const challengeToken =
        typeof cookies[MFA_CHALLENGE_COOKIE_NAME] === 'string'
          ? String(cookies[MFA_CHALLENGE_COOKIE_NAME]).trim()
          : '';

      if (!challengeToken) {
        sendError(
          res,
          401,
          'REAUTH_REQUIRED',
          'Your two-step verification session expired. Please sign in again.'
        );
        return;
      }

      const body =
        req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
      const code = typeof body.code === 'string' ? body.code : '';
      const useBackupCode = Boolean(body.useBackupCode);

      const verified = await authService.completeMfaChallenge({
        challengeToken,
        code,
        useBackupCode,
        req,
      });

      clearNamedHttpOnlyCookie(req, res, config, MFA_CHALLENGE_COOKIE_NAME);
      setSessionCookie(req, res, config, verified.rawSessionToken, verified.sessionMaxAgeMs);

      sendSuccess(res, 200, { user: verified.user });
    } catch (error) {
      handleRouteError(res, error, 'auth-mfa-verify');
    }
  });

  router.get('/auth/session', async (req, res) => {
    try {
      const { snapshot, user } = await authService.getSessionSnapshotWithProfile(req);
      sendSuccess(res, 200, { snapshot, ...(user ? { user } : {}) });
    } catch (error) {
      handleRouteError(res, error, 'auth-session');
    }
  });

  router.post('/auth/signout', async (req, res) => {
    if (!validateCookieMutationCsrf(req, config)) {
      sendError(res, 403, 'REAUTH_REQUIRED', 'Cross-site state change rejected.');
      return;
    }

    try {
      const cookies = (req.cookies ?? {}) as Record<string, unknown>;
      const rawToken =
        typeof cookies[config.sessionCookieName] === 'string'
          ? String(cookies[config.sessionCookieName]).trim()
          : '';
      await authService.signOutByRawToken(rawToken, req);
    } catch (error) {
      console.error(
        '[api:v1] signout warning:',
        error instanceof Error ? error.message : 'Signout error'
      );
    } finally {
      clearSessionCookie(req, res, config);
      clearNamedHttpOnlyCookie(req, res, config, MFA_CHALLENGE_COOKIE_NAME);
    }

    sendSuccess(res, 200, { signedOut: true });
  });

  router.post('/auth/reauthenticate', verifyAuthenticated, async (req, res) => {
    try {
      const authUser = res.locals.authUser as AuthenticatedSubject;
      const body =
        req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
      const currentPassword =
        typeof body.currentPassword === 'string' ? body.currentPassword : '';

      await authService.reauthenticate(authUser.uid, authUser.sessionId, currentPassword);
      sendSuccess(res, 200, { verified: true });
    } catch (error) {
      handleRouteError(res, error, 'auth-reauthenticate');
    }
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
        provider: emailService.getTransportName(),
      });
    }
  );

  // ---------------------------------------------------------------------------
  // Verification & Recovery
  // ---------------------------------------------------------------------------
  router.get('/verification/email/status', verifyAuthenticated, async (_req, res) => {
    try {
      const authUser = res.locals.authUser as AuthenticatedSubject;
      const status = await authService.getEmailVerificationStatus(authUser.uid);
      sendSuccess(res, 200, status);
    } catch (error) {
      handleRouteError(res, error, 'verification-email-status');
    }
  });

  router.post(
    '/verification/email-otp/send',
    verifyAuthenticated,
    otpSendLimiter,
    async (req, res) => {
      try {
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

        const issued = await otpStore.issueCode(
          authUser.uid,
          'email_verification',
          authUser.email
        );
        if (issued.ok === false) {
          sendError(
            res,
            429,
            'RATE_LIMITED',
            `Please wait ${formatRetryWait(issued.retryAfterSeconds)} before requesting another verification email.`,
            issued.retryAfterSeconds
          );
          return;
        }

        const linkToken = await authService.createVerificationLinkToken(
          authUser.uid,
          authUser.email,
          'registration'
        );
        const publicOrigin = resolvePublicOriginFromRequest(req, config);
        const verificationUrl = `${publicOrigin}/verify-email?token=${encodeURIComponent(linkToken)}`;

        const delivery = await emailService.sendVerificationOtpEmail({
          toEmail: authUser.email,
          displayName: authUser.name,
          code: issued.code,
          expiresInMinutes: Math.max(1, Math.round(issued.expiresInSeconds / 60)),
          verificationUrl,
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
      } catch (error) {
        handleRouteError(res, error, 'verification-email-otp-send');
      }
    }
  );

  router.post(
    '/verification/email-otp/verify',
    verifyAuthenticated,
    otpVerifyLimiter,
    async (req, res) => {
      try {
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

        const user = await authService.markPrimaryEmailVerified(authUser.uid, req);
        sendSuccess(res, 200, {
          verified: true,
          user,
        });
      } catch (error) {
        handleRouteError(res, error, 'verification-email-otp-verify');
      }
    }
  );

  router.post('/verification/email-link/confirm', otpVerifyLimiter, async (req, res) => {
    try {
      const body =
        req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
      const token = typeof body.token === 'string' ? body.token : '';
      const result = await authService.confirmEmailVerificationToken(token, req);
      const snapshot = await authService.getSessionSnapshot(req);
      const hasMatchingSession = Boolean(snapshot && snapshot.uid === result.user.id);

      sendSuccess(res, 200, {
        verified: true,
        hasSession: hasMatchingSession,
        purpose: result.purpose,
        ...(hasMatchingSession ? { user: result.user } : {}),
      });
    } catch (error) {
      handleRouteError(res, error, 'verification-email-link-confirm');
    }
  });

  router.post('/verification/email-change', verifyRecentReauthUser, otpSendLimiter, async (req, res) => {
    try {
      const authUser = res.locals.authUser as AuthenticatedSubject;
      const body =
        req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
      if (!emailService.isConfigured()) {
        sendError(
          res,
          503,
          'SERVICE_UNAVAILABLE',
          'Email delivery is not configured yet.'
        );
        return;
      }

      const rawNewEmail = typeof body.newEmail === 'string' ? body.newEmail : '';
      const emailCheck = validateRecoveryEmail(rawNewEmail);
      if (!emailCheck.valid || !emailCheck.normalized) {
        sendError(
          res,
          400,
          'INVALID_CREDENTIALS',
          emailCheck.error || 'Enter a valid email address.'
        );
        return;
      }

      const normalizedTarget = emailCheck.normalized.toLowerCase();
      if (!normalizedTarget.endsWith('@opastar.com')) {
        const emailChangeCooldown = await activeRateLimitStore.consume(
          `email_change_cooldown:${authUser.uid}:${normalizedTarget}`,
          1,
          RESEND_COOLDOWN_SECONDS
        );
        if (!emailChangeCooldown.allowed) {
          const waitSeconds = emailChangeCooldown.retryAfterSeconds ?? RESEND_COOLDOWN_SECONDS;
          sendError(
            res,
            429,
            'RATE_LIMITED',
            `Please wait ${formatRetryWait(waitSeconds)} before requesting another verification email.`,
            waitSeconds
          );
          return;
        }
      }

      const pending = await accountService.requestEmailChange(authUser.uid, normalizedTarget);
      const publicOrigin = resolvePublicOriginFromRequest(req, config);
      const verificationUrl = `${publicOrigin}/verify-email?token=${encodeURIComponent(
        pending.rawToken
      )}`;

      const delivery = await emailService.sendEmailChangeVerificationEmail({
        toEmail: pending.pendingEmail,
        displayName: pending.displayName,
        verificationUrl,
        expiresInMinutes: 30,
      });

      if (!delivery.sent) {
        sendError(
          res,
          503,
          'SERVICE_UNAVAILABLE',
          'Unable to send verification link to that email address right now.'
        );
        return;
      }

      // Security alert to existing recovery email
      void emailService.sendSecurityAlertEmail({
        toEmail: pending.currentEmail,
        displayName: pending.displayName,
        eventType: 'email_change_requested',
        deviceSummary: summarizeUserAgent(req),
        occurredAtIso: new Date().toISOString(),
      });

      sendSuccess(res, 200, { pendingEmail: pending.pendingEmail });
    } catch (error) {
      handleRouteError(res, error, 'verification-email-change');
    }
  });

  router.post('/verification/email-change/confirm', verifyVerifiedUser, async (req, res) => {
    try {
      const authUser = res.locals.authUser as AuthenticatedSubject;
      const body =
        req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
      const user = await accountService.confirmEmailChangeStatus(
        authUser.uid,
        body.expectedNewEmail
      );
      sendSuccess(res, 200, user);
    } catch (error) {
      handleRouteError(res, error, 'verification-email-change-confirm');
    }
  });

  router.post('/recovery/username', recoveryLimiter, async (req, res) => {
    try {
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
          'Account recovery requires PostgreSQL and email delivery configuration.'
        );
        return;
      }

      const normalizedEmail = rawEmail.trim().toLowerCase();
      const usernameCooldown = await activeRateLimitStore.consume(
        `username_recovery_cooldown:${extractClientIp(req)}:${normalizedEmail}`,
        1,
        RESEND_COOLDOWN_SECONDS
      );
      if (!usernameCooldown.allowed) {
        const waitSeconds = usernameCooldown.retryAfterSeconds ?? RESEND_COOLDOWN_SECONDS;
        sendError(
          res,
          429,
          'RATE_LIMITED',
          `Please wait ${formatRetryWait(waitSeconds)} before requesting another recovery email.`,
          waitSeconds
        );
        return;
      }

      const usernames = await userDirectory.findUsernamesByRecoveryEmail(normalizedEmail);
      if (usernames.length > 0) {
        const publicOrigin = resolvePublicOriginFromRequest(req, config);
        await emailService.sendUsernameRecoveryEmail({
          toEmail: normalizedEmail,
          usernames,
          signInUrl: `${publicOrigin}/signin`,
        });
      }

      // Always 202 non-enumerating
      sendSuccess(res, 202, {
        accepted: true,
      });
    } catch (error) {
      handleRouteError(res, error, 'recovery-username');
    }
  });

  router.post('/recovery/password-reset', recoveryLimiter, async (req, res) => {
    try {
      const body =
        req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
      const rawEmail = typeof body.email === 'string' ? body.email.trim() : '';

      if (rawEmail.length < 3 || rawEmail.length > 254 || !rawEmail.includes('@')) {
        sendError(res, 400, 'INVALID_CREDENTIALS', 'Enter a valid email address.');
        return;
      }

      if (!userDirectory.isReady() || !emailService.isConfigured()) {
        sendError(
          res,
          503,
          'SERVICE_UNAVAILABLE',
          'Password reset requires PostgreSQL and email delivery configuration.'
        );
        return;
      }

      const normalizedResetEmail = rawEmail.toLowerCase();
      const resetCooldown = await activeRateLimitStore.consume(
        `password_reset_cooldown:${extractClientIp(req)}:${normalizedResetEmail}`,
        1,
        RESEND_COOLDOWN_SECONDS
      );
      if (!resetCooldown.allowed) {
        const waitSeconds = resetCooldown.retryAfterSeconds ?? RESEND_COOLDOWN_SECONDS;
        sendError(
          res,
          429,
          'RATE_LIMITED',
          `Please wait ${formatRetryWait(waitSeconds)} before requesting another reset link.`,
          waitSeconds
        );
        return;
      }

      const challenge = await authService.createPasswordResetChallenge(rawEmail, req);
      if (challenge) {
        const publicOrigin = resolvePublicOriginFromRequest(req, config);
        const resetUrl = `${publicOrigin}/reset-password?token=${encodeURIComponent(
          challenge.rawToken
        )}`;
        await emailService.sendPasswordResetEmail({
          toEmail: challenge.toEmail,
          displayName: challenge.displayName,
          resetUrl,
          expiresInMinutes: 30,
        });
      }

      sendSuccess(res, 202, { accepted: true });
    } catch (error) {
      handleRouteError(res, error, 'recovery-password-reset');
    }
  });

  router.post('/recovery/password-reset/confirm', recoveryLimiter, async (req, res) => {
    try {
      const body =
        req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
      const token = typeof body.token === 'string' ? body.token : '';
      const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';

      const updated = await authService.confirmPasswordReset({
        token,
        newPassword,
        req,
      });

      clearSessionCookie(req, res, config);

      if (emailService.isConfigured() && updated.email) {
        void emailService.sendSecurityAlertEmail({
          toEmail: updated.email,
          displayName: updated.displayName,
          eventType: 'password_changed',
          deviceSummary: summarizeUserAgent(req),
          occurredAtIso: new Date().toISOString(),
        });
      }

      sendSuccess(res, 200, { reset: true });
    } catch (error) {
      handleRouteError(res, error, 'recovery-password-reset-confirm');
    }
  });

  // ---------------------------------------------------------------------------
  // Authenticated Account, Profile, Sessions, Security, Preferences & Privacy
  // ---------------------------------------------------------------------------
  router.get('/users/me', verifyVerifiedUser, async (_req, res) => {
    try {
      const authUser = res.locals.authUser as AuthenticatedSubject;
      const profile = await accountService.getProfile(authUser.uid);
      sendSuccess(res, 200, profile);
    } catch (error) {
      handleRouteError(res, error, 'users-me-get');
    }
  });

  router.patch('/users/me', verifyVerifiedUser, async (req, res) => {
    try {
      const authUser = res.locals.authUser as AuthenticatedSubject;
      const body =
        req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
      const profile = await accountService.updateProfile(
        authUser.uid,
        {
          displayName: body.displayName,
          avatarUrl: body.avatarUrl,
        },
        req
      );
      sendSuccess(res, 200, profile);
    } catch (error) {
      handleRouteError(res, error, 'users-me-patch');
    }
  });

  router.get('/sessions/current/status', verifyAuthenticated, async (_req, res) => {
    try {
      const authUser = res.locals.authUser as AuthenticatedSubject;
      const status = await authService.getCurrentSessionStatus(authUser.sessionId);
      sendSuccess(res, 200, { status });
    } catch (error) {
      handleRouteError(res, error, 'sessions-current-status');
    }
  });

  router.get('/devices', verifyVerifiedUser, async (_req, res) => {
    try {
      const authUser = res.locals.authUser as AuthenticatedSubject;
      const devices = await accountService.listDevices(authUser.uid, authUser.sessionId);
      sendSuccess(res, 200, devices);
    } catch (error) {
      handleRouteError(res, error, 'devices-list');
    }
  });

  router.delete('/sessions/:sessionId', verifyVerifiedUser, async (req, res) => {
    try {
      const authUser = res.locals.authUser as AuthenticatedSubject;
      const devices = await accountService.revokeDeviceSession(
        authUser.uid,
        req.params.sessionId,
        authUser.sessionId,
        req
      );
      sendSuccess(res, 200, devices);
    } catch (error) {
      handleRouteError(res, error, 'sessions-revoke-one');
    }
  });

  router.post('/sessions/revoke-others', verifyVerifiedUser, async (req, res) => {
    try {
      const authUser = res.locals.authUser as AuthenticatedSubject;
      const devices = await accountService.revokeOtherSessions(
        authUser.uid,
        authUser.sessionId,
        req
      );
      sendSuccess(res, 200, devices);
    } catch (error) {
      handleRouteError(res, error, 'sessions-revoke-others');
    }
  });

  router.get('/security', verifyVerifiedUser, async (_req, res) => {
    try {
      const authUser = res.locals.authUser as AuthenticatedSubject;
      const securityState = await accountService.getSecurityState(authUser.uid);
      sendSuccess(res, 200, securityState);
    } catch (error) {
      handleRouteError(res, error, 'security-get');
    }
  });

  router.post('/security/password', verifyRecentReauthUser, async (req, res) => {
    try {
      const authUser = res.locals.authUser as AuthenticatedSubject;
      const body =
        req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
      const securityState = await accountService.changePassword(
        authUser.uid,
        authUser.sessionId,
        body.newPassword,
        req
      );

      if (emailService.isConfigured() && authUser.email) {
        void emailService.sendSecurityAlertEmail({
          toEmail: authUser.email,
          displayName: authUser.name,
          eventType: 'password_changed',
          deviceSummary: summarizeUserAgent(req),
          occurredAtIso: new Date().toISOString(),
        });
      }

      sendSuccess(res, 200, securityState);
    } catch (error) {
      handleRouteError(res, error, 'security-password-change');
    }
  });

  router.post('/security/mfa/enroll', verifyVerifiedUser, async (_req, res) => {
    try {
      const authUser = res.locals.authUser as AuthenticatedSubject;
      const setup = await accountService.startMfaSetup(
        authUser.uid,
        authUser.opastarEmail || authUser.email
      );
      sendSuccess(res, 200, setup);
    } catch (error) {
      handleRouteError(res, error, 'security-mfa-enroll');
    }
  });

  router.post('/security/mfa/confirm', verifyVerifiedUser, async (req, res) => {
    try {
      const authUser = res.locals.authUser as AuthenticatedSubject;
      const body =
        req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
      const securityState = await accountService.confirmMfaSetup(authUser.uid, body.code, req);
      sendSuccess(res, 200, securityState);
    } catch (error) {
      handleRouteError(res, error, 'security-mfa-confirm');
    }
  });

  router.delete('/security/mfa', verifyRecentReauthUser, async (req, res) => {
    try {
      const authUser = res.locals.authUser as AuthenticatedSubject;
      const securityState = await accountService.disableMfa(authUser.uid, req);
      sendSuccess(res, 200, securityState);
    } catch (error) {
      handleRouteError(res, error, 'security-mfa-disable');
    }
  });

  router.post('/security/mfa/backup-codes', verifyVerifiedUser, async (req, res) => {
    try {
      const authUser = res.locals.authUser as AuthenticatedSubject;
      const securityState = await accountService.regenerateBackupCodes(authUser.uid, req);
      sendSuccess(res, 200, securityState);
    } catch (error) {
      handleRouteError(res, error, 'security-mfa-backup-codes');
    }
  });

  router.get('/users/me/preferences', verifyVerifiedUser, async (_req, res) => {
    try {
      const authUser = res.locals.authUser as AuthenticatedSubject;
      const prefs = await accountService.getPreferences(authUser.uid);
      sendSuccess(res, 200, prefs);
    } catch (error) {
      handleRouteError(res, error, 'preferences-get');
    }
  });

  router.patch('/users/me/preferences', verifyVerifiedUser, async (req, res) => {
    try {
      const authUser = res.locals.authUser as AuthenticatedSubject;
      const body =
        req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
      const prefs = await accountService.updatePreferences(authUser.uid, {
        productUpdates: body.productUpdates,
      });
      sendSuccess(res, 200, prefs);
    } catch (error) {
      handleRouteError(res, error, 'preferences-patch');
    }
  });

  router.get('/users/me/products', verifyVerifiedUser, async (_req, res) => {
    try {
      const authUser = res.locals.authUser as AuthenticatedSubject;
      const products = await accountService.listConnectedProducts(authUser.uid);
      sendSuccess(res, 200, products);
    } catch (error) {
      handleRouteError(res, error, 'products-list');
    }
  });

  router.delete('/users/me/products/:productId', verifyVerifiedUser, async (req, res) => {
    try {
      const authUser = res.locals.authUser as AuthenticatedSubject;
      const products = await accountService.setProductConnectionStatus(
        authUser.uid,
        req.params.productId,
        true,
        req
      );
      sendSuccess(res, 200, products);
    } catch (error) {
      handleRouteError(res, error, 'products-disconnect');
    }
  });

  router.post(
    '/users/me/products/:productId/reconnect',
    verifyVerifiedUser,
    async (req, res) => {
      try {
        const authUser = res.locals.authUser as AuthenticatedSubject;
        const products = await accountService.setProductConnectionStatus(
          authUser.uid,
          req.params.productId,
          false,
          req
        );
        sendSuccess(res, 200, products);
      } catch (error) {
        handleRouteError(res, error, 'products-reconnect');
      }
    }
  );

  router.get('/users/me/privacy', verifyVerifiedUser, async (_req, res) => {
    try {
      const authUser = res.locals.authUser as AuthenticatedSubject;
      const state = await accountService.getPrivacyState(authUser.uid);
      sendSuccess(res, 200, state);
    } catch (error) {
      handleRouteError(res, error, 'privacy-get');
    }
  });

  router.post('/users/me/privacy/export', verifyVerifiedUser, async (_req, res) => {
    try {
      const authUser = res.locals.authUser as AuthenticatedSubject;
      await accountService.requestDataExport(authUser.uid);
      const readyState = await accountService.markDataExportReady(authUser.uid);
      sendSuccess(res, 200, readyState);
    } catch (error) {
      handleRouteError(res, error, 'privacy-export-request');
    }
  });

  router.get('/users/me/privacy/export/status', verifyVerifiedUser, async (_req, res) => {
    try {
      const authUser = res.locals.authUser as AuthenticatedSubject;
      const state = await accountService.markDataExportReady(authUser.uid);
      sendSuccess(res, 200, state);
    } catch (error) {
      handleRouteError(res, error, 'privacy-export-status');
    }
  });

  router.get('/users/me/privacy/export/download', verifyVerifiedUser, async (_req, res) => {
    try {
      const authUser = res.locals.authUser as AuthenticatedSubject;
      const payload = await accountService.buildUserExportArchive(authUser.uid);
      sendSuccess(res, 200, { payload });
    } catch (error) {
      handleRouteError(res, error, 'privacy-export-download');
    }
  });

  router.post('/users/me/privacy/deletion', verifyRecentReauthUser, async (req, res) => {
    try {
      const authUser = res.locals.authUser as AuthenticatedSubject;
      const state = await accountService.scheduleAccountDeletion(authUser.uid, req);
      sendSuccess(res, 200, state);
    } catch (error) {
      handleRouteError(res, error, 'privacy-deletion-schedule');
    }
  });

  router.delete('/users/me/privacy/deletion', verifyVerifiedUser, async (req, res) => {
    try {
      const authUser = res.locals.authUser as AuthenticatedSubject;
      const state = await accountService.cancelAccountDeletion(authUser.uid, req);
      sendSuccess(res, 200, state);
    } catch (error) {
      handleRouteError(res, error, 'privacy-deletion-cancel');
    }
  });

  // ---------------------------------------------------------------------------
  // OAuth 2.0 / OIDC Authenticated Consent Flow
  // ---------------------------------------------------------------------------
  router.get('/auth/oauth/authorize/context', verifyVerifiedUser, async (req, res) => {
    try {
      const authUser = res.locals.authUser as AuthenticatedSubject;
      const validated = await oidcService.validateAuthorizeParams({
        clientId: req.query.client_id ?? req.query.clientId,
        redirectUri: req.query.redirect_uri ?? req.query.redirectUri,
        responseType: req.query.response_type ?? req.query.responseType,
        scope: req.query.scope,
        state: req.query.state,
        codeChallenge: req.query.code_challenge ?? req.query.codeChallenge,
        codeChallengeMethod:
          req.query.code_challenge_method ?? req.query.codeChallengeMethod,
        nonce: req.query.nonce,
        prompt: req.query.prompt,
      });

      const { accessBlocked, hasSufficientConsent } =
        await oidcService.checkUserAccessAndConsent({
          userId: authUser.uid,
          clientDbId: validated.client.id,
          requestedScopes: validated.scopes,
        });

      sendSuccess(res, 200, {
        client: {
          clientId: validated.client.clientId,
          name: validated.client.name,
          domain: validated.client.domain,
          href: validated.client.href,
          description: validated.client.description,
          isFirstParty: validated.client.isFirstParty,
          domainVerified: Boolean(validated.client.domainVerifiedAt),
        },
        scopes: validated.scopes,
        accessBlocked,
        hasSufficientConsent,
      });
    } catch (error) {
      if (error instanceof OAuthProtocolError) {
        sendError(
          res,
          error.status,
          error.status === 503 ? 'SERVICE_UNAVAILABLE' : 'INVALID_CREDENTIALS',
          error.message
        );
        return;
      }
      handleRouteError(res, error, 'oauth-authorize-context');
    }
  });

  router.post(
    '/auth/oauth/authorize',
    verifyVerifiedUser,
    authorizeLimiter,
    async (req, res) => {
      try {
        const authUser = res.locals.authUser as AuthenticatedSubject;
        const body =
          req.body && typeof req.body === 'object'
            ? (req.body as Record<string, unknown>)
            : {};

        const validated = await oidcService.validateAuthorizeParams({
          clientId: body.clientId ?? body.client_id,
          redirectUri: body.redirectUri ?? body.redirect_uri,
          responseType: body.responseType ?? body.response_type,
          scope: body.scope,
          state: body.state,
          codeChallenge: body.codeChallenge ?? body.code_challenge,
          codeChallengeMethod:
            body.codeChallengeMethod ?? body.code_challenge_method,
          nonce: body.nonce,
          prompt: body.prompt,
        });

        const decision = typeof body.decision === 'string' ? body.decision.trim() : '';
        if (decision === 'deny') {
          const redirectUrl = buildOAuthRedirectUrl(validated.redirectUri, {
            error: 'access_denied',
            error_description: 'The user denied the authorization request.',
            state: validated.state,
          });
          sendSuccess(res, 200, { redirectUrl });
          return;
        }

        if (decision !== 'allow') {
          sendError(
            res,
            400,
            'INVALID_CREDENTIALS',
            'Authorization decision must be "allow" or "deny".'
          );
          return;
        }

        const redirectUrl = await oidcService.issueAuthorizationCode({
          validated,
          userId: authUser.uid,
          sessionId: authUser.sessionId,
          grantConsent: true,
          req,
        });
        sendSuccess(res, 200, { redirectUrl });
      } catch (error) {
        if (error instanceof OAuthProtocolError) {
          if (error.canRedirectToClient && error.redirectUri && error.oauthError === 'access_denied') {
            sendSuccess(res, 200, {
              redirectUrl: buildOAuthRedirectUrl(error.redirectUri, {
                error: error.oauthError,
                error_description: error.message,
                state: error.state,
              }),
            });
            return;
          }
          sendError(
            res,
            error.status,
            error.status === 503 ? 'SERVICE_UNAVAILABLE' : 'INVALID_CREDENTIALS',
            error.message
          );
          return;
        }
        handleRouteError(res, error, 'oauth-authorize-decision');
      }
    }
  );

  // ---------------------------------------------------------------------------
  // Developer Console (Owner-Only)
  // ---------------------------------------------------------------------------
  router.use(
    '/developer',
    createDeveloperRouter({
      config,
      databaseService,
    })
  );

  // ---------------------------------------------------------------------------
  // 404 Fallback for remaining unimplemented future endpoints (e.g. WebAuthn/OIDC Phase 3C-3D)
  // ---------------------------------------------------------------------------
  router.use((_req, res) => {
    if (!databaseService.isConfigured()) {
      sendError(
        res,
        503,
        'SERVICE_UNAVAILABLE',
        'PostgreSQL backend service is awaiting configuration.'
      );
      return;
    }
    sendError(res, 404, 'SERVICE_UNAVAILABLE', 'API endpoint not implemented yet.');
  });

  return router;
}

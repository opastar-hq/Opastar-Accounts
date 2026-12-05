import cookieParser from 'cookie-parser';
import express, {
  type Express,
  type NextFunction,
  type Request,
  type Response,
} from 'express';
import { loadServerConfig, type ServerConfig } from './config.ts';
import {
  MemoryRateLimitStore,
  PostgresRateLimitStore,
  type RateLimitStore,
} from './middleware/rateLimit.ts';
import {
  apiOriginMiddleware,
  requestIdMiddleware,
  securityHeadersMiddleware,
} from './middleware/securityHeaders.ts';
import { PostgresUserDirectory, type UserDirectoryPort } from './ports/userDirectory.ts';
import { createApiV1Router } from './routes/apiV1.ts';
import { DatabaseService } from './services/databaseService.ts';
import { EmailService } from './services/emailService.ts';
import {
  InMemoryOtpChallengeBackend,
  OtpSecurityStore,
  PostgresOtpChallengeBackend,
} from './services/otpStore.ts';

export interface OpastarAppContext {
  app: Express;
  config: ServerConfig;
  databaseService: DatabaseService;
  emailService: EmailService;
  otpStore: OtpSecurityStore;
  rateLimitStore: RateLimitStore;
  userDirectory: UserDirectoryPort;
}

export function createOpastarApp(overrides?: {
  config?: ServerConfig;
  databaseService?: DatabaseService;
  emailService?: EmailService;
  otpStore?: OtpSecurityStore;
  rateLimitStore?: RateLimitStore;
  userDirectory?: UserDirectoryPort;
}): OpastarAppContext {
  const config = overrides?.config ?? loadServerConfig();
  const app = express();

  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(requestIdMiddleware);
  app.use(securityHeadersMiddleware(config));

  const databaseService = overrides?.databaseService ?? new DatabaseService(config.databaseUrl);
  const emailService = overrides?.emailService ?? new EmailService(config);
  const otpBackend = databaseService.isConfigured()
    ? new PostgresOtpChallengeBackend(databaseService)
    : new InMemoryOtpChallengeBackend();
  const otpStore = overrides?.otpStore ?? new OtpSecurityStore(config.otpHashSecret, otpBackend);
  const rateLimitStore =
    overrides?.rateLimitStore ??
    (databaseService.isConfigured()
      ? new PostgresRateLimitStore(databaseService)
      : new MemoryRateLimitStore());
  const userDirectory = overrides?.userDirectory ?? new PostgresUserDirectory(databaseService);

  app.use('/api/v1', apiOriginMiddleware(config));
  app.use('/api/v1', cookieParser());
  app.use('/api/v1', express.json({ limit: '64kb' }));
  app.use(
    '/api/v1',
    createApiV1Router({
      config,
      databaseService,
      emailService,
      otpStore,
      rateLimitStore,
      userDirectory,
    })
  );

  // Catch malformed JSON payloads on API routes cleanly without leaking stack traces
  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (req.path.startsWith('/api/')) {
      const requestId = String(res.locals.requestId ?? '');
      if (err instanceof SyntaxError) {
        res.status(400).json({
          error: {
            code: 'INVALID_CREDENTIALS',
            message: 'Malformed JSON request body.',
            requestId,
          },
        });
        return;
      }
      res.status(500).json({
        error: {
          code: 'SERVICE_UNAVAILABLE',
          message: 'An unexpected server error occurred.',
          requestId,
        },
      });
      return;
    }
    next(err);
  });

  return {
    app,
    config,
    databaseService,
    emailService,
    otpStore,
    rateLimitStore,
    userDirectory,
  };
}

let cachedServerlessApp: OpastarAppContext | null = null;

/**
 * Reuses a single Express + Prisma/pg pool instance across warm serverless invocations
 * while remaining completely portable to standalone Node.js servers.
 */
export function getSharedOpastarApp(): OpastarAppContext {
  if (!cachedServerlessApp) {
    cachedServerlessApp = createOpastarApp();
  }
  return cachedServerlessApp;
}

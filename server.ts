import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import express, { type NextFunction, type Request, type Response } from 'express';
import { loadServerConfig } from './server/config.ts';
import {
  MemoryRateLimitStore,
  PostgresRateLimitStore,
} from './server/middleware/rateLimit.ts';
import {
  apiOriginMiddleware,
  requestIdMiddleware,
  securityHeadersMiddleware,
} from './server/middleware/securityHeaders.ts';
import { PostgresUserDirectory } from './server/ports/userDirectory.ts';
import { createApiV1Router } from './server/routes/apiV1.ts';
import { DatabaseService } from './server/services/databaseService.ts';
import { EmailService } from './server/services/emailService.ts';
import {
  InMemoryOtpChallengeBackend,
  OtpSecurityStore,
  PostgresOtpChallengeBackend,
} from './server/services/otpStore.ts';

async function startServer(): Promise<void> {
  const config = loadServerConfig();
  const app = express();

  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(requestIdMiddleware);
  app.use(securityHeadersMiddleware(config));

  const databaseService = new DatabaseService(config.databaseUrl);
  const emailService = new EmailService(config);
  const otpBackend = databaseService.isConfigured()
    ? new PostgresOtpChallengeBackend(databaseService)
    : new InMemoryOtpChallengeBackend();
  const otpStore = new OtpSecurityStore(config.otpHashSecret, otpBackend);
  const rateLimitStore = databaseService.isConfigured()
    ? new PostgresRateLimitStore(databaseService)
    : new MemoryRateLimitStore();
  const userDirectory = new PostgresUserDirectory(databaseService);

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

  if (!config.isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    const indexPath = path.join(distDir, 'index.html');

    app.use(express.static(distDir, { index: false }));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      if (!fs.existsSync(indexPath)) {
        res.status(503).send('Production build not found. Run npm run build first.');
        return;
      }
      res.sendFile(indexPath);
    });
  }

  const server = app.listen(config.port, '0.0.0.0', () => {
    console.log(
      `[opastar-server] listening on http://0.0.0.0:${config.port} (${config.nodeEnv}, dbConfigured=${databaseService.isConfigured()})`
    );
  });

  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[opastar-server] received ${signal}, shutting down gracefully...`);

    server.close(async () => {
      try {
        await databaseService.disconnect();
      } catch (err) {
        console.error(
          '[opastar-server] error disconnecting database:',
          err instanceof Error ? err.message : String(err)
        );
      }
      process.exit(0);
    });

    setTimeout(() => {
      console.error('[opastar-server] forced shutdown after timeout');
      process.exit(1);
    }, 10_000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

startServer().catch((err) => {
  const message = err instanceof Error ? err.message : String(err);
  console.error('[opastar-server] failed to start:', message);
  process.exit(1);
});

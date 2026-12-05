import type { IncomingMessage, ServerResponse } from 'node:http';
import { getSharedOpastarApp } from '../server/app.ts';

function sendBootstrapFailure(res: ServerResponse, error: unknown): void {
  const rawMessage = error instanceof Error ? error.message : 'Server initialization failed.';
  const safeMessage = rawMessage.replace(/[a-z]+:\/\/[^\s]+/gi, '[redacted-url]');
  console.error('[opastar-vercel] bootstrap error:', safeMessage);

  if (!res.headersSent) {
    res.statusCode = 503;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store, max-age=0');
  }
  res.end(
    JSON.stringify({
      error: {
        code: 'SERVICE_UNAVAILABLE',
        message: safeMessage,
      },
    })
  );
}

/**
 * Vercel Serverless ESM adapter (.mts forces strict ESM mode so Prisma Client's
 * `import.meta.url` resolves cleanly) forwarding `/api/*` into the portable Express app.
 * Self-hosted deployments continue using `server.ts` directly with zero lock-in.
 */
export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  let app: ReturnType<typeof getSharedOpastarApp>['app'];
  try {
    app = getSharedOpastarApp().app;
  } catch (error) {
    sendBootstrapFailure(res, error);
    return;
  }

  await new Promise<void>((resolve) => {
    const done = () => {
      res.off('finish', done);
      res.off('close', done);
      resolve();
    };
    res.on('finish', done);
    res.on('close', done);
    app(req as Parameters<typeof app>[0], res as Parameters<typeof app>[1]);
    if (res.writableEnded) {
      done();
    }
  });
}

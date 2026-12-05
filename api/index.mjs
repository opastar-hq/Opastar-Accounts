/* global console */
import { createRequire } from 'node:module';

const requireFromHere = createRequire(import.meta.url);

let cachedServerModule = null;

function getServerApp() {
  if (!cachedServerModule) {
    // Static relative literal allows @vercel/nft to trace ./_app.cjs and its externals cleanly.
    cachedServerModule = requireFromHere('./_app.cjs');
  }
  return cachedServerModule.getSharedOpastarApp().app;
}

function sanitizeErrorText(text) {
  return String(text || 'Server initialization failed.').replace(
    /[a-z]+:\/\/[^\s]+/gi,
    '[redacted-url]'
  );
}

function sendBootstrapFailure(res, error) {
  const rawMessage = error instanceof Error ? error.message : 'Server initialization failed.';
  const safeMessage = sanitizeErrorText(rawMessage);
  const safeStack =
    error instanceof Error && error.stack ? sanitizeErrorText(error.stack) : undefined;
  console.error('[opastar-vercel] bootstrap error:', safeMessage, safeStack || '');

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
 * Vercel Serverless adapter forwarding `/api/*` into the portable Express app.
 * Uses only Node built-ins at top level so startup errors are always caught and logged cleanly.
 * Self-hosted deployments continue running `server.ts` directly with zero lock-in.
 */
export default async function handler(req, res) {
  let app;
  try {
    app = getServerApp();
  } catch (error) {
    sendBootstrapFailure(res, error);
    return;
  }

  await new Promise((resolve) => {
    const done = () => {
      res.off('finish', done);
      res.off('close', done);
      resolve();
    };
    res.on('finish', done);
    res.on('close', done);
    app(req, res);
    if (res.writableEnded) {
      done();
    }
  });
}

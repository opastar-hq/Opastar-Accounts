/* global console, process */
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const requireFromHere = createRequire(import.meta.url);

let cachedServerModule = null;

function resolveServerBundlePath() {
  const candidates = [
    path.resolve(currentDir, '..', 'dist-api', 'server.cjs'),
    path.join(process.cwd(), 'dist-api', 'server.cjs'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  throw new Error(
    `Server bundle not found (checked: ${candidates.join(', ')}). Ensure build:vercel ran during buildCommand.`
  );
}

function getServerApp() {
  if (!cachedServerModule) {
    const bundlePath = resolveServerBundlePath();
    cachedServerModule = requireFromHere(bundlePath);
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
 * Uses only Node built-in modules at top level so startup failures are caught and logged cleanly.
 * Self-hosted deployments continue using `server.ts` directly with zero lock-in.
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

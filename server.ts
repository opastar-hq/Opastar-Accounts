import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { createOpastarApp } from './server/app.ts';

async function startServer(): Promise<void> {
  const { app, config, databaseService } = createOpastarApp();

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
      if (
        req.path.startsWith('/api/') ||
        req.path.startsWith('/oauth/') ||
        req.path === '/.well-known/openid-configuration'
      ) {
        next();
        return;
      }
      if (!fs.existsSync(indexPath)) {
        res.status(503).send('Production build not found. Run npm run build first.');
        return;
      }
      if (
        req.path === '/account' ||
        req.path.startsWith('/account/') ||
        req.path === '/developer' ||
        req.path.startsWith('/developer/')
      ) {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
        res.setHeader('Pragma', 'no-cache');
        res.setHeader('Expires', '0');
      } else {
        res.setHeader('Cache-Control', 'no-cache');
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

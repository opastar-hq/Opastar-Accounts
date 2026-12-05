import type { IncomingMessage, ServerResponse } from 'node:http';
import { getSharedOpastarApp } from '../server/app.ts';

/**
 * Vercel Serverless adapter forwarding `/api/*` requests into the portable Express app.
 * Self-hosted deployments continue using `server.ts` directly with zero lock-in.
 */
export default function handler(req: IncomingMessage, res: ServerResponse): void {
  const { app } = getSharedOpastarApp();
  app(req as Parameters<typeof app>[0], res as Parameters<typeof app>[1]);
}

import express, { type Request, type Response, type Router } from 'express';
import type { ServerConfig } from '../config.ts';
import { requireDeveloperOwner } from '../middleware/requireDeveloperOwner.ts';
import type { AuthenticatedSubject } from '../middleware/requireAuth.ts';
import type { DatabaseService } from '../services/databaseService.ts';
import {
  DeveloperService,
  DeveloperServiceError,
} from '../services/developerService.ts';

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
  message: string
): void {
  res.status(status).json({
    error: {
      code,
      message,
      requestId: String(res.locals.requestId ?? ''),
    },
  });
}

function handleDeveloperError(res: Response, error: unknown, label: string): void {
  if (error instanceof DeveloperServiceError) {
    sendError(res, error.status, error.code, error.message);
    return;
  }

  console.error(
    `[developer-api] ${label} error:`,
    error instanceof Error ? error.message : 'Unexpected server error'
  );
  sendError(
    res,
    500,
    'SERVICE_UNAVAILABLE',
    'An unexpected server error occurred in the Developer Console.'
  );
}

function getAuditContext(req: Request, res: Response) {
  const authUser = res.locals.authUser as AuthenticatedSubject;
  const forwarded = req.header('x-forwarded-for');
  const ipAddress = (
    typeof forwarded === 'string' ? forwarded.split(',')[0].trim() : req.socket.remoteAddress
  ) || undefined;
  const userAgent = req.header('user-agent') || undefined;

  return {
    actorUserId: authUser.uid,
    ipAddress,
    userAgent,
  };
}

export function createDeveloperRouter(params: {
  config: ServerConfig;
  databaseService: DatabaseService;
}): Router {
  const router = express.Router();
  const developerService = new DeveloperService(
    params.databaseService,
    params.config.nodeEnv !== 'production'
  );

  // Read-level authorization (active TOTP, owner role, verified email)
  const requireOwner = requireDeveloperOwner(params.config, params.databaseService);

  // Sensitive write-level authorization (requires recent reauth within 15 minutes)
  const requireSensitiveOwner = requireDeveloperOwner(params.config, params.databaseService, {
    maxReauthAgeSeconds: 900,
  });

  // 1. Overview metrics & feed
  router.get('/overview', requireOwner, async (_req, res) => {
    try {
      const overview = await developerService.getOverview();
      sendSuccess(res, 200, overview);
    } catch (error) {
      handleDeveloperError(res, error, 'overview');
    }
  });

  // 2. List applications
  router.get('/apps', requireOwner, async (req, res) => {
    try {
      const search = typeof req.query.search === 'string' ? req.query.search : undefined;
      const clientType =
        req.query.clientType === 'public' || req.query.clientType === 'confidential'
          ? req.query.clientType
          : undefined;
      const status =
        req.query.status === 'active' || req.query.status === 'disabled' || req.query.status === 'coming_soon'
          ? req.query.status
          : undefined;

      const apps = await developerService.listApps({ search, clientType, status });
      sendSuccess(res, 200, apps);
    } catch (error) {
      handleDeveloperError(res, error, 'list-apps');
    }
  });

  // 3. Register application
  router.post('/apps', requireSensitiveOwner, async (req, res) => {
    try {
      const auditCtx = getAuditContext(req, res);
      const app = await developerService.createApp(req.body, auditCtx);
      sendSuccess(res, 201, app);
    } catch (error) {
      handleDeveloperError(res, error, 'create-app');
    }
  });

  // 4. Get single application details
  router.get('/apps/:clientId', requireOwner, async (req, res) => {
    try {
      const app = await developerService.getApp(req.params.clientId);
      sendSuccess(res, 200, app);
    } catch (error) {
      handleDeveloperError(res, error, 'get-app');
    }
  });

  // 5. Update application configuration
  router.patch('/apps/:clientId', requireSensitiveOwner, async (req, res) => {
    try {
      const auditCtx = getAuditContext(req, res);
      const updated = await developerService.updateApp(req.params.clientId, req.body, auditCtx);
      sendSuccess(res, 200, updated);
    } catch (error) {
      handleDeveloperError(res, error, 'update-app');
    }
  });

  // 5b. Permanently delete application
  router.delete('/apps/:clientId', requireSensitiveOwner, async (req, res) => {
    try {
      const auditCtx = getAuditContext(req, res);
      const result = await developerService.deleteApp(req.params.clientId, auditCtx);
      sendSuccess(res, 200, result);
    } catch (error) {
      handleDeveloperError(res, error, 'delete-app');
    }
  });

  // 5c. Verify domain via live .well-known file fetch
  router.post('/apps/:clientId/verify-domain', requireSensitiveOwner, async (req, res) => {
    try {
      const auditCtx = getAuditContext(req, res);
      const result = await developerService.verifyDomain(req.params.clientId, auditCtx);
      sendSuccess(res, 200, result);
    } catch (error) {
      handleDeveloperError(res, error, 'verify-domain');
    }
  });

  // 5d. Rotate domain verification token (resets verified state)
  router.post(
    '/apps/:clientId/domain-verification/rotate',
    requireSensitiveOwner,
    async (req, res) => {
      try {
        const auditCtx = getAuditContext(req, res);
        const app = await developerService.rotateDomainVerificationToken(
          req.params.clientId,
          auditCtx
        );
        sendSuccess(res, 200, app);
      } catch (error) {
        handleDeveloperError(res, error, 'rotate-domain-token');
      }
    }
  );

  // 6. Generate versioned credential
  router.post('/apps/:clientId/credentials', requireSensitiveOwner, async (req, res) => {
    try {
      const auditCtx = getAuditContext(req, res);
      const label = typeof req.body.label === 'string' ? req.body.label : undefined;
      const expiresInDays =
        typeof req.body.expiresInDays === 'number' ? req.body.expiresInDays : undefined;

      const result = await developerService.generateCredential(
        req.params.clientId,
        { label, expiresInDays },
        auditCtx
      );
      sendSuccess(res, 201, result);
    } catch (error) {
      handleDeveloperError(res, error, 'generate-credential');
    }
  });

  // 7. Revoke versioned credential
  router.post(
    '/apps/:clientId/credentials/:keyId/revoke',
    requireSensitiveOwner,
    async (req, res) => {
      try {
        const auditCtx = getAuditContext(req, res);
        const reason = typeof req.body.reason === 'string' ? req.body.reason : undefined;

        const result = await developerService.revokeCredential(
          req.params.clientId,
          req.params.keyId,
          { reason },
          auditCtx
        );
        sendSuccess(res, 200, result);
      } catch (error) {
        handleDeveloperError(res, error, 'revoke-credential');
      }
    }
  );

  // 8. Decommission legacy secret
  router.post(
    '/apps/:clientId/legacy-secret/decommission',
    requireSensitiveOwner,
    async (req, res) => {
      try {
        const auditCtx = getAuditContext(req, res);
        const result = await developerService.decommissionLegacySecret(
          req.params.clientId,
          auditCtx
        );
        sendSuccess(res, 200, result);
      } catch (error) {
        handleDeveloperError(res, error, 'decommission-legacy-secret');
      }
    }
  );

  // 9. Append-only developer audit logs
  router.get('/audit', requireOwner, async (req, res) => {
    try {
      const limit = req.query.limit ? parseInt(String(req.query.limit), 10) : undefined;
      const offset = req.query.offset ? parseInt(String(req.query.offset), 10) : undefined;
      const clientId = typeof req.query.clientId === 'string' ? req.query.clientId : undefined;

      const logs = await developerService.listAuditLogs({ limit, offset, clientId });
      sendSuccess(res, 200, logs);
    } catch (error) {
      handleDeveloperError(res, error, 'list-audit');
    }
  });

  return router;
}

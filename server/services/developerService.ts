import crypto from 'node:crypto';
import type { DatabaseService } from './databaseService.ts';
import { hashPasswordArgon2id, verifyPasswordArgon2id } from './cryptoService.ts';
import { validateExactRedirectUris } from './oauthClientSeed.ts';

export class DeveloperServiceError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string
  ) {
    super(message);
    this.name = 'DeveloperServiceError';
  }
}

export interface CreateAppInput {
  clientId: string;
  name: string;
  domain: string;
  href: string;
  description: string;
  clientType: 'public' | 'confidential';
  requirePkce?: boolean;
  redirectUris: string[];
  postLogoutRedirectUris?: string[];
  allowedScopes?: string[];
  status?: 'active' | 'disabled' | 'coming_soon';
  isFirstParty?: boolean;
}

export interface UpdateAppInput {
  name?: string;
  domain?: string;
  href?: string;
  description?: string;
  requirePkce?: boolean;
  redirectUris?: string[];
  postLogoutRedirectUris?: string[];
  allowedScopes?: string[];
  status?: 'active' | 'disabled' | 'coming_soon';
}

export interface AuditContext {
  actorUserId: string;
  ipAddress?: string;
  userAgent?: string;
}

export function validatePostLogoutRedirectUris(uris: readonly string[], allowLocalhost = false): void {
  for (const raw of uris) {
    if (raw.includes('*')) {
      throw new DeveloperServiceError(400, 'INVALID_INPUT', `Wildcard post-logout redirect URIs are forbidden: ${raw}`);
    }
    let parsed: URL;
    try {
      parsed = new URL(raw);
    } catch {
      throw new DeveloperServiceError(400, 'INVALID_INPUT', `Malformed post-logout redirect URI: ${raw}`);
    }
    if (parsed.hash) {
      throw new DeveloperServiceError(400, 'INVALID_INPUT', `Post-logout redirect URI must not contain URL fragments: ${raw}`);
    }
    const isLocalHttp =
      allowLocalhost &&
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
    if (parsed.protocol !== 'https:' && !isLocalHttp) {
      throw new DeveloperServiceError(400, 'INVALID_INPUT', `Post-logout redirect URI must use HTTPS: ${raw}`);
    }
  }
}

export class DeveloperService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly isDev = process.env.NODE_ENV !== 'production'
  ) {}

  private ensureDb(): void {
    if (!this.databaseService.isConfigured()) {
      throw new DeveloperServiceError(
        503,
        'SERVICE_UNAVAILABLE',
        'Database connection is not configured.'
      );
    }
  }

  async recordAudit(params: {
    actorUserId: string;
    action: string;
    targetClientId?: string;
    ipAddress?: string;
    userAgent?: string;
    details?: Record<string, unknown>;
  }): Promise<void> {
    this.ensureDb();
    const prisma = this.databaseService.getClient();
    try {
      await prisma.developerAuditLog.create({
        data: {
          actorUserId: params.actorUserId,
          action: params.action,
          targetClientId: params.targetClientId,
          ipAddress: params.ipAddress,
          userAgent: params.userAgent,
          details: params.details as any,
        },
      });
    } catch (err) {
      console.error('[developer-audit] Failed to write audit log:', err);
    }
  }

  async getOverview(): Promise<{
    stats: {
      totalApps: number;
      confidentialApps: number;
      publicApps: number;
      activeApps: number;
      disabledApps: number;
      comingSoonApps: number;
      pkceEnforcedApps: number;
      activeCredentialsCount: number;
    };
    recentAuditLogs: Array<{
      id: string;
      action: string;
      targetClientId: string | null;
      createdAt: string;
      actorName: string;
      actorEmail: string;
      ipAddress: string | null;
      details: unknown;
    }>;
  }> {
    this.ensureDb();
    const prisma = this.databaseService.getClient();

    const [clients, activeCredsCount, recentLogs] = await Promise.all([
      prisma.oAuthClient.findMany({
        select: {
          clientType: true,
          status: true,
          requirePkce: true,
        },
      }),
      prisma.oAuthClientCredential.count({
        where: {
          revokedAt: null,
          OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
        },
      }),
      prisma.developerAuditLog.findMany({
        take: 10,
        orderBy: { createdAt: 'desc' },
        include: {
          actor: {
            select: {
              displayName: true,
              opastarEmail: true,
            },
          },
        },
      }),
    ]);

    const stats = {
      totalApps: clients.length,
      confidentialApps: clients.filter((c) => c.clientType === 'confidential').length,
      publicApps: clients.filter((c) => c.clientType === 'public').length,
      activeApps: clients.filter((c) => c.status === 'active').length,
      disabledApps: clients.filter((c) => c.status === 'disabled').length,
      comingSoonApps: clients.filter((c) => c.status === 'coming_soon').length,
      pkceEnforcedApps: clients.filter((c) => c.requirePkce).length,
      activeCredentialsCount: activeCredsCount,
    };

    return {
      stats,
      recentAuditLogs: recentLogs.map((log) => ({
        id: log.id,
        action: log.action,
        targetClientId: log.targetClientId,
        createdAt: log.createdAt.toISOString(),
        actorName: log.actor.displayName,
        actorEmail: log.actor.opastarEmail,
        ipAddress: log.ipAddress,
        details: log.details,
      })),
    };
  }

  async listApps(filter?: {
    search?: string;
    clientType?: 'public' | 'confidential';
    status?: 'active' | 'disabled' | 'coming_soon';
  }) {
    this.ensureDb();
    const prisma = this.databaseService.getClient();

    const where: any = {};
    if (filter?.clientType) {
      where.clientType = filter.clientType;
    }
    if (filter?.status) {
      where.status = filter.status;
    }
    if (filter?.search) {
      const q = filter.search.trim();
      where.OR = [
        { clientId: { contains: q, mode: 'insensitive' } },
        { name: { contains: q, mode: 'insensitive' } },
        { domain: { contains: q, mode: 'insensitive' } },
      ];
    }

    const apps = await prisma.oAuthClient.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        clientId: true,
        clientType: true,
        name: true,
        domain: true,
        href: true,
        description: true,
        isFirstParty: true,
        requirePkce: true,
        redirectUris: true,
        postLogoutRedirectUris: true,
        allowedScopes: true,
        status: true,
        clientSecretHash: true,
        createdAt: true,
        updatedAt: true,
        credentials: {
          select: {
            id: true,
            keyId: true,
            label: true,
            createdAt: true,
            expiresAt: true,
            revokedAt: true,
          },
        },
      },
    });

    return apps.map((app) => {
      const activeCredentials = app.credentials.filter(
        (c) => !c.revokedAt && (!c.expiresAt || c.expiresAt > new Date())
      );
      return {
        id: app.id,
        clientId: app.clientId,
        clientType: app.clientType,
        name: app.name,
        domain: app.domain,
        href: app.href,
        description: app.description,
        isFirstParty: app.isFirstParty,
        requirePkce: app.requirePkce,
        redirectUris: app.redirectUris,
        postLogoutRedirectUris: app.postLogoutRedirectUris,
        allowedScopes: app.allowedScopes,
        status: app.status,
        hasLegacySecret: Boolean(app.clientSecretHash),
        activeCredentialsCount: activeCredentials.length,
        totalCredentialsCount: app.credentials.length,
        createdAt: app.createdAt.toISOString(),
        updatedAt: app.updatedAt.toISOString(),
      };
    });
  }

  async getApp(clientId: string) {
    this.ensureDb();
    const prisma = this.databaseService.getClient();

    const app = await prisma.oAuthClient.findUnique({
      where: { clientId },
      include: {
        credentials: {
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            keyId: true,
            label: true,
            createdAt: true,
            expiresAt: true,
            revokedAt: true,
            revokedReason: true,
          },
        },
      },
    });

    if (!app) {
      throw new DeveloperServiceError(404, 'APP_NOT_FOUND', `Application "${clientId}" not found.`);
    }

    return {
      id: app.id,
      clientId: app.clientId,
      clientType: app.clientType,
      name: app.name,
      domain: app.domain,
      href: app.href,
      description: app.description,
      isFirstParty: app.isFirstParty,
      requirePkce: app.requirePkce,
      redirectUris: app.redirectUris,
      postLogoutRedirectUris: app.postLogoutRedirectUris,
      allowedScopes: app.allowedScopes,
      status: app.status,
      hasLegacySecret: Boolean(app.clientSecretHash),
      credentials: app.credentials.map((c) => ({
        id: c.id,
        keyId: c.keyId,
        label: c.label,
        createdAt: c.createdAt.toISOString(),
        expiresAt: c.expiresAt?.toISOString() ?? null,
        revokedAt: c.revokedAt?.toISOString() ?? null,
        revokedReason: c.revokedReason,
        isRevoked: Boolean(c.revokedAt),
        isExpired: Boolean(c.expiresAt && c.expiresAt <= new Date()),
      })),
      createdAt: app.createdAt.toISOString(),
      updatedAt: app.updatedAt.toISOString(),
    };
  }

  async createApp(input: CreateAppInput, auditCtx: AuditContext) {
    this.ensureDb();
    const prisma = this.databaseService.getClient();

    const cleanClientId = input.clientId.trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9_-]{1,62}[a-z0-9]$/.test(cleanClientId)) {
      throw new DeveloperServiceError(
        400,
        'INVALID_INPUT',
        'Client ID must be 3-64 characters using only lowercase alphanumeric, hyphens, and underscores.'
      );
    }

    const cleanName = input.name.trim();
    if (!cleanName || cleanName.length > 120) {
      throw new DeveloperServiceError(400, 'INVALID_INPUT', 'Application name is required (max 120 characters).');
    }

    const cleanDomain = input.domain.trim().toLowerCase();
    if (!cleanDomain || cleanDomain.length > 120) {
      throw new DeveloperServiceError(400, 'INVALID_INPUT', 'Application domain is required.');
    }

    const cleanHref = input.href.trim();
    if (!cleanHref) {
      throw new DeveloperServiceError(400, 'INVALID_INPUT', 'Application homepage URL is required.');
    }

    const existing = await prisma.oAuthClient.findUnique({
      where: { clientId: cleanClientId },
      select: { id: true },
    });
    if (existing) {
      throw new DeveloperServiceError(409, 'CLIENT_ID_TAKEN', `Application with Client ID "${cleanClientId}" already exists.`);
    }

    // Validate Redirect URIs
    const redirectUris = (input.redirectUris ?? []).map((u) => u.trim()).filter(Boolean);
    try {
      validateExactRedirectUris(redirectUris, this.isDev);
    } catch (err) {
      throw new DeveloperServiceError(400, 'INVALID_INPUT', err instanceof Error ? err.message : 'Invalid redirect URIs.');
    }

    // Validate Post-logout Redirect URIs
    const postLogoutUris = (input.postLogoutRedirectUris ?? []).map((u) => u.trim()).filter(Boolean);
    validatePostLogoutRedirectUris(postLogoutUris, this.isDev);

    const clientType = input.clientType === 'public' ? 'public' : 'confidential';
    // Public clients MUST require PKCE
    const requirePkce = clientType === 'public' ? true : (input.requirePkce ?? true);

    const allowedScopes = input.allowedScopes && input.allowedScopes.length > 0
      ? Array.from(new Set(input.allowedScopes.map((s) => s.trim().toLowerCase())))
      : ['openid', 'profile', 'email', 'offline_access'];

    const status = input.status ?? 'active';
    const isFirstParty = input.isFirstParty ?? true;

    const newApp = await prisma.oAuthClient.create({
      data: {
        clientId: cleanClientId,
        clientType,
        name: cleanName,
        domain: cleanDomain,
        href: cleanHref,
        description: input.description?.trim() || '',
        isFirstParty,
        requirePkce,
        redirectUris,
        postLogoutRedirectUris: postLogoutUris,
        allowedScopes,
        status,
      },
    });

    await this.recordAudit({
      actorUserId: auditCtx.actorUserId,
      action: 'app.create',
      targetClientId: cleanClientId,
      ipAddress: auditCtx.ipAddress,
      userAgent: auditCtx.userAgent,
      details: {
        name: cleanName,
        clientType,
        requirePkce,
        redirectUris,
        allowedScopes,
        status,
      },
    });

    return this.getApp(newApp.clientId);
  }

  async updateApp(clientId: string, input: UpdateAppInput, auditCtx: AuditContext) {
    this.ensureDb();
    const prisma = this.databaseService.getClient();

    const existing = await prisma.oAuthClient.findUnique({
      where: { clientId },
    });
    if (!existing) {
      throw new DeveloperServiceError(404, 'APP_NOT_FOUND', `Application "${clientId}" not found.`);
    }

    const data: any = {};

    if (input.name !== undefined) {
      const cleanName = input.name.trim();
      if (!cleanName || cleanName.length > 120) {
        throw new DeveloperServiceError(400, 'INVALID_INPUT', 'Name must be between 1 and 120 characters.');
      }
      data.name = cleanName;
    }

    if (input.domain !== undefined) {
      const cleanDomain = input.domain.trim().toLowerCase();
      if (!cleanDomain || cleanDomain.length > 120) {
        throw new DeveloperServiceError(400, 'INVALID_INPUT', 'Domain must be between 1 and 120 characters.');
      }
      data.domain = cleanDomain;
    }

    if (input.href !== undefined) {
      const cleanHref = input.href.trim();
      if (!cleanHref) {
        throw new DeveloperServiceError(400, 'INVALID_INPUT', 'Homepage URL cannot be empty.');
      }
      data.href = cleanHref;
    }

    if (input.description !== undefined) {
      data.description = input.description.trim();
    }

    if (input.status !== undefined) {
      if (!['active', 'disabled', 'coming_soon'].includes(input.status)) {
        throw new DeveloperServiceError(400, 'INVALID_INPUT', 'Invalid status.');
      }
      data.status = input.status;
    }

    if (input.redirectUris !== undefined) {
      const uris = input.redirectUris.map((u) => u.trim()).filter(Boolean);
      try {
        validateExactRedirectUris(uris, this.isDev);
      } catch (err) {
        throw new DeveloperServiceError(400, 'INVALID_INPUT', err instanceof Error ? err.message : 'Invalid redirect URIs.');
      }
      data.redirectUris = uris;
    }

    if (input.postLogoutRedirectUris !== undefined) {
      const uris = input.postLogoutRedirectUris.map((u) => u.trim()).filter(Boolean);
      validatePostLogoutRedirectUris(uris, this.isDev);
      data.postLogoutRedirectUris = uris;
    }

    if (input.allowedScopes !== undefined) {
      const scopes = Array.from(new Set(input.allowedScopes.map((s) => s.trim().toLowerCase()))).filter(Boolean);
      if (!scopes.includes('openid')) {
        throw new DeveloperServiceError(400, 'INVALID_INPUT', 'Scopes must include "openid".');
      }
      data.allowedScopes = scopes;
    }

    if (input.requirePkce !== undefined) {
      if (existing.clientType === 'public' && !input.requirePkce) {
        throw new DeveloperServiceError(400, 'INVALID_INPUT', 'Public clients must enforce PKCE.');
      }
      data.requirePkce = Boolean(input.requirePkce);
    }

    await prisma.oAuthClient.update({
      where: { clientId },
      data,
    });

    await this.recordAudit({
      actorUserId: auditCtx.actorUserId,
      action: 'app.update',
      targetClientId: clientId,
      ipAddress: auditCtx.ipAddress,
      userAgent: auditCtx.userAgent,
      details: {
        updatedFields: Object.keys(data),
      },
    });

    return this.getApp(clientId);
  }

  async generateCredential(
    clientId: string,
    params: { label?: string; expiresInDays?: number },
    auditCtx: AuditContext
  ): Promise<{
    credential: {
      id: string;
      keyId: string;
      label: string | null;
      createdAt: string;
      expiresAt: string | null;
    };
    rawSecret: string;
  }> {
    this.ensureDb();
    const prisma = this.databaseService.getClient();

    const client = await prisma.oAuthClient.findUnique({
      where: { clientId },
      select: { id: true, clientType: true },
    });

    if (!client) {
      throw new DeveloperServiceError(404, 'APP_NOT_FOUND', `Application "${clientId}" not found.`);
    }

    if (client.clientType !== 'confidential') {
      throw new DeveloperServiceError(
        400,
        'INVALID_CLIENT_TYPE',
        'Credentials cannot be generated for public OAuth clients. Public clients authenticate via PKCE.'
      );
    }

    // High entropy cryptographic secret: 32 bytes (256 bits) encoded as base64url
    const rawSecret = `opsec_${crypto.randomBytes(32).toString('base64url')}`;
    const keyId = `key_${crypto.randomBytes(8).toString('hex')}`;
    const secretHash = await hashPasswordArgon2id(rawSecret);

    const now = new Date();
    let expiresAt: Date | null = null;
    if (params.expiresInDays && params.expiresInDays > 0) {
      expiresAt = new Date(now.getTime() + params.expiresInDays * 24 * 60 * 60 * 1000);
    }

    const cleanLabel = params.label?.trim() || null;

    const cred = await prisma.oAuthClientCredential.create({
      data: {
        clientId: client.id,
        keyId,
        secretHash,
        label: cleanLabel,
        createdAt: now,
        expiresAt,
      },
    });

    await this.recordAudit({
      actorUserId: auditCtx.actorUserId,
      action: 'credential.generate',
      targetClientId: clientId,
      ipAddress: auditCtx.ipAddress,
      userAgent: auditCtx.userAgent,
      details: {
        keyId,
        label: cleanLabel,
        expiresAt: expiresAt?.toISOString() ?? null,
      },
    });

    return {
      credential: {
        id: cred.id,
        keyId: cred.keyId,
        label: cred.label,
        createdAt: cred.createdAt.toISOString(),
        expiresAt: cred.expiresAt?.toISOString() ?? null,
      },
      rawSecret,
    };
  }

  async revokeCredential(
    clientId: string,
    keyId: string,
    params: { reason?: string },
    auditCtx: AuditContext
  ) {
    this.ensureDb();
    const prisma = this.databaseService.getClient();

    const client = await prisma.oAuthClient.findUnique({
      where: { clientId },
      select: { id: true },
    });

    if (!client) {
      throw new DeveloperServiceError(404, 'APP_NOT_FOUND', `Application "${clientId}" not found.`);
    }

    const cred = await prisma.oAuthClientCredential.findFirst({
      where: {
        clientId: client.id,
        keyId,
      },
    });

    if (!cred) {
      throw new DeveloperServiceError(404, 'CREDENTIAL_NOT_FOUND', `Credential "${keyId}" not found for client "${clientId}".`);
    }

    if (cred.revokedAt) {
      throw new DeveloperServiceError(400, 'ALREADY_REVOKED', 'This credential is already revoked.');
    }

    const reason = params.reason?.trim() || 'Revoked by Opastar Owner in Developer Console';

    await prisma.oAuthClientCredential.update({
      where: { id: cred.id },
      data: {
        revokedAt: new Date(),
        revokedReason: reason,
      },
    });

    await this.recordAudit({
      actorUserId: auditCtx.actorUserId,
      action: 'credential.revoke',
      targetClientId: clientId,
      ipAddress: auditCtx.ipAddress,
      userAgent: auditCtx.userAgent,
      details: {
        keyId,
        reason,
      },
    });

    return { success: true, keyId };
  }

  async decommissionLegacySecret(clientId: string, auditCtx: AuditContext) {
    this.ensureDb();
    const prisma = this.databaseService.getClient();

    const client = await prisma.oAuthClient.findUnique({
      where: { clientId },
      select: { id: true, clientSecretHash: true },
    });

    if (!client) {
      throw new DeveloperServiceError(404, 'APP_NOT_FOUND', `Application "${clientId}" not found.`);
    }

    if (!client.clientSecretHash) {
      throw new DeveloperServiceError(400, 'NO_LEGACY_SECRET', 'No legacy client secret exists for this application.');
    }

    await prisma.oAuthClient.update({
      where: { id: client.id },
      data: { clientSecretHash: null },
    });

    await this.recordAudit({
      actorUserId: auditCtx.actorUserId,
      action: 'legacy_secret.decommission',
      targetClientId: clientId,
      ipAddress: auditCtx.ipAddress,
      userAgent: auditCtx.userAgent,
      details: {
        message: 'Legacy clientSecretHash decommissioned and cleared.',
      },
    });

    return { success: true };
  }

  async deleteApp(
    clientId: string,
    auditCtx: AuditContext
  ): Promise<{ success: boolean; clientId: string }> {
    this.ensureDb();
    const prisma = this.databaseService.getClient();

    const existing = await prisma.oAuthClient.findUnique({
      where: { clientId },
      include: {
        credentials: {
          select: { id: true },
        },
      },
    });

    if (!existing) {
      throw new DeveloperServiceError(404, 'APP_NOT_FOUND', `Application "${clientId}" not found.`);
    }

    await prisma.oAuthClient.delete({
      where: { clientId },
    });

    await this.recordAudit({
      actorUserId: auditCtx.actorUserId,
      action: 'app.delete',
      targetClientId: existing.clientId,
      ipAddress: auditCtx.ipAddress,
      userAgent: auditCtx.userAgent,
      details: {
        name: existing.name,
        domain: existing.domain,
        clientType: existing.clientType,
        deletedCredentialsCount: existing.credentials?.length ?? 0,
      },
    });

    return { success: true, clientId: existing.clientId };
  }

  async listAuditLogs(params?: {
    limit?: number;
    offset?: number;
    clientId?: string;
  }) {
    this.ensureDb();
    const prisma = this.databaseService.getClient();

    const take = Math.min(Math.max(params?.limit ?? 50, 1), 100);
    const skip = Math.max(params?.offset ?? 0, 0);

    const where: any = {};
    if (params?.clientId) {
      where.targetClientId = params.clientId;
    }

    const [total, logs] = await Promise.all([
      prisma.developerAuditLog.count({ where }),
      prisma.developerAuditLog.findMany({
        where,
        take,
        skip,
        orderBy: { createdAt: 'desc' },
        include: {
          actor: {
            select: {
              displayName: true,
              opastarEmail: true,
            },
          },
        },
      }),
    ]);

    return {
      total,
      limit: take,
      offset: skip,
      logs: logs.map((log) => ({
        id: log.id,
        action: log.action,
        targetClientId: log.targetClientId,
        createdAt: log.createdAt.toISOString(),
        actorName: log.actor.displayName,
        actorEmail: log.actor.opastarEmail,
        ipAddress: log.ipAddress,
        userAgent: log.userAgent,
        details: log.details,
      })),
    };
  }

  /**
   * Verifies an incoming confidential client secret against:
   * 1. Active versioned OAuthClientCredential entries (Argon2id)
   * 2. Legacy OAuthClient.clientSecretHash fallback (Argon2id)
   * Returns true if any active credential matches.
   */
  async verifyClientSecret(clientId: string, rawSecret: string): Promise<boolean> {
    if (!this.databaseService.isConfigured() || !clientId || !rawSecret) {
      return false;
    }

    const prisma = this.databaseService.getClient();
    const client = await prisma.oAuthClient.findUnique({
      where: { clientId },
      include: {
        credentials: {
          where: {
            revokedAt: null,
            OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
          },
          select: {
            id: true,
            secretHash: true,
          },
        },
      },
    });

    if (!client || client.status !== 'active') {
      return false;
    }

    // 1. Check versioned credentials
    for (const cred of client.credentials) {
      const match = await verifyPasswordArgon2id(cred.secretHash, rawSecret);
      if (match) {
        return true;
      }
    }

    // 2. Fall back to legacy secret hash if present
    if (client.clientSecretHash) {
      const match = await verifyPasswordArgon2id(client.clientSecretHash, rawSecret);
      if (match) {
        return true;
      }
    }

    return false;
  }
}

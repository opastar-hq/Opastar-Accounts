import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';
import type { DatabaseService } from './databaseService.ts';
import { hashPasswordArgon2id, verifyPasswordArgon2id } from './cryptoService.ts';
import { validateExactRedirectUris } from './oauthClientSeed.ts';
import {
  APP_FIELD_LIMITS,
  validateAllowedScopes,
  validateAppDescription,
  validateAppName,
  validateAppStatus,
  validateClientId,
  validateClientType,
  validateHomepageUrl,
  validatePrimaryDomain,
  validateUriList,
} from '../../src/lib/developerAppValidation.ts';

export const DOMAIN_VERIFICATION_FILE_NAME = 'opastar-domain-verification.txt';
const DOMAIN_VERIFICATION_MAX_BYTES = 8192;
const DOMAIN_VERIFICATION_TIMEOUT_MS = 8000;

export interface DomainVerificationFetchResult {
  status: number;
  contentType: string | null;
  bodyText: string;
}

export type DomainVerificationFetcher = (url: string) => Promise<DomainVerificationFetchResult>;

export function generateDomainVerificationToken(): string {
  return `opastar-domain-verification=${crypto.randomBytes(24).toString('hex')}`;
}

export function buildDomainVerificationUrl(domain: string, allowLocalHttp = false): string {
  const cleanDomain = domain.trim().toLowerCase();
  const isLocal = allowLocalHttp && (cleanDomain === 'localhost' || cleanDomain === '127.0.0.1');
  return `${isLocal ? 'http' : 'https'}://${cleanDomain}/.well-known/${DOMAIN_VERIFICATION_FILE_NAME}`;
}

function isPrivateIpv4Tuple(a: number, b: number, c: number): boolean {
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT)
  if (a === 127) return true; // 127.0.0.0/8 (loopback)
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 (link-local / cloud metadata)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 0 && c === 0) return true; // 192.0.0.0/24
  if (a === 192 && b === 0 && c === 2) return true; // 192.0.2.0/24 (TEST-NET-1)
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15
  if (a >= 224) return true; // Multicast & reserved
  return false;
}

export function isPrivateOrReservedIp(ip: string): boolean {
  const cleaned = ip.trim().toLowerCase().split('%')[0];
  const version = net.isIP(cleaned);
  if (!version) return true;

  if (version === 4) {
    const parts = cleaned.split('.').map((n) => Number.parseInt(n, 10));
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
      return true;
    }
    return isPrivateIpv4Tuple(parts[0], parts[1], parts[2]);
  }

  // Handle IPv4-mapped IPv6 (e.g. ::ffff:127.0.0.1 or ::ffff:7f00:1)
  if (cleaned.startsWith('::ffff:')) {
    const tail = cleaned.slice('::ffff:'.length);
    if (net.isIPv4(tail)) {
      return isPrivateOrReservedIp(tail);
    }
    const hexGroups = tail.split(':');
    if (hexGroups.length === 2) {
      const hi = Number.parseInt(hexGroups[0], 16);
      const lo = Number.parseInt(hexGroups[1], 16);
      if (!Number.isNaN(hi) && !Number.isNaN(lo)) {
        const a = (hi >> 8) & 0xff;
        const b = hi & 0xff;
        const c = (lo >> 8) & 0xff;
        return isPrivateIpv4Tuple(a, b, c);
      }
    }
  }

  if (cleaned === '::' || cleaned === '::1') return true;
  if (cleaned.startsWith('fc') || cleaned.startsWith('fd')) return true; // ULA fc00::/7
  if (/^fe[89ab][0-9a-f]:/i.test(cleaned)) return true; // Link-local fe80::/10
  if (cleaned.startsWith('ff')) return true; // Multicast ff00::/8
  return false;
}

function matchesDomainVerificationToken(bodyText: string, expectedToken: string): boolean {
  const expectedBuf = Buffer.from(expectedToken, 'utf8');
  const lines = bodyText.replace(/\r\n/g, '\n').split('\n');
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const lineBuf = Buffer.from(line, 'utf8');
    if (lineBuf.length === expectedBuf.length && crypto.timingSafeEqual(lineBuf, expectedBuf)) {
      return true;
    }
  }
  return false;
}

async function defaultDomainVerificationFetcher(
  url: string,
  allowLocalhost: boolean
): Promise<DomainVerificationFetchResult> {
  const parsed = new URL(url);
  const isLocalHost =
    allowLocalhost && (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');

  if (!isLocalHost) {
    let records: Array<{ address: string; family: number }>;
    try {
      records = await dns.lookup(parsed.hostname, { all: true });
    } catch {
      throw new DeveloperServiceError(
        400,
        'DNS_LOOKUP_FAILED',
        `DNS lookup failed for ${parsed.hostname}. Verify your domain's DNS records point to a public server.`
      );
    }
    if (records.length === 0) {
      throw new DeveloperServiceError(
        400,
        'DNS_LOOKUP_FAILED',
        `No public DNS records were found for ${parsed.hostname}.`
      );
    }
    if (records.some((r) => isPrivateOrReservedIp(r.address))) {
      throw new DeveloperServiceError(
        400,
        'UNSAFE_DOMAIN_TARGET',
        `Domain ${parsed.hostname} resolves to a private or reserved IP address and cannot be verified.`
      );
    }
  }

  const response = await fetch(url, {
    method: 'GET',
    redirect: 'manual',
    signal: AbortSignal.timeout(DOMAIN_VERIFICATION_TIMEOUT_MS),
    headers: {
      Accept: 'text/plain',
      'User-Agent': 'Opastar-Domain-Verifier/1.0',
    },
  });

  const contentType = response.headers.get('content-type');
  const contentLength = Number.parseInt(response.headers.get('content-length') || '', 10);
  if (!Number.isNaN(contentLength) && contentLength > DOMAIN_VERIFICATION_MAX_BYTES) {
    throw new DeveloperServiceError(
      400,
      'VERIFICATION_FILE_TOO_LARGE',
      `Verification file exceeds ${DOMAIN_VERIFICATION_MAX_BYTES} bytes.`
    );
  }

  const bodyText = (await response.text()).slice(0, DOMAIN_VERIFICATION_MAX_BYTES + 1);
  if (bodyText.length > DOMAIN_VERIFICATION_MAX_BYTES) {
    throw new DeveloperServiceError(
      400,
      'VERIFICATION_FILE_TOO_LARGE',
      `Verification file exceeds ${DOMAIN_VERIFICATION_MAX_BYTES} bytes.`
    );
  }

  return {
    status: response.status,
    contentType,
    bodyText,
  };
}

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

export function validatePostLogoutRedirectUris(
  uris: readonly string[],
  allowLocalhost = false,
  primaryDomain?: string
): void {
  const result = validateUriList(uris, {
    label: 'Post-logout redirect URI',
    required: false,
    maxCount: APP_FIELD_LIMITS.maxPostLogoutRedirectUris,
    allowLocalhost,
    primaryDomain,
  });
  if (!result.valid) {
    throw new DeveloperServiceError(400, 'INVALID_INPUT', result.error);
  }
}

export class DeveloperService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly isDev = process.env.NODE_ENV !== 'production',
    private readonly domainFetcher?: DomainVerificationFetcher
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
        domainVerifiedAt: true,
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
        domainVerified: Boolean(app.domainVerifiedAt),
        domainVerifiedAt: app.domainVerifiedAt ? app.domainVerifiedAt.toISOString() : null,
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

    let verificationToken = app.domainVerificationToken || '';
    if (!verificationToken) {
      verificationToken = generateDomainVerificationToken();
      await prisma.oAuthClient.update({
        where: { id: app.id },
        data: { domainVerificationToken: verificationToken },
      });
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
      domainVerificationToken: verificationToken,
      domainVerificationFileName: DOMAIN_VERIFICATION_FILE_NAME,
      domainVerificationUrl: buildDomainVerificationUrl(app.domain, this.isDev),
      domainVerified: Boolean(app.domainVerifiedAt),
      domainVerifiedAt: app.domainVerifiedAt ? app.domainVerifiedAt.toISOString() : null,
      domainVerificationCheckedAt: app.domainVerificationCheckedAt
        ? app.domainVerificationCheckedAt.toISOString()
        : null,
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

    const clientIdRes = validateClientId(input?.clientId);
    if (!clientIdRes.valid) {
      throw new DeveloperServiceError(400, 'INVALID_INPUT', clientIdRes.error);
    }
    const cleanClientId = clientIdRes.value;

    const nameRes = validateAppName(input?.name);
    if (!nameRes.valid) {
      throw new DeveloperServiceError(400, 'INVALID_INPUT', nameRes.error);
    }
    const cleanName = nameRes.value;

    const domainRes = validatePrimaryDomain(input?.domain, this.isDev);
    if (!domainRes.valid) {
      throw new DeveloperServiceError(400, 'INVALID_INPUT', domainRes.error);
    }
    const cleanDomain = domainRes.value;

    const hrefRes = validateHomepageUrl(input?.href, this.isDev, cleanDomain);
    if (!hrefRes.valid) {
      throw new DeveloperServiceError(400, 'INVALID_INPUT', hrefRes.error);
    }
    const cleanHref = hrefRes.value;

    const descRes = validateAppDescription(input?.description);
    if (!descRes.valid) {
      throw new DeveloperServiceError(400, 'INVALID_INPUT', descRes.error);
    }
    const cleanDescription = descRes.value;

    const clientTypeRes = validateClientType(input?.clientType);
    if (!clientTypeRes.valid) {
      throw new DeveloperServiceError(400, 'INVALID_INPUT', clientTypeRes.error);
    }
    const clientType = clientTypeRes.value;

    const statusRes = validateAppStatus(input?.status ?? 'active', false);
    if (!statusRes.valid) {
      throw new DeveloperServiceError(400, 'INVALID_INPUT', statusRes.error);
    }
    const status = statusRes.value;

    const scopesRes = validateAllowedScopes(input?.allowedScopes, { defaultIfUndefined: true });
    if (!scopesRes.valid) {
      throw new DeveloperServiceError(400, 'INVALID_INPUT', scopesRes.error);
    }
    const allowedScopes = scopesRes.value;

    if (!Array.isArray(input?.redirectUris) || !input.redirectUris.every((u) => typeof u === 'string')) {
      throw new DeveloperServiceError(400, 'INVALID_INPUT', 'Redirect URIs must be an array of URLs.');
    }
    const redirectUris = Array.from(new Set(input.redirectUris.map((u) => u.trim()).filter(Boolean)));
    try {
      validateExactRedirectUris(redirectUris, this.isDev, cleanDomain);
    } catch (err) {
      throw new DeveloperServiceError(400, 'INVALID_INPUT', err instanceof Error ? err.message : 'Invalid redirect URIs.');
    }

    if (
      input?.postLogoutRedirectUris !== undefined &&
      (!Array.isArray(input.postLogoutRedirectUris) ||
        !input.postLogoutRedirectUris.every((u) => typeof u === 'string'))
    ) {
      throw new DeveloperServiceError(
        400,
        'INVALID_INPUT',
        'Post-logout redirect URIs must be an array of URLs.'
      );
    }
    const postLogoutUris = Array.from(
      new Set((input?.postLogoutRedirectUris ?? []).map((u) => u.trim()).filter(Boolean))
    );
    validatePostLogoutRedirectUris(postLogoutUris, this.isDev, cleanDomain);

    const existing = await prisma.oAuthClient.findUnique({
      where: { clientId: cleanClientId },
      select: { id: true },
    });
    if (existing) {
      throw new DeveloperServiceError(409, 'CLIENT_ID_TAKEN', `Application with Client ID "${cleanClientId}" already exists.`);
    }

    // Public clients MUST require PKCE
    const requirePkce = clientType === 'public' ? true : (input.requirePkce ?? true);
    const isFirstParty = input.isFirstParty ?? true;

    const domainVerificationToken = generateDomainVerificationToken();

    const newApp = await prisma.oAuthClient.create({
      data: {
        clientId: cleanClientId,
        clientType,
        name: cleanName,
        domain: cleanDomain,
        href: cleanHref,
        description: cleanDescription,
        isFirstParty,
        requirePkce,
        redirectUris,
        postLogoutRedirectUris: postLogoutUris,
        allowedScopes,
        status,
        domainVerificationToken,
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
        domain: cleanDomain,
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
      const nameRes = validateAppName(input.name);
      if (!nameRes.valid) {
        throw new DeveloperServiceError(400, 'INVALID_INPUT', nameRes.error);
      }
      data.name = nameRes.value;
    }

    if (input.domain !== undefined) {
      const domainRes = validatePrimaryDomain(input.domain, this.isDev);
      if (!domainRes.valid) {
        throw new DeveloperServiceError(400, 'INVALID_INPUT', domainRes.error);
      }
      data.domain = domainRes.value;
    }

    const effectiveDomain: string = data.domain ?? existing.domain;

    if (input.href !== undefined) {
      const hrefRes = validateHomepageUrl(input.href, this.isDev, effectiveDomain);
      if (!hrefRes.valid) {
        throw new DeveloperServiceError(400, 'INVALID_INPUT', hrefRes.error);
      }
      data.href = hrefRes.value;
    } else if (input.domain !== undefined) {
      const existingHrefRes = validateHomepageUrl(existing.href, this.isDev, effectiveDomain);
      if (!existingHrefRes.valid) {
        throw new DeveloperServiceError(400, 'INVALID_INPUT', existingHrefRes.error);
      }
    }

    if (input.description !== undefined) {
      const descRes = validateAppDescription(input.description);
      if (!descRes.valid) {
        throw new DeveloperServiceError(400, 'INVALID_INPUT', descRes.error);
      }
      data.description = descRes.value;
    }

    if (input.status !== undefined) {
      const statusRes = validateAppStatus(input.status, true);
      if (!statusRes.valid) {
        throw new DeveloperServiceError(400, 'INVALID_INPUT', statusRes.error);
      }
      data.status = statusRes.value;
    }

    if (input.redirectUris !== undefined) {
      if (!Array.isArray(input.redirectUris) || !input.redirectUris.every((u) => typeof u === 'string')) {
        throw new DeveloperServiceError(400, 'INVALID_INPUT', 'Redirect URIs must be an array of URLs.');
      }
      const uris = Array.from(new Set(input.redirectUris.map((u) => u.trim()).filter(Boolean)));
      try {
        validateExactRedirectUris(uris, this.isDev, effectiveDomain);
      } catch (err) {
        throw new DeveloperServiceError(400, 'INVALID_INPUT', err instanceof Error ? err.message : 'Invalid redirect URIs.');
      }
      data.redirectUris = uris;
    } else if (input.domain !== undefined) {
      try {
        validateExactRedirectUris(existing.redirectUris, this.isDev, effectiveDomain);
      } catch (err) {
        throw new DeveloperServiceError(400, 'INVALID_INPUT', err instanceof Error ? err.message : 'Existing redirect URIs do not match the updated domain.');
      }
    }

    if (input.postLogoutRedirectUris !== undefined) {
      if (
        !Array.isArray(input.postLogoutRedirectUris) ||
        !input.postLogoutRedirectUris.every((u) => typeof u === 'string')
      ) {
        throw new DeveloperServiceError(
          400,
          'INVALID_INPUT',
          'Post-logout redirect URIs must be an array of URLs.'
        );
      }
      const uris = Array.from(
        new Set(input.postLogoutRedirectUris.map((u) => u.trim()).filter(Boolean))
      );
      validatePostLogoutRedirectUris(uris, this.isDev, effectiveDomain);
      data.postLogoutRedirectUris = uris;
    } else if (input.domain !== undefined && existing.postLogoutRedirectUris.length > 0) {
      validatePostLogoutRedirectUris(existing.postLogoutRedirectUris, this.isDev, effectiveDomain);
    }

    if (input.allowedScopes !== undefined) {
      const scopesRes = validateAllowedScopes(input.allowedScopes, { defaultIfUndefined: false });
      if (!scopesRes.valid) {
        throw new DeveloperServiceError(400, 'INVALID_INPUT', scopesRes.error);
      }
      data.allowedScopes = scopesRes.value;
    }

    if (input.requirePkce !== undefined) {
      if (existing.clientType === 'public' && !input.requirePkce) {
        throw new DeveloperServiceError(400, 'INVALID_INPUT', 'Public clients must enforce PKCE.');
      }
      data.requirePkce = Boolean(input.requirePkce);
    }

    const domainChanged = Boolean(data.domain && data.domain !== existing.domain);
    if (domainChanged) {
      data.domainVerifiedAt = null;
      data.domainVerificationCheckedAt = null;
      data.domainVerificationToken = generateDomainVerificationToken();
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
        ...(domainChanged ? { domainChangedVerificationReset: true } : {}),
      },
    });

    return this.getApp(clientId);
  }

  async verifyDomain(
    clientId: string,
    auditCtx: AuditContext
  ): Promise<{
    verified: boolean;
    domain: string;
    verificationUrl: string;
    verifiedAt: string | null;
    checkedAt: string;
    reason: string | null;
    app: Awaited<ReturnType<DeveloperService['getApp']>>;
  }> {
    this.ensureDb();
    const prisma = this.databaseService.getClient();

    const existing = await prisma.oAuthClient.findUnique({
      where: { clientId },
    });
    if (!existing) {
      throw new DeveloperServiceError(404, 'APP_NOT_FOUND', `Application "${clientId}" not found.`);
    }

    const domainRes = validatePrimaryDomain(existing.domain, this.isDev);
    if (!domainRes.valid) {
      throw new DeveloperServiceError(400, 'INVALID_INPUT', domainRes.error);
    }
    const domain = domainRes.value;
    const verificationUrl = buildDomainVerificationUrl(domain, this.isDev);

    let expectedToken = existing.domainVerificationToken || '';
    if (!expectedToken) {
      expectedToken = generateDomainVerificationToken();
      await prisma.oAuthClient.update({
        where: { id: existing.id },
        data: { domainVerificationToken: expectedToken },
      });
      const now = new Date();
      return {
        verified: false,
        domain,
        verificationUrl,
        verifiedAt: null,
        checkedAt: now.toISOString(),
        reason:
          'A new verification token was just issued for this application. Host it on your domain before clicking Verify domain.',
        app: await this.getApp(clientId),
      };
    }

    const now = new Date();
    let verified = false;
    let failureReason: string | null = null;

    try {
      const fetcher: DomainVerificationFetcher =
        this.domainFetcher ??
        ((targetUrl) => defaultDomainVerificationFetcher(targetUrl, this.isDev));

      const response = await fetcher(verificationUrl);

      if (response.status >= 300 && response.status < 400) {
        failureReason = `Verification URL returned HTTP ${response.status} redirect. Serve ${DOMAIN_VERIFICATION_FILE_NAME} directly at ${verificationUrl} with HTTP 200 (redirects are blocked).`;
      } else if (response.status !== 200) {
        failureReason = `Expected HTTP 200 at ${verificationUrl}, but received HTTP ${response.status}.`;
      } else {
        const lowerType = (response.contentType || '').toLowerCase();
        const trimmedStart = response.bodyText.trimStart().toLowerCase();
        if (
          lowerType.includes('text/html') ||
          trimmedStart.startsWith('<!doctype html') ||
          trimmedStart.startsWith('<html')
        ) {
          failureReason = `Received an HTML page instead of a plain text verification file at ${verificationUrl}. Ensure your server or SPA router does not rewrite /.well-known/* to index.html.`;
        } else if (matchesDomainVerificationToken(response.bodyText, expectedToken)) {
          verified = true;
        } else {
          failureReason = `The file at ${verificationUrl} was reachable, but its contents did not match the expected verification token.`;
        }
      }
    } catch (err) {
      if (err instanceof DeveloperServiceError) {
        failureReason = err.message;
      } else {
        failureReason = `Could not reach ${verificationUrl}: ${
          err instanceof Error ? err.message : 'Network error'
        }`;
      }
    }

    await prisma.oAuthClient.update({
      where: { id: existing.id },
      data: {
        domainVerificationCheckedAt: now,
        domainVerifiedAt: verified ? now : null,
      },
    });

    await this.recordAudit({
      actorUserId: auditCtx.actorUserId,
      action: 'app.verify_domain',
      targetClientId: clientId,
      ipAddress: auditCtx.ipAddress,
      userAgent: auditCtx.userAgent,
      details: {
        domain,
        verificationUrl,
        verified,
        ...(failureReason ? { reason: failureReason } : {}),
      },
    });

    const app = await this.getApp(clientId);
    return {
      verified,
      domain,
      verificationUrl,
      verifiedAt: verified ? now.toISOString() : null,
      checkedAt: now.toISOString(),
      reason: failureReason,
      app,
    };
  }

  async rotateDomainVerificationToken(clientId: string, auditCtx: AuditContext) {
    this.ensureDb();
    const prisma = this.databaseService.getClient();

    const existing = await prisma.oAuthClient.findUnique({
      where: { clientId },
      select: { id: true, domain: true, domainVerifiedAt: true },
    });
    if (!existing) {
      throw new DeveloperServiceError(404, 'APP_NOT_FOUND', `Application "${clientId}" not found.`);
    }

    const nextToken = generateDomainVerificationToken();
    await prisma.oAuthClient.update({
      where: { id: existing.id },
      data: {
        domainVerificationToken: nextToken,
        domainVerifiedAt: null,
        domainVerificationCheckedAt: null,
      },
    });

    await this.recordAudit({
      actorUserId: auditCtx.actorUserId,
      action: 'app.rotate_domain_token',
      targetClientId: clientId,
      ipAddress: auditCtx.ipAddress,
      userAgent: auditCtx.userAgent,
      details: {
        domain: existing.domain,
        previouslyVerified: Boolean(existing.domainVerifiedAt),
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

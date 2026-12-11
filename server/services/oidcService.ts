import crypto from 'node:crypto';
import type { Request } from 'express';
import type { ServerConfig } from '../config.ts';
import {
  generateEd25519OidcKeyPair,
  generateOpaqueToken,
  hmacSha256Hex,
  signEdDsaJwt,
  verifyEdDsaJwt,
  verifyPasswordArgon2id,
  verifyPkceS256,
  VersionedAesGcmEncryptor,
} from './cryptoService.ts';
import type { DatabaseService } from './databaseService.ts';
import type { DeveloperService } from './developerService.ts';
import { hashSessionToken } from '../middleware/requireAuth.ts';
import { parseDeviceContext } from './userMapper.ts';
import { buildDefaultOAuthClientSeeds } from './oauthClientSeed.ts';

export const OAUTH_AUTHORIZATION_CODE_TTL_MS = 5 * 60 * 1000; // 5 minutes
export const OAUTH_ACCESS_TOKEN_TTL_SECONDS = 15 * 60; // 15 minutes
export const OAUTH_ID_TOKEN_TTL_SECONDS = 15 * 60; // 15 minutes
export const OAUTH_REFRESH_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
export const OIDC_SIGNING_KEY_TTL_MS = 90 * 24 * 60 * 60 * 1000; // 90 days

export const SUPPORTED_OIDC_SCOPES = ['openid', 'profile', 'email', 'offline_access'] as const;
const SUPPORTED_PROMPTS = new Set(['none', 'login', 'consent']);

export class OAuthProtocolError extends Error {
  constructor(
    public readonly status: number,
    public readonly oauthError: string,
    message: string,
    public readonly canRedirectToClient: boolean = false,
    public readonly redirectUri?: string,
    public readonly state?: string
  ) {
    super(message);
    this.name = 'OAuthProtocolError';
  }
}

export interface ValidatedAuthorizeParams {
  client: {
    id: string;
    clientId: string;
    clientType: 'public' | 'confidential';
    name: string;
    domain: string;
    href: string;
    description: string;
    isFirstParty: boolean;
    requirePkce: boolean;
    allowedScopes: string[];
    redirectUris: string[];
    postLogoutRedirectUris: string[];
    domainVerifiedAt?: Date | null;
  };
  redirectUri: string;
  responseType: 'code';
  scopes: string[];
  state: string;
  codeChallenge: string;
  codeChallengeMethod: 'S256';
  nonce: string | null;
  prompt: 'none' | 'login' | 'consent' | null;
}

export interface ParsedClientCredentials {
  clientId: string;
  clientSecret?: string;
  authMethod: 'client_secret_basic' | 'client_secret_post' | 'none';
}

function parseBasicAuthorizationHeader(headerValue: string): {
  clientId: string;
  clientSecret: string;
} | null {
  const match = /^Basic\s+([A-Za-z0-9+/=]+)$/i.exec(headerValue.trim());
  if (!match) return null;

  let decoded: string;
  try {
    decoded = Buffer.from(match[1], 'base64').toString('utf8');
  } catch {
    return null;
  }

  const colonIdx = decoded.indexOf(':');
  if (colonIdx === -1) return null;

  const rawId = decoded.slice(0, colonIdx);
  const rawSecret = decoded.slice(colonIdx + 1);

  const safeDecode = (val: string): string => {
    try {
      return decodeURIComponent(val);
    } catch {
      return val;
    }
  };

  const clientId = safeDecode(rawId).trim();
  const clientSecret = safeDecode(rawSecret);
  if (!clientId || !clientSecret) return null;

  return { clientId, clientSecret };
}

export function isValidRegisteredRedirectUri(
  rawUri: string,
  registeredUris: readonly string[],
  allowLocalhost: boolean
): boolean {
  if (!rawUri || rawUri.includes('*') || !registeredUris.includes(rawUri)) {
    return false;
  }
  try {
    const parsed = new URL(rawUri);
    if (parsed.hash) return false;
    const isLocalHttp =
      allowLocalhost &&
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
    return parsed.protocol === 'https:' || isLocalHttp;
  } catch {
    return false;
  }
}

export function isValidRegisteredPostLogoutRedirectUri(
  rawUri: string,
  registeredUris: readonly string[],
  allowLocalhost: boolean
): boolean {
  if (!rawUri || rawUri.includes('*') || /[\s\u0000-\u001f]/.test(rawUri)) {
    return false;
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUri);
  } catch {
    return false;
  }

  if (parsed.hash || parsed.username || parsed.password) {
    return false;
  }

  const isLocalHttp =
    allowLocalhost &&
    parsed.protocol === 'http:' &&
    (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
  if (parsed.protocol !== 'https:' && !isLocalHttp) {
    return false;
  }

  if (registeredUris.includes(rawUri)) {
    return true;
  }

  // Allow origin root equivalence (e.g., https://opastar.com vs https://opastar.com/)
  if (parsed.pathname === '/' && !parsed.search) {
    return registeredUris.some((candidate) => {
      try {
        const reg = new URL(candidate);
        return (
          reg.origin === parsed.origin &&
          reg.pathname === '/' &&
          !reg.search &&
          !reg.hash
        );
      } catch {
        return false;
      }
    });
  }

  return false;
}

export function buildOAuthRedirectUrl(
  redirectUri: string,
  params: Record<string, string | undefined>
): string {
  const url = new URL(redirectUri);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') {
      url.searchParams.set(key, value);
    }
  }
  return url.toString();
}

const CLIENT_CACHE_TTL_MS = 15_000;
const SIGNING_KEY_CACHE_TTL_MS = 5 * 60 * 1000;
const JWKS_CACHE_TTL_MS = 60_000;
const MAX_VERIFIED_SECRET_CACHE_ENTRIES = 256;

export interface AccessAndConsentCheckResult {
  accessBlocked: boolean;
  hasSufficientConsent: boolean;
  hasAccessRecord: boolean;
  existingConsentStatus: string | null;
  existingGrantedScopes: string[];
}

export class OidcService {
  private readonly encryptor: VersionedAesGcmEncryptor;
  private cachedDiscoveryDocument: Record<string, unknown> | null = null;
  private cachedActiveKey: {
    kid: string;
    privateKeyPem: string;
    publicJwk: Record<string, unknown>;
    expiresAtMs: number;
    cachedAtMs: number;
  } | null = null;
  private cachedJwks: {
    keys: Array<Record<string, unknown>>;
    cachedAtMs: number;
  } | null = null;
  private readonly publicKeyByKidCache = new Map<
    string,
    {
      status: string;
      publicJwk: Record<string, unknown>;
      cachedAtMs: number;
    }
  >();
  private readonly activeClientCache = new Map<
    string,
    {
      client: ValidatedAuthorizeParams['client'];
      cachedAtMs: number;
    }
  >();
  private readonly verifiedSecretCache = new Set<string>();
  private readonly defaultFirstPartySeedMap = new Map<string, ValidatedAuthorizeParams['client']>();

  constructor(
    private readonly config: ServerConfig,
    private readonly databaseService: DatabaseService,
    private readonly developerService: DeveloperService
  ) {
    this.encryptor = new VersionedAesGcmEncryptor(config.encryptionKeyRing);
    for (const seed of buildDefaultOAuthClientSeeds({
      includeLocalDevRedirects: !config.isProduction,
    })) {
      if (seed.clientId === 'opastar-web' || seed.clientId === 'kespend') {
        this.defaultFirstPartySeedMap.set(seed.clientId, {
          id: seed.clientId,
          clientId: seed.clientId,
          clientType: seed.clientType,
          name: seed.name,
          domain: seed.domain,
          href: seed.href,
          description: seed.description,
          isFirstParty: seed.isFirstParty,
          requirePkce: seed.requirePkce,
          allowedScopes: seed.allowedScopes,
          redirectUris: seed.redirectUris,
          postLogoutRedirectUris: seed.postLogoutRedirectUris,
          domainVerifiedAt: null,
        });
      }
    }
  }

  hasSessionCookie(req: Request): boolean {
    const cookies = (req.cookies ?? {}) as Record<string, unknown>;
    const cookieToken =
      typeof cookies[this.config.sessionCookieName] === 'string'
        ? String(cookies[this.config.sessionCookieName]).trim()
        : '';
    return Boolean(cookieToken);
  }

  private ensureDb(): void {
    if (!this.databaseService.isConfigured()) {
      throw new OAuthProtocolError(
        503,
        'temporarily_unavailable',
        'Identity database is not configured in this environment.'
      );
    }
  }

  private hashCode(rawCode: string): string {
    return hmacSha256Hex(this.config.sessionSecret, `oauth_code:${rawCode}`);
  }

  private hashRefreshToken(rawToken: string): string {
    return hmacSha256Hex(this.config.sessionSecret, `oauth_rt:${rawToken}`);
  }

  private getIssuer(): string {
    return this.config.oidcIssuer.replace(/\/+$/, '');
  }

  private computeVerifiedSecretCacheKey(secretHash: string, rawSecret: string): string {
    return hmacSha256Hex(this.config.sessionSecret, `client_secret:${secretHash}\0${rawSecret}`);
  }

  private rememberVerifiedSecret(cacheKey: string): void {
    if (this.verifiedSecretCache.size >= MAX_VERIFIED_SECRET_CACHE_ENTRIES) {
      const oldest = this.verifiedSecretCache.values().next().value;
      if (oldest) {
        this.verifiedSecretCache.delete(oldest);
      }
    }
    this.verifiedSecretCache.add(cacheKey);
  }

  getDiscoveryDocument(): Record<string, unknown> {
    if (this.cachedDiscoveryDocument) {
      return this.cachedDiscoveryDocument;
    }
    const issuer = this.getIssuer();
    this.cachedDiscoveryDocument = {
      issuer,
      authorization_endpoint: `${issuer}/oauth/authorize`,
      token_endpoint: `${issuer}/oauth/token`,
      userinfo_endpoint: `${issuer}/oauth/userinfo`,
      jwks_uri: `${issuer}/oauth/jwks`,
      revocation_endpoint: `${issuer}/oauth/revoke`,
      end_session_endpoint: `${issuer}/oauth/logout`,
      response_types_supported: ['code'],
      response_modes_supported: ['query'],
      grant_types_supported: ['authorization_code', 'refresh_token'],
      subject_types_supported: ['public'],
      id_token_signing_alg_values_supported: ['EdDSA'],
      scopes_supported: [...SUPPORTED_OIDC_SCOPES],
      token_endpoint_auth_methods_supported: [
        'client_secret_basic',
        'client_secret_post',
        'none',
      ],
      code_challenge_methods_supported: ['S256'],
      claims_supported: [
        'sub',
        'iss',
        'aud',
        'exp',
        'iat',
        'auth_time',
        'nonce',
        'name',
        'preferred_username',
        'picture',
        'email',
        'email_verified',
      ],
    };
    return this.cachedDiscoveryDocument;
  }

  async getOrCreateActiveSigningKey(): Promise<{
    kid: string;
    privateKeyPem: string;
    publicJwk: Record<string, unknown>;
  }> {
    this.ensureDb();

    const nowMs = Date.now();
    if (
      this.cachedActiveKey &&
      nowMs < this.cachedActiveKey.expiresAtMs &&
      nowMs - this.cachedActiveKey.cachedAtMs < SIGNING_KEY_CACHE_TTL_MS
    ) {
      return {
        kid: this.cachedActiveKey.kid,
        privateKeyPem: this.cachedActiveKey.privateKeyPem,
        publicJwk: this.cachedActiveKey.publicJwk,
      };
    }

    const prisma = this.databaseService.getClient();
    const now = new Date();

    const existing = await prisma.oidcSigningKey.findFirst({
      where: {
        status: 'active',
        expiresAt: { gt: now },
      },
      orderBy: { activatedAt: 'desc' },
    });

    if (existing) {
      const privateKeyPem = this.encryptor.decrypt(
        existing.privateKeyEncrypted,
        `oidc:${existing.kid}`
      );
      const resolved = {
        kid: existing.kid,
        privateKeyPem,
        publicJwk: existing.publicJwk as Record<string, unknown>,
      };
      this.cachedActiveKey = {
        ...resolved,
        expiresAtMs: existing.expiresAt.getTime(),
        cachedAtMs: Date.now(),
      };
      return resolved;
    }

    const material = generateEd25519OidcKeyPair();
    const encryptedPrivate = this.encryptor.encrypt(
      material.privateKeyPem,
      `oidc:${material.kid}`
    );
    const expiresAt = new Date(now.getTime() + OIDC_SIGNING_KEY_TTL_MS);

    try {
      await prisma.oidcSigningKey.create({
        data: {
          kid: material.kid,
          algorithm: material.algorithm,
          publicJwk: material.publicJwk as unknown as object,
          privateKeyEncrypted: encryptedPrivate,
          status: 'active',
          activatedAt: now,
          expiresAt,
        },
      });
      const resolved = {
        kid: material.kid,
        privateKeyPem: material.privateKeyPem,
        publicJwk: material.publicJwk,
      };
      this.cachedActiveKey = {
        ...resolved,
        expiresAtMs: expiresAt.getTime(),
        cachedAtMs: Date.now(),
      };
      this.cachedJwks = null;
      return resolved;
    } catch {
      const retry = await prisma.oidcSigningKey.findFirst({
        where: {
          status: 'active',
          expiresAt: { gt: now },
        },
        orderBy: { activatedAt: 'desc' },
      });
      if (!retry) {
        throw new OAuthProtocolError(
          500,
          'server_error',
          'Unable to initialize OIDC signing key.'
        );
      }
      const resolved = {
        kid: retry.kid,
        privateKeyPem: this.encryptor.decrypt(
          retry.privateKeyEncrypted,
          `oidc:${retry.kid}`
        ),
        publicJwk: retry.publicJwk as Record<string, unknown>,
      };
      this.cachedActiveKey = {
        ...resolved,
        expiresAtMs: retry.expiresAt.getTime(),
        cachedAtMs: Date.now(),
      };
      return resolved;
    }
  }

  async getJwks(): Promise<{ keys: Array<Record<string, unknown>> }> {
    this.ensureDb();

    const nowMs = Date.now();
    if (this.cachedJwks && nowMs - this.cachedJwks.cachedAtMs < JWKS_CACHE_TTL_MS) {
      return { keys: this.cachedJwks.keys };
    }

    const prisma = this.databaseService.getClient();

    let rows = await prisma.oidcSigningKey.findMany({
      where: {
        status: { in: ['active', 'verify_only'] },
      },
      orderBy: { activatedAt: 'desc' },
      select: {
        kid: true,
        publicJwk: true,
        status: true,
        expiresAt: true,
      },
    });

    const hasValidActive = rows.some(
      (r) => r.status === 'active' && r.expiresAt > new Date()
    );
    if (!hasValidActive) {
      await this.getOrCreateActiveSigningKey();
      rows = await prisma.oidcSigningKey.findMany({
        where: {
          status: { in: ['active', 'verify_only'] },
        },
        orderBy: { activatedAt: 'desc' },
        select: {
          kid: true,
          publicJwk: true,
          status: true,
          expiresAt: true,
        },
      });
    }

    const keys = rows.map((row) => row.publicJwk as Record<string, unknown>);
    this.cachedJwks = { keys, cachedAtMs: Date.now() };
    return { keys };
  }

  private async getActiveAuthorizeClient(
    clientId: string,
    options?: {
      allowStaticFirstPartyFallback?: boolean;
      candidateRedirectUri?: string;
    }
  ): Promise<ValidatedAuthorizeParams['client'] | null> {
    const cached = this.activeClientCache.get(clientId);
    if (cached && Date.now() - cached.cachedAtMs < CLIENT_CACHE_TTL_MS) {
      return cached.client;
    }

    if (options?.allowStaticFirstPartyFallback && options.candidateRedirectUri) {
      const seedClient = this.defaultFirstPartySeedMap.get(clientId);
      if (
        seedClient &&
        isValidRegisteredRedirectUri(
          options.candidateRedirectUri,
          seedClient.redirectUris,
          !this.config.isProduction
        )
      ) {
        return seedClient;
      }
    }

    const prisma = this.databaseService.getClient();
    const client = await prisma.oAuthClient.findUnique({
      where: { clientId },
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
        allowedScopes: true,
        redirectUris: true,
        postLogoutRedirectUris: true,
        status: true,
        domainVerifiedAt: true,
      },
    });

    if (!client || client.status !== 'active') {
      this.activeClientCache.delete(clientId);
      return null;
    }

    if (this.activeClientCache.size >= 256) {
      const oldestKey = this.activeClientCache.keys().next().value;
      if (oldestKey) this.activeClientCache.delete(oldestKey);
    }

    const normalizedClient: ValidatedAuthorizeParams['client'] = {
      id: client.id,
      clientId: client.clientId,
      clientType: client.clientType,
      name: client.name,
      domain: client.domain,
      href: client.href,
      description: client.description,
      isFirstParty: client.isFirstParty,
      requirePkce: client.requirePkce,
      allowedScopes: client.allowedScopes,
      redirectUris: client.redirectUris,
      postLogoutRedirectUris: client.postLogoutRedirectUris ?? [],
      domainVerifiedAt: client.domainVerifiedAt,
    };

    this.activeClientCache.set(clientId, {
      client: normalizedClient,
      cachedAtMs: Date.now(),
    });
    return normalizedClient;
  }

  async validateAuthorizeParams(
    rawParams: {
      clientId?: unknown;
      redirectUri?: unknown;
      responseType?: unknown;
      scope?: unknown;
      state?: unknown;
      codeChallenge?: unknown;
      codeChallengeMethod?: unknown;
      nonce?: unknown;
      prompt?: unknown;
    },
    options?: {
      allowStaticFirstPartyFallback?: boolean;
    }
  ): Promise<ValidatedAuthorizeParams> {
    this.ensureDb();

    const clientId = typeof rawParams.clientId === 'string' ? rawParams.clientId.trim() : '';
    const redirectUri =
      typeof rawParams.redirectUri === 'string' ? rawParams.redirectUri.trim() : '';

    if (!clientId) {
      throw new OAuthProtocolError(400, 'invalid_request', 'Missing client_id parameter.');
    }

    const client = await this.getActiveAuthorizeClient(clientId, {
      allowStaticFirstPartyFallback: options?.allowStaticFirstPartyFallback,
      candidateRedirectUri: redirectUri,
    });

    if (!client) {
      throw new OAuthProtocolError(
        400,
        'unauthorized_client',
        'The requested OAuth client is unknown or inactive.'
      );
    }

    if (
      !isValidRegisteredRedirectUri(
        redirectUri,
        client.redirectUris,
        !this.config.isProduction
      )
    ) {
      throw new OAuthProtocolError(
        400,
        'invalid_request',
        'Invalid or unregistered redirect_uri.'
      );
    }

    // From this point on, redirectUri is verified exact -> protocol errors can redirect safely.
    const rawState = typeof rawParams.state === 'string' ? rawParams.state.trim() : '';
    if (!rawState || rawState.length > 256) {
      throw new OAuthProtocolError(
        400,
        'invalid_request',
        'A valid state parameter (1-256 characters) is required.',
        true,
        redirectUri,
        rawState.slice(0, 256) || undefined
      );
    }

    const responseType =
      typeof rawParams.responseType === 'string' ? rawParams.responseType.trim() : '';
    if (responseType !== 'code') {
      throw new OAuthProtocolError(
        400,
        'unsupported_response_type',
        'Only response_type=code is supported.',
        true,
        redirectUri,
        rawState
      );
    }

    const codeChallengeMethod =
      typeof rawParams.codeChallengeMethod === 'string'
        ? rawParams.codeChallengeMethod.trim()
        : '';
    if (codeChallengeMethod !== 'S256') {
      throw new OAuthProtocolError(
        400,
        'invalid_request',
        'PKCE code_challenge_method=S256 is required.',
        true,
        redirectUri,
        rawState
      );
    }

    const codeChallenge =
      typeof rawParams.codeChallenge === 'string' ? rawParams.codeChallenge.trim() : '';
    if (!/^[A-Za-z0-9_-]{43,128}$/.test(codeChallenge)) {
      throw new OAuthProtocolError(
        400,
        'invalid_request',
        'A valid S256 PKCE code_challenge is required.',
        true,
        redirectUri,
        rawState
      );
    }

    const rawScope = typeof rawParams.scope === 'string' ? rawParams.scope.trim() : '';
    const requestedScopes = Array.from(
      new Set(
        rawScope
          .split(/\s+/)
          .map((s) => s.trim())
          .filter(Boolean)
      )
    );
    if (requestedScopes.length === 0 || !requestedScopes.includes('openid')) {
      throw new OAuthProtocolError(
        400,
        'invalid_scope',
        'Requested scope must include "openid".',
        true,
        redirectUri,
        rawState
      );
    }
    const disallowed = requestedScopes.filter((s) => !client.allowedScopes.includes(s));
    if (disallowed.length > 0) {
      throw new OAuthProtocolError(
        400,
        'invalid_scope',
        `Unsupported or disallowed scopes requested: ${disallowed.join(', ')}.`,
        true,
        redirectUri,
        rawState
      );
    }

    let nonce: string | null = null;
    if (rawParams.nonce !== undefined && rawParams.nonce !== '') {
      if (typeof rawParams.nonce !== 'string' || rawParams.nonce.trim().length > 256) {
        throw new OAuthProtocolError(
          400,
          'invalid_request',
          'Invalid OIDC nonce parameter.',
          true,
          redirectUri,
          rawState
        );
      }
      nonce = rawParams.nonce.trim();
    }

    let prompt: 'none' | 'login' | 'consent' | null = null;
    if (rawParams.prompt !== undefined && rawParams.prompt !== '') {
      const p = typeof rawParams.prompt === 'string' ? rawParams.prompt.trim() : '';
      if (!SUPPORTED_PROMPTS.has(p)) {
        throw new OAuthProtocolError(
          400,
          'invalid_request',
          'Unsupported prompt parameter.',
          true,
          redirectUri,
          rawState
        );
      }
      prompt = p as 'none' | 'login' | 'consent';
    }

    return {
      client,
      redirectUri,
      responseType: 'code',
      scopes: requestedScopes,
      state: rawState,
      codeChallenge,
      codeChallengeMethod: 'S256',
      nonce,
      prompt,
    };
  }

  async resolveAuthenticatedSessionFromRequest(req: Request): Promise<{
    userId: string;
    sessionId: string;
    emailVerified: boolean;
  } | null> {
    if (!this.databaseService.isConfigured()) return null;
    const cookies = (req.cookies ?? {}) as Record<string, unknown>;
    const cookieToken =
      typeof cookies[this.config.sessionCookieName] === 'string'
        ? String(cookies[this.config.sessionCookieName]).trim()
        : '';

    if (!cookieToken) return null;

    const prisma = this.databaseService.getClient();
    const tokenHash = hashSessionToken(this.config.sessionSecret, cookieToken);
    const now = new Date();

    const session = await prisma.session.findUnique({
      where: { tokenHash },
      select: {
        id: true,
        userId: true,
        revokedAt: true,
        expiresAt: true,
        user: {
          select: {
            status: true,
            emails: {
              where: { isPrimary: true },
              take: 1,
              select: { verifiedAt: true },
            },
          },
        },
      },
    });

    if (
      !session ||
      session.revokedAt !== null ||
      session.expiresAt <= now ||
      !session.user ||
      session.user.status !== 'active'
    ) {
      return null;
    }

    return {
      userId: session.userId,
      sessionId: session.id,
      emailVerified: Boolean(session.user.emails[0]?.verifiedAt),
    };
  }

  async checkUserAccessAndConsent(params: {
    userId: string;
    clientDbId: string;
    requestedScopes: string[];
  }): Promise<AccessAndConsentCheckResult> {
    this.ensureDb();
    const prisma = this.databaseService.getClient();

    const [access, consent] = await Promise.all([
      prisma.userAppAccess.findUnique({
        where: {
          userId_clientId: { userId: params.userId, clientId: params.clientDbId },
        },
        select: { accessStatus: true },
      }),
      prisma.userConsent.findUnique({
        where: {
          userId_clientId: { userId: params.userId, clientId: params.clientDbId },
        },
        select: { status: true, grantedScopes: true },
      }),
    ]);

    const accessBlocked = Boolean(access && access.accessStatus !== 'active');
    const existingGrantedScopes = consent?.grantedScopes ?? [];
    const hasSufficientConsent = Boolean(
      consent &&
        consent.status === 'active' &&
        params.requestedScopes.every((s) => existingGrantedScopes.includes(s))
    );

    return {
      accessBlocked,
      hasSufficientConsent,
      hasAccessRecord: Boolean(access),
      existingConsentStatus: consent?.status ?? null,
      existingGrantedScopes,
    };
  }

  async issueAuthorizationCode(params: {
    validated: ValidatedAuthorizeParams;
    userId: string;
    sessionId: string;
    grantConsent: boolean;
    req: Request;
    precheckedAccess?: AccessAndConsentCheckResult;
  }): Promise<string> {
    this.ensureDb();
    const prisma = this.databaseService.getClient();
    const now = new Date();
    const deviceCtx = parseDeviceContext(reqForContext(params.req), this.config.sessionSecret);

    const accessCheck =
      params.precheckedAccess ??
      (await this.checkUserAccessAndConsent({
        userId: params.userId,
        clientDbId: params.validated.client.id,
        requestedScopes: params.validated.scopes,
      }));

    if (accessCheck.accessBlocked) {
      throw new OAuthProtocolError(
        403,
        'access_denied',
        'Access to this application has been suspended or revoked.',
        true,
        params.validated.redirectUri,
        params.validated.state
      );
    }

    const rawCode = generateOpaqueToken(32);
    const codeHash = this.hashCode(rawCode);
    const expiresAt = new Date(now.getTime() + OAUTH_AUTHORIZATION_CODE_TTL_MS);

    const writes: Array<Promise<unknown>> = [];

    if (params.grantConsent) {
      const mergedScopes =
        accessCheck.existingConsentStatus === 'active'
          ? Array.from(
              new Set([...accessCheck.existingGrantedScopes, ...params.validated.scopes])
            )
          : [...params.validated.scopes];

      writes.push(
        prisma.userConsent.upsert({
          where: {
            userId_clientId: {
              userId: params.userId,
              clientId: params.validated.client.id,
            },
          },
          create: {
            userId: params.userId,
            clientId: params.validated.client.id,
            grantedScopes: mergedScopes,
            status: 'active',
            grantedAt: now,
            lastUsedAt: now,
          },
          update: {
            grantedScopes: mergedScopes,
            status: 'active',
            revokedAt: null,
            lastUsedAt: now,
          },
        })
      );
    } else if (!params.validated.client.isFirstParty) {
      writes.push(
        prisma.userConsent.updateMany({
          where: {
            userId: params.userId,
            clientId: params.validated.client.id,
            status: 'active',
          },
          data: { lastUsedAt: now },
        })
      );
    }

    if (!accessCheck.hasAccessRecord) {
      writes.push(
        prisma.userAppAccess.upsert({
          where: {
            userId_clientId: {
              userId: params.userId,
              clientId: params.validated.client.id,
            },
          },
          create: {
            userId: params.userId,
            clientId: params.validated.client.id,
            accessStatus: 'active',
            provisionedAt: now,
            lastAccessedAt: now,
          },
          update: {
            lastAccessedAt: now,
          },
        })
      );
    } else if (!params.validated.client.isFirstParty) {
      writes.push(
        prisma.userAppAccess.update({
          where: {
            userId_clientId: {
              userId: params.userId,
              clientId: params.validated.client.id,
            },
          },
          data: { lastAccessedAt: now },
        })
      );
    }

    writes.push(
      prisma.oAuthAuthorizationCode.create({
        data: {
          codeHash,
          clientId: params.validated.client.id,
          userId: params.userId,
          sessionId: params.sessionId,
          redirectUri: params.validated.redirectUri,
          scopes: params.validated.scopes,
          codeChallenge: params.validated.codeChallenge,
          codeChallengeMethod: 'S256',
          nonce: params.validated.nonce,
          state: params.validated.state,
          expiresAt,
        },
      }),
      prisma.securityAuditLog.create({
        data: {
          userId: params.userId,
          actorType: 'user',
          eventType: 'OAuth authorization code issued',
          outcome: 'Success',
          clientId: params.validated.client.id,
          ipAddress: deviceCtx.ipAddress,
          userAgent: deviceCtx.userAgent,
          deviceSummary: deviceCtx.deviceName,
          metadata: {
            scopes: params.validated.scopes,
          },
        },
      })
    );

    await prisma.$transaction(writes as any);

    return buildOAuthRedirectUrl(params.validated.redirectUri, {
      code: rawCode,
      state: params.validated.state,
    });
  }

  parseTokenEndpointClientCredentials(req: Request): ParsedClientCredentials {
    const authHeader = req.header('authorization') || '';
    const basicCreds = authHeader.trim() ? parseBasicAuthorizationHeader(authHeader) : null;

    if (authHeader.trim() && !basicCreds) {
      throw new OAuthProtocolError(
        401,
        'invalid_client',
        'Malformed Authorization header for client authentication.'
      );
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const bodyClientId =
      typeof body.client_id === 'string' ? body.client_id.trim() : '';
    const bodyClientSecret =
      typeof body.client_secret === 'string' ? body.client_secret : '';

    if (basicCreds && bodyClientSecret) {
      throw new OAuthProtocolError(
        400,
        'invalid_request',
        'Client must not use multiple authentication methods in the same request.'
      );
    }

    if (basicCreds && bodyClientId && basicCreds.clientId !== bodyClientId) {
      throw new OAuthProtocolError(
        401,
        'invalid_client',
        'Mismatched client_id between Basic Authorization header and request body.'
      );
    }

    if (basicCreds) {
      return {
        clientId: basicCreds.clientId,
        clientSecret: basicCreds.clientSecret,
        authMethod: 'client_secret_basic',
      };
    }

    if (!bodyClientId) {
      throw new OAuthProtocolError(
        401,
        'invalid_client',
        'Missing client_id for client authentication.'
      );
    }

    if (bodyClientSecret) {
      return {
        clientId: bodyClientId,
        clientSecret: bodyClientSecret,
        authMethod: 'client_secret_post',
      };
    }

    return {
      clientId: bodyClientId,
      authMethod: 'none',
    };
  }

  private async authenticateOAuthClient(req: Request) {
    this.ensureDb();
    const prisma = this.databaseService.getClient();
    const creds = this.parseTokenEndpointClientCredentials(req);
    const now = new Date();

    const client = await prisma.oAuthClient.findUnique({
      where: { clientId: creds.clientId },
      include: {
        credentials: {
          where: {
            revokedAt: null,
            OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
          },
          select: {
            id: true,
            secretHash: true,
            expiresAt: true,
          },
        },
      },
    });

    if (!client || client.status !== 'active') {
      throw new OAuthProtocolError(
        401,
        'invalid_client',
        'Unknown or inactive OAuth client.'
      );
    }

    if (client.clientType === 'confidential') {
      if (!creds.clientSecret) {
        throw new OAuthProtocolError(
          401,
          'invalid_client',
          'Confidential client authentication requires a valid client_secret.'
        );
      }

      const activeCredentials = ((client as any).credentials ?? []).filter(
        (cred: { secretHash: string; revokedAt?: Date | null; expiresAt?: Date | null }) =>
          !cred.revokedAt && (!cred.expiresAt || cred.expiresAt > now)
      );
      const candidateHashes: string[] = [
        ...activeCredentials.map((cred: { secretHash: string }) => cred.secretHash),
        ...((client as any).clientSecretHash ? [String((client as any).clientSecretHash)] : []),
      ];

      let validSecret = false;
      for (const secretHash of candidateHashes) {
        const cacheKey = this.computeVerifiedSecretCacheKey(secretHash, creds.clientSecret);
        if (this.verifiedSecretCache.has(cacheKey)) {
          validSecret = true;
          break;
        }
      }

      if (!validSecret) {
        for (const secretHash of candidateHashes) {
          const match = await verifyPasswordArgon2id(secretHash, creds.clientSecret);
          if (match) {
            this.rememberVerifiedSecret(
              this.computeVerifiedSecretCacheKey(secretHash, creds.clientSecret)
            );
            validSecret = true;
            break;
          }
        }
      }

      if (!validSecret) {
        const deviceCtx = parseDeviceContext(req, this.config.sessionSecret);
        await prisma.securityAuditLog.create({
          data: {
            actorType: 'client',
            eventType: 'OAuth client authentication failed',
            outcome: 'Blocked',
            clientId: client.id,
            ipAddress: deviceCtx.ipAddress,
            userAgent: deviceCtx.userAgent,
            deviceSummary: deviceCtx.deviceName,
            metadata: {
              authMethod: creds.authMethod,
            },
          },
        });
        throw new OAuthProtocolError(
          401,
          'invalid_client',
          'Invalid client credentials.'
        );
      }
    } else {
      // Public clients MUST NOT authenticate with a confidential client_secret
      if (creds.clientSecret !== undefined) {
        throw new OAuthProtocolError(
          401,
          'invalid_client',
          'Public clients cannot authenticate using a client_secret.'
        );
      }
    }

    return client;
  }

  private buildScopeFilteredUserClaims(params: {
    user: {
      id: string;
      opastarEmail: string;
      displayName: string;
      avatarUrl: string | null;
      usernameRecord: { username: string } | null;
      emails: Array<{ email: string; verifiedAt: Date | null }>;
    };
    scopes: string[];
  }): Record<string, unknown> {
    const claims: Record<string, unknown> = {
      sub: params.user.id,
    };

    if (params.scopes.includes('profile')) {
      claims.name = params.user.displayName;
      if (params.user.usernameRecord?.username) {
        claims.preferred_username = params.user.usernameRecord.username;
      }
      if (params.user.avatarUrl) {
        claims.picture = params.user.avatarUrl;
      }
    }

    if (params.scopes.includes('email')) {
      const primaryEmail = params.user.emails[0];
      claims.email = primaryEmail?.email ?? params.user.opastarEmail;
      claims.email_verified = Boolean(primaryEmail?.verifiedAt);
    }

    return claims;
  }

  private async signAccessAndIdTokens(params: {
    user: {
      id: string;
      opastarEmail: string;
      displayName: string;
      avatarUrl: string | null;
      usernameRecord: { username: string } | null;
      emails: Array<{ email: string; verifiedAt: Date | null }>;
    };
    clientId: string;
    scopes: string[];
    authTimeEpochSeconds: number;
    nonce?: string | null;
    signingKey?: {
      kid: string;
      privateKeyPem: string;
      publicJwk: Record<string, unknown>;
    } | null;
  }): Promise<{
    accessToken: string;
    idToken: string;
    expiresIn: number;
  }> {
    const signingKey = params.signingKey ?? (await this.getOrCreateActiveSigningKey());
    const nowEpoch = Math.floor(Date.now() / 1000);
    const issuer = this.getIssuer();

    const accessToken = signEdDsaJwt({
      kid: signingKey.kid,
      privateKeyPem: signingKey.privateKeyPem,
      payload: {
        iss: issuer,
        sub: params.user.id,
        aud: params.clientId,
        client_id: params.clientId,
        scope: params.scopes.join(' '),
        token_use: 'access',
        jti: crypto.randomUUID(),
        iat: nowEpoch,
        exp: nowEpoch + OAUTH_ACCESS_TOKEN_TTL_SECONDS,
      },
    });

    const userClaims = this.buildScopeFilteredUserClaims({
      user: params.user,
      scopes: params.scopes,
    });

    const idTokenPayload: Record<string, unknown> = {
      ...userClaims,
      iss: issuer,
      aud: params.clientId,
      azp: params.clientId,
      auth_time: params.authTimeEpochSeconds,
      iat: nowEpoch,
      exp: nowEpoch + OAUTH_ID_TOKEN_TTL_SECONDS,
    };

    if (params.nonce) {
      idTokenPayload.nonce = params.nonce;
    }

    const idToken = signEdDsaJwt({
      kid: signingKey.kid,
      privateKeyPem: signingKey.privateKeyPem,
      payload: idTokenPayload,
    });

    return {
      accessToken,
      idToken,
      expiresIn: OAUTH_ACCESS_TOKEN_TTL_SECONDS,
    };
  }

  async handleTokenRequest(req: Request): Promise<Record<string, unknown>> {
    this.ensureDb();
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const grantType = typeof body.grant_type === 'string' ? body.grant_type.trim() : '';

    if (grantType === 'authorization_code') {
      const rawCode = typeof body.code === 'string' ? body.code.trim() : '';
      const redirectUri = typeof body.redirect_uri === 'string' ? body.redirect_uri.trim() : '';
      const codeVerifier =
        typeof body.code_verifier === 'string' ? body.code_verifier.trim() : '';
      const prisma = this.databaseService.getClient();
      const canPrefetch = Boolean(rawCode && redirectUri && codeVerifier);

      const [client, prefetchedCodeRow, prefetchedSigningKey] = await Promise.all([
        this.authenticateOAuthClient(req),
        canPrefetch
          ? prisma.oAuthAuthorizationCode.findUnique({
              where: { codeHash: this.hashCode(rawCode) },
              include: {
                session: {
                  select: {
                    id: true,
                    lastReauthAt: true,
                    createdAt: true,
                  },
                },
                user: {
                  select: {
                    id: true,
                    opastarEmail: true,
                    displayName: true,
                    avatarUrl: true,
                    status: true,
                    usernameRecord: { select: { username: true } },
                    emails: {
                      where: { isPrimary: true },
                      take: 1,
                      select: { email: true, verifiedAt: true },
                    },
                  },
                },
              },
            })
          : Promise.resolve(null),
        canPrefetch ? this.getOrCreateActiveSigningKey().catch(() => null) : Promise.resolve(null),
      ]);

      return this.exchangeAuthorizationCode(
        req,
        client,
        body,
        prefetchedCodeRow,
        prefetchedSigningKey
      );
    }

    if (grantType === 'refresh_token') {
      const rawRefresh =
        typeof body.refresh_token === 'string' ? body.refresh_token.trim() : '';
      const prisma = this.databaseService.getClient();
      const [client, prefetchedSigningKey] = await Promise.all([
        this.authenticateOAuthClient(req),
        rawRefresh ? this.getOrCreateActiveSigningKey().catch(() => null) : Promise.resolve(null),
      ]);
      void prisma;
      return this.exchangeRefreshToken(req, client, body, prefetchedSigningKey);
    }

    await this.authenticateOAuthClient(req);
    throw new OAuthProtocolError(
      400,
      'unsupported_grant_type',
      'Only authorization_code and refresh_token grant types are supported.'
    );
  }

  private async exchangeAuthorizationCode(
    req: Request,
    client: {
      id: string;
      clientId: string;
      clientType: 'public' | 'confidential';
    },
    body: Record<string, unknown>,
    prefetchedCodeRow?: any,
    prefetchedSigningKey?: {
      kid: string;
      privateKeyPem: string;
      publicJwk: Record<string, unknown>;
    } | null
  ): Promise<Record<string, unknown>> {
    const prisma = this.databaseService.getClient();
    const rawCode = typeof body.code === 'string' ? body.code.trim() : '';
    const redirectUri = typeof body.redirect_uri === 'string' ? body.redirect_uri.trim() : '';
    const codeVerifier = typeof body.code_verifier === 'string' ? body.code_verifier.trim() : '';

    if (!rawCode || !redirectUri || !codeVerifier) {
      throw new OAuthProtocolError(
        400,
        'invalid_request',
        'code, redirect_uri, and PKCE code_verifier are required.'
      );
    }

    const codeHash = this.hashCode(rawCode);
    const now = new Date();
    const deviceCtx = parseDeviceContext(req, this.config.sessionSecret);

    const codeRow =
      prefetchedCodeRow !== undefined
        ? prefetchedCodeRow
        : await prisma.oAuthAuthorizationCode.findUnique({
            where: { codeHash },
            include: {
              session: {
                select: {
                  id: true,
                  lastReauthAt: true,
                  createdAt: true,
                },
              },
              user: {
                select: {
                  id: true,
                  opastarEmail: true,
                  displayName: true,
                  avatarUrl: true,
                  status: true,
                  usernameRecord: { select: { username: true } },
                  emails: {
                    where: { isPrimary: true },
                    take: 1,
                    select: { email: true, verifiedAt: true },
                  },
                },
              },
            },
          });

    if (!codeRow) {
      throw new OAuthProtocolError(400, 'invalid_grant', 'Invalid authorization code.');
    }

    if (codeRow.clientId !== client.id) {
      throw new OAuthProtocolError(
        400,
        'invalid_grant',
        'Authorization code was not issued to this client.'
      );
    }

    if (codeRow.redirectUri !== redirectUri) {
      throw new OAuthProtocolError(
        400,
        'invalid_grant',
        'redirect_uri does not match the authorization request.'
      );
    }

    if (codeRow.consumedAt !== null) {
      // Authorization code replay detected: revoke active refresh tokens in this session/client
      await prisma.$transaction([
        prisma.oAuthRefreshToken.updateMany({
          where: {
            userId: codeRow.userId,
            clientId: client.id,
            sessionId: codeRow.sessionId,
            revokedAt: null,
          },
          data: {
            revokedAt: now,
            revokedReason: 'auth_code_replay',
          },
        }),
        prisma.securityAuditLog.create({
          data: {
            userId: codeRow.userId,
            actorType: 'client',
            eventType: 'OAuth authorization code replay detected',
            outcome: 'Blocked',
            clientId: client.id,
            ipAddress: deviceCtx.ipAddress,
            userAgent: deviceCtx.userAgent,
            deviceSummary: deviceCtx.deviceName,
          },
        }),
      ]);
      throw new OAuthProtocolError(
        400,
        'invalid_grant',
        'Authorization code has already been used.'
      );
    }

    if (codeRow.expiresAt <= now) {
      throw new OAuthProtocolError(
        400,
        'invalid_grant',
        'Authorization code has expired.'
      );
    }

    if (!verifyPkceS256(codeVerifier, codeRow.codeChallenge)) {
      throw new OAuthProtocolError(
        400,
        'invalid_grant',
        'Invalid PKCE code_verifier.'
      );
    }

    if (
      !codeRow.user ||
      codeRow.user.status !== 'active' ||
      !codeRow.user.emails[0]?.verifiedAt
    ) {
      throw new OAuthProtocolError(
        400,
        'invalid_grant',
        'User account is no longer active or verified.'
      );
    }

    const { accessBlocked } = await this.checkUserAccessAndConsent({
      userId: codeRow.userId,
      clientDbId: client.id,
      requestedScopes: codeRow.scopes,
    });
    if (accessBlocked) {
      throw new OAuthProtocolError(
        400,
        'invalid_grant',
        'Application access has been suspended or revoked.'
      );
    }

    const issueRefresh = codeRow.scopes.includes('offline_access');
    const rawRefreshToken = issueRefresh ? generateOpaqueToken(48) : null;
    const refreshTokenHash = rawRefreshToken ? this.hashRefreshToken(rawRefreshToken) : null;
    const familyId = crypto.randomUUID();

    await prisma.$transaction(async (tx) => {
      const updated = await tx.oAuthAuthorizationCode.updateMany({
        where: {
          id: codeRow.id,
          consumedAt: null,
        },
        data: {
          consumedAt: now,
        },
      });

      if (updated.count !== 1) {
        throw new OAuthProtocolError(
          400,
          'invalid_grant',
          'Authorization code has already been used.'
        );
      }

      const writes: Array<Promise<unknown>> = [
        tx.securityAuditLog.create({
          data: {
            userId: codeRow.userId,
            actorType: 'client',
            eventType: 'OAuth token issued',
            outcome: 'Success',
            clientId: client.id,
            ipAddress: deviceCtx.ipAddress,
            userAgent: deviceCtx.userAgent,
            deviceSummary: deviceCtx.deviceName,
            metadata: {
              grantType: 'authorization_code',
              scopes: codeRow.scopes,
            },
          },
        }),
      ];

      if (refreshTokenHash) {
        writes.push(
          tx.oAuthRefreshToken.create({
            data: {
              tokenHash: refreshTokenHash,
              familyId,
              parentTokenId: null,
              clientId: client.id,
              userId: codeRow.userId,
              sessionId: codeRow.sessionId,
              scopes: codeRow.scopes,
              expiresAt: new Date(now.getTime() + OAUTH_REFRESH_TOKEN_TTL_MS),
            },
          })
        );
      }

      await Promise.all(writes);
    });

    const authTimeEpoch = Math.floor(
      (codeRow.session?.lastReauthAt ?? codeRow.session?.createdAt ?? now).getTime() / 1000
    );

    const signed = await this.signAccessAndIdTokens({
      user: codeRow.user,
      clientId: client.clientId,
      scopes: codeRow.scopes,
      authTimeEpochSeconds: authTimeEpoch,
      nonce: codeRow.nonce,
      signingKey: prefetchedSigningKey,
    });

    return {
      access_token: signed.accessToken,
      token_type: 'Bearer',
      expires_in: signed.expiresIn,
      scope: codeRow.scopes.join(' '),
      id_token: signed.idToken,
      ...(rawRefreshToken ? { refresh_token: rawRefreshToken } : {}),
    };
  }

  private async exchangeRefreshToken(
    req: Request,
    client: {
      id: string;
      clientId: string;
    },
    body: Record<string, unknown>,
    prefetchedSigningKey?: {
      kid: string;
      privateKeyPem: string;
      publicJwk: Record<string, unknown>;
    } | null
  ): Promise<Record<string, unknown>> {
    const prisma = this.databaseService.getClient();
    const rawRefresh = typeof body.refresh_token === 'string' ? body.refresh_token.trim() : '';
    if (!rawRefresh) {
      throw new OAuthProtocolError(400, 'invalid_request', 'Missing refresh_token.');
    }

    const tokenHash = this.hashRefreshToken(rawRefresh);
    const now = new Date();
    const deviceCtx = parseDeviceContext(req, this.config.sessionSecret);

    const tokenRow = await prisma.oAuthRefreshToken.findUnique({
      where: { tokenHash },
      include: {
        session: {
          select: {
            lastReauthAt: true,
            createdAt: true,
          },
        },
        user: {
          select: {
            id: true,
            opastarEmail: true,
            displayName: true,
            avatarUrl: true,
            status: true,
            usernameRecord: { select: { username: true } },
            emails: {
              where: { isPrimary: true },
              take: 1,
              select: { email: true, verifiedAt: true },
            },
          },
        },
      },
    });

    if (!tokenRow) {
      throw new OAuthProtocolError(400, 'invalid_grant', 'Invalid refresh token.');
    }

    if (tokenRow.clientId !== client.id) {
      throw new OAuthProtocolError(
        400,
        'invalid_grant',
        'Refresh token was not issued to this client.'
      );
    }

    if (tokenRow.revokedAt !== null) {
      // Refresh token reuse detection -> revoke entire token family!
      await prisma.$transaction([
        prisma.oAuthRefreshToken.updateMany({
          where: {
            familyId: tokenRow.familyId,
            revokedAt: null,
          },
          data: {
            revokedAt: now,
            revokedReason: 'reuse_detected',
          },
        }),
        prisma.securityAuditLog.create({
          data: {
            userId: tokenRow.userId,
            actorType: 'client',
            eventType: 'OAuth refresh token reuse detected',
            outcome: 'Blocked',
            clientId: client.id,
            ipAddress: deviceCtx.ipAddress,
            userAgent: deviceCtx.userAgent,
            deviceSummary: deviceCtx.deviceName,
            metadata: {
              familyId: tokenRow.familyId,
            },
          },
        }),
      ]);

      throw new OAuthProtocolError(
        400,
        'invalid_grant',
        'Refresh token has been revoked.'
      );
    }

    if (tokenRow.expiresAt <= now) {
      throw new OAuthProtocolError(400, 'invalid_grant', 'Refresh token has expired.');
    }

    // Scope downscoping check (cannot escalate beyond granted scopes)
    let grantedScopes = [...tokenRow.scopes];
    if (typeof body.scope === 'string' && body.scope.trim()) {
      const requested = Array.from(
        new Set(
          body.scope
            .trim()
            .split(/\s+/)
            .filter(Boolean)
        )
      );
      const unauthorized = requested.filter((s) => !tokenRow.scopes.includes(s));
      if (unauthorized.length > 0 || !requested.includes('openid')) {
        throw new OAuthProtocolError(
          400,
          'invalid_scope',
          'Requested scope exceeds original grant.'
        );
      }
      grantedScopes = requested;
    }

    if (
      !tokenRow.user ||
      tokenRow.user.status !== 'active' ||
      !tokenRow.user.emails[0]?.verifiedAt
    ) {
      throw new OAuthProtocolError(
        400,
        'invalid_grant',
        'User account is no longer active or verified.'
      );
    }

    const { accessBlocked, hasSufficientConsent } = await this.checkUserAccessAndConsent({
      userId: tokenRow.userId,
      clientDbId: client.id,
      requestedScopes: grantedScopes,
    });
    if (accessBlocked || !hasSufficientConsent) {
      throw new OAuthProtocolError(
        400,
        'invalid_grant',
        'Application access or user consent has been revoked.'
      );
    }

    const newRawRefreshToken = generateOpaqueToken(48);
    const newRefreshTokenHash = this.hashRefreshToken(newRawRefreshToken);

    await prisma.$transaction(async (tx) => {
      const updated = await tx.oAuthRefreshToken.updateMany({
        where: {
          id: tokenRow.id,
          revokedAt: null,
        },
        data: {
          revokedAt: now,
          revokedReason: 'rotated',
        },
      });

      if (updated.count !== 1) {
        await tx.oAuthRefreshToken.updateMany({
          where: {
            familyId: tokenRow.familyId,
            revokedAt: null,
          },
          data: {
            revokedAt: now,
            revokedReason: 'reuse_detected',
          },
        });
        throw new OAuthProtocolError(
          400,
          'invalid_grant',
          'Refresh token reuse detected.'
        );
      }

      await Promise.all([
        tx.oAuthRefreshToken.create({
          data: {
            tokenHash: newRefreshTokenHash,
            familyId: tokenRow.familyId,
            parentTokenId: tokenRow.id,
            clientId: client.id,
            userId: tokenRow.userId,
            sessionId: tokenRow.sessionId,
            scopes: grantedScopes,
            expiresAt: new Date(now.getTime() + OAUTH_REFRESH_TOKEN_TTL_MS),
          },
        }),
        tx.securityAuditLog.create({
          data: {
            userId: tokenRow.userId,
            actorType: 'client',
            eventType: 'OAuth refresh token rotated',
            outcome: 'Success',
            clientId: client.id,
            ipAddress: deviceCtx.ipAddress,
            userAgent: deviceCtx.userAgent,
            deviceSummary: deviceCtx.deviceName,
            metadata: {
              familyId: tokenRow.familyId,
              scopes: grantedScopes,
            },
          },
        }),
      ]);
    });

    const authTimeEpoch = Math.floor(
      (tokenRow.session?.lastReauthAt ?? tokenRow.session?.createdAt ?? now).getTime() / 1000
    );

    const signed = await this.signAccessAndIdTokens({
      user: tokenRow.user,
      clientId: client.clientId,
      scopes: grantedScopes,
      authTimeEpochSeconds: authTimeEpoch,
      signingKey: prefetchedSigningKey,
    });

    return {
      access_token: signed.accessToken,
      token_type: 'Bearer',
      expires_in: signed.expiresIn,
      scope: grantedScopes.join(' '),
      id_token: signed.idToken,
      refresh_token: newRawRefreshToken,
    };
  }

  async revokeToken(req: Request): Promise<void> {
    this.ensureDb();
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const rawToken = typeof body.token === 'string' ? body.token.trim() : '';
    const prisma = this.databaseService.getClient();

    const [client, existing] = await Promise.all([
      this.authenticateOAuthClient(req),
      rawToken
        ? prisma.oAuthRefreshToken.findUnique({
            where: { tokenHash: this.hashRefreshToken(rawToken) },
            select: {
              id: true,
              familyId: true,
              clientId: true,
              userId: true,
            },
          })
        : Promise.resolve(null),
    ]);

    if (!rawToken) {
      throw new OAuthProtocolError(400, 'invalid_request', 'Missing token parameter.');
    }

    const now = new Date();
    const deviceCtx = parseDeviceContext(req, this.config.sessionSecret);

    if (existing && existing.clientId === client.id) {
      await prisma.$transaction([
        prisma.oAuthRefreshToken.updateMany({
          where: {
            familyId: existing.familyId,
            revokedAt: null,
          },
          data: {
            revokedAt: now,
            revokedReason: 'client_revoked',
          },
        }),
        prisma.securityAuditLog.create({
          data: {
            userId: existing.userId,
            actorType: 'client',
            eventType: 'OAuth refresh token revoked',
            outcome: 'Success',
            clientId: client.id,
            ipAddress: deviceCtx.ipAddress,
            userAgent: deviceCtx.userAgent,
            deviceSummary: deviceCtx.deviceName,
          },
        }),
      ]);
    }
  }

  private async resolveSigningKeyByKid(kid: string): Promise<{
    kid: string;
    status: string;
    publicJwk: Record<string, unknown>;
  } | null> {
    const prisma = this.databaseService.getClient();
    const cachedKey = this.publicKeyByKidCache.get(kid);
    if (cachedKey && Date.now() - cachedKey.cachedAtMs < SIGNING_KEY_CACHE_TTL_MS) {
      return {
        kid,
        status: cachedKey.status,
        publicJwk: cachedKey.publicJwk,
      };
    }

    const dbKey = await prisma.oidcSigningKey.findUnique({
      where: { kid },
      select: {
        kid: true,
        status: true,
        publicJwk: true,
      },
    });
    if (!dbKey) {
      return null;
    }

    const resolved = {
      kid: dbKey.kid,
      status: dbKey.status,
      publicJwk: dbKey.publicJwk as Record<string, unknown>,
    };
    if (['active', 'verify_only'].includes(dbKey.status)) {
      if (this.publicKeyByKidCache.size >= 64) {
        const oldest = this.publicKeyByKidCache.keys().next().value;
        if (oldest) this.publicKeyByKidCache.delete(oldest);
      }
      this.publicKeyByKidCache.set(kid, {
        status: dbKey.status,
        publicJwk: resolved.publicJwk,
        cachedAtMs: Date.now(),
      });
    }
    return resolved;
  }

  private async verifyIdTokenHint(rawHint: string): Promise<{
    sub: string;
    clientId: string;
  }> {
    const token = rawHint.trim();
    const segments = token.split('.');
    if (segments.length !== 3) {
      throw new OAuthProtocolError(400, 'invalid_request', 'Malformed id_token_hint.');
    }

    let header: { alg?: string; kid?: string };
    try {
      header = JSON.parse(Buffer.from(segments[0], 'base64url').toString('utf8')) as {
        alg?: string;
        kid?: string;
      };
    } catch {
      throw new OAuthProtocolError(400, 'invalid_request', 'Malformed id_token_hint header.');
    }

    if (header.alg !== 'EdDSA' || !header.kid) {
      throw new OAuthProtocolError(
        400,
        'invalid_request',
        'Unsupported id_token_hint signing algorithm or missing key ID.'
      );
    }

    const signingKey = await this.resolveSigningKeyByKid(header.kid);
    if (!signingKey || !['active', 'verify_only'].includes(signingKey.status)) {
      throw new OAuthProtocolError(
        400,
        'invalid_request',
        'Unknown or retired id_token_hint signing key.'
      );
    }

    let payload: Record<string, unknown>;
    try {
      const verified = verifyEdDsaJwt({
        token,
        publicJwk: signingKey.publicJwk as crypto.JsonWebKey & {
          kty: 'OKP';
          crv: 'Ed25519';
          x: string;
        },
        expectedIssuer: this.getIssuer(),
        ignoreExpiration: true,
      });
      payload = verified.payload;
    } catch (err) {
      throw new OAuthProtocolError(
        400,
        'invalid_request',
        err instanceof Error ? err.message : 'Invalid id_token_hint signature.'
      );
    }

    if (payload.token_use === 'access') {
      throw new OAuthProtocolError(
        400,
        'invalid_request',
        'id_token_hint must be an ID token, not an access token.'
      );
    }

    const sub = typeof payload.sub === 'string' ? payload.sub.trim() : '';
    const azp = typeof payload.azp === 'string' ? payload.azp.trim() : '';
    const aud =
      typeof payload.aud === 'string'
        ? payload.aud.trim()
        : Array.isArray(payload.aud) && typeof payload.aud[0] === 'string'
          ? payload.aud[0].trim()
          : '';
    const clientId = azp || aud;

    if (!sub || !clientId) {
      throw new OAuthProtocolError(
        400,
        'invalid_request',
        'id_token_hint is missing required subject or audience claims.'
      );
    }

    return { sub, clientId };
  }

  async handleEndSessionRequest(
    req: Request,
    rawParams: {
      idTokenHint?: unknown;
      postLogoutRedirectUri?: unknown;
      state?: unknown;
      clientId?: unknown;
    }
  ): Promise<{ redirectUrl: string; clearCookies: boolean; revokedSession: boolean }> {
    this.ensureDb();

    const fetchDest = (req.header('sec-fetch-dest') || '').trim().toLowerCase();
    if (
      fetchDest &&
      ['image', 'script', 'style', 'font', 'audio', 'video'].includes(fetchDest)
    ) {
      throw new OAuthProtocolError(
        400,
        'invalid_request',
        'Logout endpoint cannot be invoked as a subresource.'
      );
    }

    const idTokenHint =
      typeof rawParams.idTokenHint === 'string' ? rawParams.idTokenHint.trim() : '';
    const postLogoutRedirectUri =
      typeof rawParams.postLogoutRedirectUri === 'string'
        ? rawParams.postLogoutRedirectUri.trim()
        : '';
    const state = typeof rawParams.state === 'string' ? rawParams.state.trim() : '';
    const clientIdParam =
      typeof rawParams.clientId === 'string' ? rawParams.clientId.trim() : '';

    if (state.length > 256) {
      throw new OAuthProtocolError(
        400,
        'invalid_request',
        'Invalid state parameter length.'
      );
    }

    const [verifiedHint, session] = await Promise.all([
      idTokenHint ? this.verifyIdTokenHint(idTokenHint) : Promise.resolve(null),
      this.resolveAuthenticatedSessionFromRequest(req).catch(() => null),
    ]);

    if (verifiedHint && clientIdParam && verifiedHint.clientId !== clientIdParam) {
      throw new OAuthProtocolError(
        400,
        'invalid_request',
        'client_id does not match id_token_hint.'
      );
    }

    const effectiveClientId = verifiedHint?.clientId || clientIdParam;
    let client = effectiveClientId
      ? await this.getActiveAuthorizeClient(effectiveClientId)
      : null;

    if (!client && postLogoutRedirectUri) {
      for (const firstPartyClientId of ['opastar-web', 'kespend']) {
        const candidate = await this.getActiveAuthorizeClient(firstPartyClientId);
        if (
          candidate &&
          candidate.isFirstParty &&
          isValidRegisteredPostLogoutRedirectUri(
            postLogoutRedirectUri,
            candidate.postLogoutRedirectUris,
            !this.config.isProduction
          )
        ) {
          client = candidate;
          break;
        }
      }
    }

    if (postLogoutRedirectUri) {
      if (!client) {
        throw new OAuthProtocolError(
          400,
          'invalid_request',
          'post_logout_redirect_uri requires an active client_id or id_token_hint.'
        );
      }

      if (!verifiedHint && !client.isFirstParty) {
        throw new OAuthProtocolError(
          400,
          'invalid_request',
          'Third-party post_logout_redirect_uri requires a valid id_token_hint.'
        );
      }

      if (
        !isValidRegisteredPostLogoutRedirectUri(
          postLogoutRedirectUri,
          client.postLogoutRedirectUris,
          !this.config.isProduction
        )
      ) {
        throw new OAuthProtocolError(
          400,
          'invalid_request',
          'Invalid or unregistered post_logout_redirect_uri.'
        );
      }
    }

    let clearCookies = false;
    let revokedSession = false;

    const prisma = this.databaseService.getClient();
    const now = new Date();
    const deviceCtx = parseDeviceContext(req, this.config.sessionSecret);

    if (session) {
      const hintMatchesUser = !verifiedHint || verifiedHint.sub === session.userId;
      if (hintMatchesUser) {
        await prisma.$transaction([
          prisma.session.update({
            where: { id: session.sessionId },
            data: { revokedAt: now },
          }),
          prisma.oAuthRefreshToken.updateMany({
            where: {
              userId: session.userId,
              sessionId: session.sessionId,
              revokedAt: null,
            },
            data: {
              revokedAt: now,
              revokedReason: 'oidc_end_session',
            },
          }),
          prisma.oAuthRefreshToken.updateMany({
            where: {
              userId: session.userId,
              ...(client ? { clientId: client.id } : {}),
              revokedAt: null,
            },
            data: {
              revokedAt: now,
              revokedReason: 'oidc_end_session',
            },
          }),
          prisma.securityAuditLog.create({
            data: {
              userId: session.userId,
              actorType: 'user',
              eventType: 'Signed out',
              outcome: 'Success',
              clientId: client?.id ?? null,
              ipAddress: deviceCtx.ipAddress,
              userAgent: deviceCtx.userAgent,
              deviceSummary: deviceCtx.deviceName,
              metadata: {
                via: 'oidc_end_session',
                requestedClientId: effectiveClientId || client?.clientId || null,
              },
            },
          }),
        ]);

        clearCookies = true;
        revokedSession = true;
      }
    } else if (verifiedHint) {
      await prisma.$transaction([
        prisma.oAuthRefreshToken.updateMany({
          where: {
            userId: verifiedHint.sub,
            ...(client ? { clientId: client.id } : {}),
            revokedAt: null,
          },
          data: {
            revokedAt: now,
            revokedReason: 'oidc_end_session',
          },
        }),
        prisma.securityAuditLog.create({
          data: {
            userId: verifiedHint.sub,
            actorType: 'user',
            eventType: 'Signed out',
            outcome: 'Success',
            clientId: client?.id ?? null,
            ipAddress: deviceCtx.ipAddress,
            userAgent: deviceCtx.userAgent,
            deviceSummary: deviceCtx.deviceName,
            metadata: {
              via: 'oidc_end_session_hint',
              requestedClientId: effectiveClientId || client?.clientId || null,
            },
          },
        }),
      ]);
      clearCookies = true;
    } else {
      clearCookies = true;
    }

    const fallbackFirstPartyPostLogoutUri =
      !postLogoutRedirectUri &&
      client &&
      client.isFirstParty &&
      client.clientId !== 'accounts-portal' &&
      client.postLogoutRedirectUris.length > 0
        ? client.postLogoutRedirectUris[0]
        : '';

    const finalTargetUri = postLogoutRedirectUri || fallbackFirstPartyPostLogoutUri;
    const redirectUrl = finalTargetUri
      ? buildOAuthRedirectUrl(finalTargetUri, state ? { state } : {})
      : '/signed-out';

    return {
      redirectUrl,
      clearCookies,
      revokedSession,
    };
  }

  async getUserInfoFromBearerToken(bearerToken: string): Promise<Record<string, unknown>> {
    this.ensureDb();
    const token = bearerToken.trim();
    if (!token) {
      throw new OAuthProtocolError(401, 'invalid_token', 'Missing Bearer access token.');
    }

    const segments = token.split('.');
    if (segments.length !== 3) {
      throw new OAuthProtocolError(401, 'invalid_token', 'Malformed Bearer access token.');
    }

    let header: { alg?: string; kid?: string };
    try {
      header = JSON.parse(Buffer.from(segments[0], 'base64url').toString('utf8')) as {
        alg?: string;
        kid?: string;
      };
    } catch {
      throw new OAuthProtocolError(401, 'invalid_token', 'Malformed token header.');
    }

    if (header.alg !== 'EdDSA' || !header.kid) {
      throw new OAuthProtocolError(
        401,
        'invalid_token',
        'Unsupported token signing algorithm or missing key ID.'
      );
    }

    const prisma = this.databaseService.getClient();
    const signingKey = await this.resolveSigningKeyByKid(header.kid);

    if (!signingKey || !['active', 'verify_only'].includes(signingKey.status)) {
      throw new OAuthProtocolError(401, 'invalid_token', 'Unknown or retired signing key.');
    }

    let verifiedPayload: Record<string, unknown>;
    try {
      const verified = verifyEdDsaJwt({
        token,
        publicJwk: signingKey.publicJwk as crypto.JsonWebKey & {
          kty: 'OKP';
          crv: 'Ed25519';
          x: string;
        },
        expectedIssuer: this.getIssuer(),
      });
      verifiedPayload = verified.payload;
    } catch (err) {
      throw new OAuthProtocolError(
        401,
        'invalid_token',
        err instanceof Error ? err.message : 'Token verification failed.'
      );
    }

    if (verifiedPayload.token_use !== 'access') {
      throw new OAuthProtocolError(
        401,
        'invalid_token',
        'Token is not an OAuth access token.'
      );
    }

    const sub = typeof verifiedPayload.sub === 'string' ? verifiedPayload.sub : '';
    const clientId =
      typeof verifiedPayload.client_id === 'string' ? verifiedPayload.client_id : '';
    const aud = verifiedPayload.aud;
    const audMatchesClient = Array.isArray(aud)
      ? aud.includes(clientId)
      : aud === clientId;
    const scopeStr =
      typeof verifiedPayload.scope === 'string' ? verifiedPayload.scope : '';
    const scopes = scopeStr
      .split(/\s+/)
      .map((s) => s.trim())
      .filter(Boolean);

    if (!sub || !clientId || !audMatchesClient || !scopes.includes('openid')) {
      throw new OAuthProtocolError(
        401,
        'invalid_token',
        'Access token lacks required openid subject or audience claims.'
      );
    }

    const client = await this.getActiveAuthorizeClient(clientId);
    if (!client) {
      throw new OAuthProtocolError(
        401,
        'invalid_token',
        'Client or user associated with this token is inactive.'
      );
    }

    const [user, { accessBlocked, hasSufficientConsent }] = await Promise.all([
      prisma.user.findUnique({
        where: { id: sub },
        select: {
          id: true,
          opastarEmail: true,
          displayName: true,
          avatarUrl: true,
          status: true,
          usernameRecord: { select: { username: true } },
          emails: {
            where: { isPrimary: true },
            take: 1,
            select: { email: true, verifiedAt: true },
          },
        },
      }),
      this.checkUserAccessAndConsent({
        userId: sub,
        clientDbId: client.id,
        requestedScopes: scopes,
      }),
    ]);

    if (!user || user.status !== 'active') {
      throw new OAuthProtocolError(
        401,
        'invalid_token',
        'Client or user associated with this token is inactive.'
      );
    }

    if (accessBlocked || !hasSufficientConsent) {
      throw new OAuthProtocolError(
        401,
        'invalid_token',
        'Application consent or access has been revoked.'
      );
    }

    return this.buildScopeFilteredUserClaims({ user, scopes });
  }
}

function reqForContext(req: Request): Request {
  return req;
}

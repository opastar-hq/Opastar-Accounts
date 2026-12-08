import crypto from 'node:crypto';
import type { DatabaseService } from './databaseService.ts';

export interface OAuthClientSeedDefinition {
  clientId: string;
  clientType: 'public' | 'confidential';
  name: string;
  domain: string;
  href: string;
  description: string;
  isFirstParty: boolean;
  requirePkce: boolean;
  redirectUris: string[];
  postLogoutRedirectUris: string[];
  allowedScopes: string[];
  status: 'active' | 'disabled' | 'coming_soon';
}

import {
  APP_FIELD_LIMITS,
  isHostnameMatchingDomain,
  isValidDnsHostname,
} from '../../src/lib/developerAppValidation.ts';

/**
 * Exact HTTPS redirect URI validator: rejects wildcards, non-HTTPS URLs (outside explicit dev localhost),
 * embedded credentials, oversized URLs, fragments, and malformed URIs.
 */
export function validateExactRedirectUris(
  uris: readonly string[],
  allowLocalhost = false,
  primaryDomain?: string
): void {
  if (uris.length === 0) {
    throw new Error('At least one exact redirect URI must be registered.');
  }
  if (uris.length > APP_FIELD_LIMITS.maxRedirectUris) {
    throw new Error(`At most ${APP_FIELD_LIMITS.maxRedirectUris} redirect URIs may be registered.`);
  }

  for (const raw of uris) {
    if (raw.length > APP_FIELD_LIMITS.uriMaxLength) {
      throw new Error(`Redirect URI exceeds ${APP_FIELD_LIMITS.uriMaxLength} characters: ${raw}`);
    }
    if (raw.includes('*')) {
      throw new Error(`Wildcard redirect URIs are forbidden: ${raw}`);
    }

    let parsed: URL;
    try {
      parsed = new URL(raw);
    } catch {
      throw new Error(`Malformed redirect URI: ${raw}`);
    }

    if (parsed.username || parsed.password) {
      throw new Error(`Redirect URI must not contain embedded credentials: ${raw}`);
    }

    if (parsed.hash) {
      throw new Error(`Redirect URI must not contain URL fragments: ${raw}`);
    }

    const isLocalHttp =
      allowLocalhost &&
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');

    if (parsed.protocol !== 'https:' && !isLocalHttp) {
      throw new Error(`Redirect URI must use HTTPS: ${raw}`);
    }

    if (!isValidDnsHostname(parsed.hostname, allowLocalhost)) {
      throw new Error(`Redirect URI must use a valid hostname: ${raw}`);
    }

    if (primaryDomain && !isHostnameMatchingDomain(parsed.hostname, primaryDomain, allowLocalhost)) {
      throw new Error(
        `Redirect URI host (${parsed.hostname}) must match or be a subdomain of ${primaryDomain}.`
      );
    }
  }
}

export function buildDefaultOAuthClientSeeds(options?: {
  includeLocalDevRedirects?: boolean;
}): OAuthClientSeedDefinition[] {
  const includeDev = Boolean(options?.includeLocalDevRedirects);

  const seeds: OAuthClientSeedDefinition[] = [
    {
      clientId: 'accounts-portal',
      clientType: 'public',
      name: 'Opastar Accounts',
      domain: 'accounts.opastar.com',
      href: 'https://accounts.opastar.com',
      description: 'Central Opastar identity and account security portal',
      isFirstParty: true,
      requirePkce: true,
      redirectUris: includeDev
        ? [
            'https://accounts.opastar.com/auth/callback',
            'http://localhost:3000/auth/callback',
          ]
        : ['https://accounts.opastar.com/auth/callback'],
      postLogoutRedirectUris: ['https://accounts.opastar.com/signed-out'],
      allowedScopes: ['openid', 'profile', 'email'],
      status: 'active',
    },
    {
      clientId: 'opastar-web',
      clientType: 'confidential',
      name: 'Opastar',
      domain: 'opastar.com',
      href: 'https://opastar.com',
      description: 'Opastar ecosystem home and product portal',
      isFirstParty: true,
      requirePkce: true,
      redirectUris: includeDev
        ? [
            'https://opastar.com/auth/callback',
            'http://localhost:3000/auth/callback',
            'http://localhost:5173/auth/callback',
          ]
        : ['https://opastar.com/auth/callback'],
      postLogoutRedirectUris: includeDev
        ? ['https://opastar.com', 'http://localhost:3000', 'http://localhost:5173']
        : ['https://opastar.com'],
      allowedScopes: ['openid', 'profile', 'email', 'offline_access'],
      status: 'active',
    },
    {
      clientId: 'kespend',
      clientType: 'confidential',
      name: 'kespend',
      domain: 'kespend.opastar.com',
      href: 'https://kespend.opastar.com',
      description: 'Calm personal finance & expense clarity',
      isFirstParty: true,
      requirePkce: true,
      redirectUris: ['https://kespend.opastar.com/auth/callback'],
      postLogoutRedirectUris: ['https://kespend.opastar.com'],
      allowedScopes: ['openid', 'profile', 'email', 'offline_access'],
      status: 'active',
    },
  ];

  for (const seed of seeds) {
    validateExactRedirectUris(seed.redirectUris, includeDev);
    if (seed.clientType === 'public' && !seed.requirePkce) {
      throw new Error(`Public OAuth client ${seed.clientId} must enforce PKCE S256.`);
    }
  }

  return seeds;
}

export interface ConfidentialClientSecretsMap {
  'opastar-web'?: string;
  kespend?: string;
  'notes-app'?: string;
}

export interface SeedOAuthClientsResult {
  upserted: string[];
  generatedSecrets: Record<string, string>;
}

/**
 * Idempotently seeds OAuth clients into `oauth_clients` without storing plaintext secrets.
 * Confidential client secrets are hashed by the caller (`hashPasswordOrSecret`) before storage.
 */
export async function seedOAuthClients(params: {
  databaseService: DatabaseService;
  hashClientSecret: (rawSecret: string) => Promise<string>;
  confidentialSecrets?: ConfidentialClientSecretsMap;
  includeLocalDevRedirects?: boolean;
  filterClientIds?: string[];
  autoGenerateMissingSecrets?: boolean;
}): Promise<SeedOAuthClientsResult> {
  const prisma = params.databaseService.getClient();
  let seeds = buildDefaultOAuthClientSeeds({
    includeLocalDevRedirects: params.includeLocalDevRedirects,
  });

  if (params.filterClientIds && params.filterClientIds.length > 0) {
    const filterSet = new Set(params.filterClientIds);
    seeds = seeds.filter((s) => filterSet.has(s.clientId));
  }

  const upserted: string[] = [];
  const generatedSecrets: Record<string, string> = {};

  for (const seed of seeds) {
    let clientSecretHash: string | null = null;

    const existing = await prisma.oAuthClient.findUnique({
      where: { clientId: seed.clientId },
    });

    if (seed.clientType === 'confidential') {
      const rawSecret =
        params.confidentialSecrets?.[seed.clientId as keyof ConfidentialClientSecretsMap]?.trim() ||
        '';
      if (rawSecret) {
        clientSecretHash = await params.hashClientSecret(rawSecret);
      } else if ((!existing || !existing.clientSecretHash) && params.autoGenerateMissingSecrets) {
        const generatedSecret = crypto.randomBytes(32).toString('hex');
        clientSecretHash = await params.hashClientSecret(generatedSecret);
        generatedSecrets[seed.clientId] = generatedSecret;
      }
    }

    if (!existing) {
      await prisma.oAuthClient.create({
        data: {
          clientId: seed.clientId,
          clientType: seed.clientType,
          clientSecretHash,
          name: seed.name,
          domain: seed.domain,
          href: seed.href,
          description: seed.description,
          isFirstParty: seed.isFirstParty,
          requirePkce: seed.requirePkce,
          redirectUris: seed.redirectUris,
          postLogoutRedirectUris: seed.postLogoutRedirectUris,
          allowedScopes: seed.allowedScopes,
          status: seed.status,
          domainVerificationToken: `opastar-domain-verification=${crypto.randomBytes(24).toString('hex')}`,
        },
      });
    } else if (clientSecretHash !== null && !existing.clientSecretHash) {
      // Safely populate initial hash only if client had no secret hash and secret was provided
      await prisma.oAuthClient.update({
        where: { clientId: seed.clientId },
        data: { clientSecretHash },
      });
    }

    upserted.push(seed.clientId);
  }

  return { upserted, generatedSecrets };
}

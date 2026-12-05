import crypto from 'node:crypto';
import type { EncryptionKeyRingConfig } from './services/cryptoService.ts';

export type EmailTransportKind = 'resend' | 'smtp';

export interface ServerConfig {
  nodeEnv: string;
  isProduction: boolean;
  port: number;
  appUrl: string;
  oidcIssuer: string;
  allowedOrigins: string[];
  databaseUrl: string;
  sessionSecret: string;
  otpHashSecret: string;
  encryptionKeyRing: EncryptionKeyRingConfig;
  cookieSameSite: 'lax' | 'none';
  sessionCookieName: string;
  emailTransport: EmailTransportKind;
  resendApiKey: string;
  resendFromEmail: string;
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser: string;
  smtpPass: string;
  smtpFromEmail: string;
}

function cleanEnv(value: string | undefined): string {
  if (!value) return '';
  return value.trim().replace(/^(['"`])(.*)\1$/, '$2');
}

function parseAllowedOrigins(
  appUrl: string,
  rawListEnv: string,
  extraSystemUrls: string[] = []
): string[] {
  const origins = new Set<string>();

  for (const candidate of [appUrl, ...extraSystemUrls]) {
    if (!candidate) continue;
    try {
      origins.add(new URL(candidate).origin);
    } catch {
      // Ignore malformed URL entries
    }
  }

  if (rawListEnv) {
    for (const entry of rawListEnv.split(',')) {
      const trimmed = entry.trim();
      if (!trimmed) continue;
      try {
        origins.add(new URL(trimmed).origin);
      } catch {
        // Ignore malformed origin entries
      }
    }
  }

  return Array.from(origins);
}

function parseEncryptionKeyRing(
  env: NodeJS.ProcessEnv,
  isProduction: boolean
): EncryptionKeyRingConfig {
  const currentVersion = cleanEnv(env.KEY_ENCRYPTION_KEY_VERSION) || 'v1';
  const rawPrimaryHex = cleanEnv(env.KEY_ENCRYPTION_KEY);
  const rawJson = cleanEnv(env.KEY_ENCRYPTION_KEYS_JSON);

  const keysHexByVersion: Record<string, string> = {};
  if (rawJson && (rawJson.startsWith('{') || rawJson.startsWith('['))) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawJson);
    } catch {
      throw new Error('KEY_ENCRYPTION_KEYS_JSON must be valid JSON.');
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('KEY_ENCRYPTION_KEYS_JSON must be an object mapping version -> hex key.');
    }
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v !== 'string' || !/^[0-9a-fA-F]{64}$/.test(v.trim())) {
        throw new Error(`Invalid AES-256-GCM key for version "${k}".`);
      }
      keysHexByVersion[k] = v.trim();
    }
  }

  if (rawPrimaryHex) {
    if (!/^[0-9a-fA-F]{64}$/.test(rawPrimaryHex)) {
      throw new Error('KEY_ENCRYPTION_KEY must be a 64-character hex string (32 bytes).');
    }
    keysHexByVersion[currentVersion] = rawPrimaryHex;
  }

  if (!keysHexByVersion[currentVersion]) {
    if (isProduction) {
      throw new Error(
        `Missing KEY_ENCRYPTION_KEY (or KEY_ENCRYPTION_KEYS_JSON["${currentVersion}"]) in production.`
      );
    }
    keysHexByVersion[currentVersion] = EPHEMERAL_AES_KEY_HEX;
  }

  return {
    currentVersion,
    keysHexByVersion,
  };
}

// Ephemeral in-memory fallback secrets ONLY for non-production local preview;
// production mode strictly fails closed when persistent secrets are missing.
const EPHEMERAL_SESSION_SECRET = crypto.randomBytes(32).toString('hex');
const EPHEMERAL_OTP_SECRET = crypto.randomBytes(32).toString('hex');
const EPHEMERAL_AES_KEY_HEX = crypto.randomBytes(32).toString('hex');

function assembleDatabaseUrl(env: NodeJS.ProcessEnv): string {
  const direct = cleanEnv(env.DATABASE_URL);
  if (direct) return direct;

  const host = cleanEnv(env.PGHOST);
  const user = cleanEnv(env.PGUSER);
  const password = cleanEnv(env.PGPASSWORD);
  const database = cleanEnv(env.PGDATABASE);
  const port = cleanEnv(env.PGPORT) || '5432';

  if (host && user && password && database) {
    const url = new URL(`postgresql://${host}:${port}/${encodeURIComponent(database)}?schema=public`);
    url.username = user;
    url.password = password;
    return url.toString();
  }
  return '';
}

export function loadServerConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  const nodeEnv = cleanEnv(env.NODE_ENV) || 'development';
  const isProduction = nodeEnv === 'production';
  const parsedPort = Number(cleanEnv(env.PORT) || '3000');
  const port =
    Number.isInteger(parsedPort) && parsedPort > 0 && parsedPort <= 65535 ? parsedPort : 3000;
  const vercelProdHost = cleanEnv(env.VERCEL_PROJECT_PRODUCTION_URL);
  const vercelPreviewHost = cleanEnv(env.VERCEL_URL);
  const systemOrigins = [
    vercelProdHost ? `https://${vercelProdHost}` : '',
    vercelPreviewHost ? `https://${vercelPreviewHost}` : '',
  ].filter(Boolean);

  const appUrl =
    cleanEnv(env.APP_URL) || systemOrigins[0] || 'https://accounts.opastar.com';
  const oidcIssuer = cleanEnv(env.OIDC_ISSUER) || appUrl;

  const databaseUrl = assembleDatabaseUrl(env);
  const configuredSessionSecret = cleanEnv(env.SESSION_SECRET);
  const configuredOtpSecret = cleanEnv(env.OTP_HASH_SECRET);

  if (isProduction) {
    if (!databaseUrl) {
      throw new Error('Production startup aborted: DATABASE_URL is required.');
    }
    if (configuredSessionSecret.length < 32) {
      throw new Error(
        'Production startup aborted: SESSION_SECRET must be at least 32 characters.'
      );
    }
    if (configuredOtpSecret.length < 32) {
      throw new Error(
        'Production startup aborted: OTP_HASH_SECRET must be at least 32 characters.'
      );
    }
  }

  const sessionSecret = configuredSessionSecret || EPHEMERAL_SESSION_SECRET;
  const otpHashSecret = configuredOtpSecret || EPHEMERAL_OTP_SECRET;
  const encryptionKeyRing = parseEncryptionKeyRing(env, isProduction);

  const rawSameSite = cleanEnv(env.COOKIE_SAMESITE).toLowerCase();
  const cookieSameSite: 'lax' | 'none' = rawSameSite === 'none' ? 'none' : 'lax';

  const rawTransport = cleanEnv(env.EMAIL_TRANSPORT).toLowerCase();
  const emailTransport: EmailTransportKind = rawTransport === 'smtp' ? 'smtp' : 'resend';

  const resendApiKey = cleanEnv(env.RESEND_API_KEY);
  const resendFromEmail =
    cleanEnv(env.RESEND_FROM_EMAIL) || 'Opastar Accounts <no-reply@accounts.opastar.com>';

  const smtpHost = cleanEnv(env.SMTP_HOST);
  const parsedSmtpPort = Number(cleanEnv(env.SMTP_PORT) || '587');
  const smtpPort =
    Number.isInteger(parsedSmtpPort) && parsedSmtpPort > 0 && parsedSmtpPort <= 65535
      ? parsedSmtpPort
      : 587;
  const smtpSecure = cleanEnv(env.SMTP_SECURE).toLowerCase() !== 'false';
  const smtpUser = cleanEnv(env.SMTP_USER);
  const smtpPass = cleanEnv(env.SMTP_PASS);
  const smtpFromEmail = cleanEnv(env.SMTP_FROM_EMAIL) || resendFromEmail;

  return {
    nodeEnv,
    isProduction,
    port,
    appUrl,
    oidcIssuer,
    allowedOrigins: parseAllowedOrigins(appUrl, cleanEnv(env.ALLOWED_ORIGINS), systemOrigins),
    databaseUrl,
    sessionSecret,
    otpHashSecret,
    encryptionKeyRing,
    cookieSameSite,
    sessionCookieName: 'opastar_session',
    emailTransport,
    resendApiKey,
    resendFromEmail,
    smtpHost,
    smtpPort,
    smtpSecure,
    smtpUser,
    smtpPass,
    smtpFromEmail,
  };
}

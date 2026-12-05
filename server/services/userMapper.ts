import type { Request } from 'express';
import type { UserProfile } from '../../src/services/types.ts';
import type { DeviceKind } from '../generated/prisma/enums.ts';
import { extractClientIp } from '../middleware/rateLimit.ts';
import { hmacSha256Hex } from './cryptoService.ts';

export interface RequestDeviceContext {
  ipAddress: string;
  userAgent: string;
  deviceName: string;
  deviceKind: DeviceKind;
  os: string;
  browser: string;
  fingerprintHash: string;
  locationLabel: string;
}

/**
 * Explicit Prisma projection for `User` profile payloads.
 * Sensitive demographic fields (`birthDate`, `gender`, `customGender`) are deliberately excluded.
 */
export const SAFE_USER_PROFILE_SELECT = {
  id: true,
  opastarEmail: true,
  displayName: true,
  avatarUrl: true,
  phone: true,
  phoneVerifiedAt: true,
  createdAt: true,
  usernameRecord: {
    select: {
      username: true,
    },
  },
  emails: {
    where: { isPrimary: true },
    take: 1,
    select: {
      email: true,
      verifiedAt: true,
    },
  },
} as const;

export interface SafeUserRow {
  id: string;
  opastarEmail: string;
  displayName: string;
  avatarUrl: string | null;
  phone: string | null;
  phoneVerifiedAt: Date | null;
  createdAt: Date;
  usernameRecord: { username: string } | null;
  emails: Array<{ email: string; verifiedAt: Date | null }>;
}

export function mapSafeUserRowToProfile(row: SafeUserRow): UserProfile {
  const primaryEmail = row.emails[0];
  return {
    id: row.id,
    name: row.displayName,
    username: row.usernameRecord?.username,
    opastarEmail: row.opastarEmail,
    email: primaryEmail?.email ?? row.opastarEmail,
    emailVerified: Boolean(primaryEmail?.verifiedAt),
    phone: row.phone,
    phoneVerified: Boolean(row.phoneVerifiedAt),
    avatarUrl: row.avatarUrl,
    createdAt: row.createdAt.toISOString(),
  };
}

export function parseDeviceContext(req: Request, secret: string): RequestDeviceContext {
  const ua = (req.header('user-agent') || '').trim().slice(0, 500);
  const ipAddress = extractClientIp(req).slice(0, 64);

  const browser = ua.includes('Edg/')
    ? 'Microsoft Edge'
    : ua.includes('Firefox/')
      ? 'Firefox'
      : ua.includes('Chrome/') && !ua.includes('Edg/')
        ? 'Chrome'
        : ua.includes('Safari/') && !ua.includes('Chrome/')
          ? 'Safari'
          : 'Web Browser';

  const os = ua.includes('Android')
    ? 'Android'
    : ua.includes('iPhone')
      ? 'iOS'
      : ua.includes('iPad')
        ? 'iPadOS'
        : ua.includes('Windows')
          ? 'Windows'
          : ua.includes('Mac OS')
            ? 'macOS'
            : ua.includes('Linux')
              ? 'Linux'
              : 'Web';

  const deviceKind: DeviceKind =
    ua.includes('iPad') || ua.includes('Tablet')
      ? 'tablet'
      : ua.includes('Android') || ua.includes('iPhone') || ua.includes('Mobile')
        ? 'phone'
        : 'laptop';

  const deviceName = `${browser} on ${os}`.slice(0, 120);
  const fingerprintHash = hmacSha256Hex(
    secret,
    `device:${os}:${browser}:${ua.slice(0, 200)}`
  );

  const city = (req.header('x-vercel-ip-city') || '').trim();
  const country = (req.header('x-vercel-ip-country') || '').trim();
  const locationLabel =
    city && country
      ? `${decodeURIComponent(city)}, ${country}`
      : country
        ? country
        : ipAddress && ipAddress !== 'unknown'
          ? `IP ${ipAddress}`
          : 'Web session';

  return {
    ipAddress,
    userAgent: ua || 'Web browser',
    deviceName,
    deviceKind,
    os: os.slice(0, 60),
    browser: browser.slice(0, 60),
    fingerprintHash,
    locationLabel,
  };
}

export function resolvePublicOriginFromRequest(
  req: Request,
  config: { appUrl: string; allowedOrigins: string[]; isProduction: boolean }
): string {
  const candidates: string[] = [];

  const originHeader = req.header('origin')?.trim();
  if (originHeader) {
    try {
      candidates.push(new URL(originHeader).origin);
    } catch {
      // ignore invalid header
    }
  }

  const forwardedHost = (req.header('x-forwarded-host') || req.header('host') || '')
    .split(',')[0]
    ?.trim();
  if (forwardedHost && /^[a-zA-Z0-9.-]+(:\d+)?$/.test(forwardedHost)) {
    const forwardedProto = (req.header('x-forwarded-proto') || (req.secure ? 'https' : 'http'))
      .split(',')[0]
      ?.trim()
      .toLowerCase();
    const proto = forwardedProto === 'http' || forwardedProto === 'https' ? forwardedProto : 'https';
    candidates.push(`${proto}://${forwardedHost}`);
  }

  for (const candidate of candidates) {
    if (config.allowedOrigins.includes(candidate)) {
      return candidate;
    }
    if (
      !config.isProduction &&
      /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(candidate)
    ) {
      return candidate;
    }
  }

  return config.appUrl.replace(/\/+$/, '');
}

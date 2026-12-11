import type { Request } from 'express';
import type {
  AccountDeletionState,
  ConnectedProduct,
  DataExportState,
  NotificationPreferences,
  SecurityState,
  SessionDevice,
  UserProfile,
} from '../../src/services/types.ts';
import {
  evaluateRegistrationPassword,
  validateRecoveryEmail,
} from '../../src/services/registrationValidation.ts';
import type { ServerConfig } from '../config.ts';
import {
  generateOpaqueToken,
  hashPasswordArgon2id,
  hmacSha256Hex,
  VersionedAesGcmEncryptor,
} from './cryptoService.ts';
import type { DatabaseService } from './databaseService.ts';
import { DomainServiceError } from './authService.ts';
import {
  buildOtpAuthUri,
  generateBackupCodes,
  generateBase32Secret,
  hashBackupCode,
  verifyTotpCode,
} from './totpService.ts';
import {
  mapSafeUserRowToProfile,
  parseDeviceContext,
  SAFE_USER_PROFILE_SELECT,
} from './userMapper.ts';

// eslint-disable-next-line no-control-regex
const CONTROL_CHARS_REGEX = /[\u0000-\u001F\u007F-\u009F]/;

function formatShortDate(date: Date | null | undefined): string {
  if (!date) return 'Recently';
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function formatRelativeTime(date: Date): string {
  const diffMs = Date.now() - date.getTime();
  const diffMinutes = Math.max(0, Math.floor(diffMs / 60_000));
  if (diffMinutes < 2) return 'Active now';
  if (diffMinutes < 60) return `${diffMinutes} minutes ago`;
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours} hour${diffHours === 1 ? '' : 's'} ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 30) return `${diffDays} day${diffDays === 1 ? '' : 's'} ago`;
  return formatShortDate(date);
}

export class AccountService {
  private readonly config: ServerConfig;
  private readonly databaseService: DatabaseService;
  private readonly encryptor: VersionedAesGcmEncryptor;

  constructor(deps: { config: ServerConfig; databaseService: DatabaseService }) {
    this.config = deps.config;
    this.databaseService = deps.databaseService;
    this.encryptor = new VersionedAesGcmEncryptor(deps.config.encryptionKeyRing);
  }

  private ensureDb(): void {
    if (!this.databaseService.isConfigured()) {
      throw new DomainServiceError(
        503,
        'SERVICE_UNAVAILABLE',
        'PostgreSQL database is not configured in this environment.'
      );
    }
  }

  async getProfile(userId: string): Promise<UserProfile> {
    this.ensureDb();
    const prisma = this.databaseService.getClient();
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: SAFE_USER_PROFILE_SELECT,
    });
    if (!user) {
      throw new DomainServiceError(404, 'REAUTH_REQUIRED', 'Account not found.');
    }
    return mapSafeUserRowToProfile(user);
  }

  async updateProfile(
    userId: string,
    payload: { displayName?: unknown; avatarUrl?: unknown },
    req: Request
  ): Promise<UserProfile> {
    this.ensureDb();
    const prisma = this.databaseService.getClient();
    const updates: { displayName?: string; avatarUrl?: string | null } = {};

    if (payload.displayName !== undefined) {
      if (typeof payload.displayName !== 'string') {
        throw new DomainServiceError(400, 'INVALID_CREDENTIALS', 'Enter a valid display name.');
      }
      const trimmed = payload.displayName.trim();
      if (!trimmed || trimmed.length > 160 || CONTROL_CHARS_REGEX.test(trimmed)) {
        throw new DomainServiceError(
          400,
          'INVALID_CREDENTIALS',
          'Display name must be between 1 and 160 characters.'
        );
      }
      updates.displayName = trimmed;
    }

    if (payload.avatarUrl !== undefined) {
      if (payload.avatarUrl === null) {
        updates.avatarUrl = null;
      } else if (typeof payload.avatarUrl === 'string') {
        const trimmedAvatar = payload.avatarUrl.trim();
        if (trimmedAvatar.length > 512) {
          throw new DomainServiceError(
            400,
            'INVALID_CREDENTIALS',
            'Profile photo URL must be 512 characters or fewer.'
          );
        }
        if (
          !/^https:\/\//i.test(trimmedAvatar) &&
          !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmedAvatar)
        ) {
          throw new DomainServiceError(
            400,
            'INVALID_CREDENTIALS',
            'Use a valid HTTPS image URL or compact image data URI.'
          );
        }
        updates.avatarUrl = trimmedAvatar;
      } else {
        throw new DomainServiceError(400, 'INVALID_CREDENTIALS', 'Invalid avatar URL.');
      }
    }

    if (Object.keys(updates).length === 0) {
      return this.getProfile(userId);
    }

    const deviceCtx = parseDeviceContext(req, this.config.sessionSecret);
    const updated = await prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id: userId },
        data: updates,
        select: SAFE_USER_PROFILE_SELECT,
      });

      await tx.securityAuditLog.create({
        data: {
          userId,
          actorType: 'user',
          eventType: 'Profile updated',
          outcome: 'Success',
          ipAddress: deviceCtx.ipAddress,
          userAgent: deviceCtx.userAgent,
          deviceSummary: deviceCtx.deviceName,
        },
      });

      return user;
    });

    return mapSafeUserRowToProfile(updated);
  }

  async listDevices(userId: string, currentSessionId: string): Promise<SessionDevice[]> {
    this.ensureDb();
    const prisma = this.databaseService.getClient();
    const now = new Date();

    const activeSessions = await prisma.session.findMany({
      where: {
        userId,
        revokedAt: null,
        expiresAt: { gt: now },
      },
      orderBy: [{ lastActiveAt: 'desc' }],
      select: {
        id: true,
        ipAddress: true,
        lastActiveAt: true,
        device: {
          select: {
            deviceName: true,
            os: true,
            browser: true,
            deviceKind: true,
          },
        },
      },
    });

    return activeSessions.map((session) => ({
      id: session.id,
      deviceName: session.device.deviceName,
      os: session.device.os,
      browser: session.device.browser,
      location: session.ipAddress ? `IP ${session.ipAddress}` : 'Web session',
      lastActive: session.id === currentSessionId ? 'Active now' : formatRelativeTime(session.lastActiveAt),
      isCurrent: session.id === currentSessionId,
      deviceKind: session.device.deviceKind,
    }));
  }

  async revokeDeviceSession(
    userId: string,
    targetSessionId: string,
    currentSessionId: string,
    req: Request
  ): Promise<SessionDevice[]> {
    this.ensureDb();
    const prisma = this.databaseService.getClient();
    const now = new Date();
    const deviceCtx = parseDeviceContext(req, this.config.sessionSecret);

    const result = await prisma.session.updateMany({
      where: {
        id: targetSessionId,
        userId,
        revokedAt: null,
      },
      data: { revokedAt: now },
    });

    if (result.count > 0) {
      await prisma.securityAuditLog.create({
        data: {
          userId,
          actorType: 'user',
          eventType: 'Device signed out',
          outcome: 'Success',
          ipAddress: deviceCtx.ipAddress,
          userAgent: deviceCtx.userAgent,
          deviceSummary: deviceCtx.deviceName,
        },
      });
    }

    return this.listDevices(userId, currentSessionId);
  }

  async revokeOtherSessions(
    userId: string,
    currentSessionId: string,
    req: Request
  ): Promise<SessionDevice[]> {
    this.ensureDb();
    const prisma = this.databaseService.getClient();
    const now = new Date();
    const deviceCtx = parseDeviceContext(req, this.config.sessionSecret);

    await prisma.$transaction([
      prisma.session.updateMany({
        where: {
          userId,
          id: { not: currentSessionId },
          revokedAt: null,
        },
        data: { revokedAt: now },
      }),
      prisma.securityAuditLog.create({
        data: {
          userId,
          actorType: 'user',
          eventType: 'Signed out all other devices',
          outcome: 'Success',
          ipAddress: deviceCtx.ipAddress,
          userAgent: deviceCtx.userAgent,
          deviceSummary: deviceCtx.deviceName,
        },
      }),
    ]);

    return this.listDevices(userId, currentSessionId);
  }

  async getSecurityState(userId: string): Promise<SecurityState> {
    this.ensureDb();
    const prisma = this.databaseService.getClient();

    const [credential, mfaMethods, passkeys, auditLogs] = await Promise.all([
      prisma.passwordCredential.findUnique({
        where: { userId },
        select: { passwordUpdatedAt: true },
      }),
      prisma.mfaMethod.findMany({
        where: { userId },
        select: {
          methodType: true,
          isEnabled: true,
          backupCodeHashes: true,
        },
      }),
      prisma.passkey.findMany({
        where: { userId, revokedAt: null },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          friendlyName: true,
          deviceType: true,
          createdAt: true,
          lastUsedAt: true,
        },
      }),
      prisma.securityAuditLog.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: 15,
        select: {
          id: true,
          eventType: true,
          createdAt: true,
          deviceSummary: true,
          ipAddress: true,
          outcome: true,
        },
      }),
    ]);

    const totp = mfaMethods.find((m) => m.methodType === 'totp' && m.isEnabled);
    const backup = mfaMethods.find((m) => m.methodType === 'backup_codes' && m.isEnabled);

    return {
      passwordLastUpdated: formatShortDate(credential?.passwordUpdatedAt),
      mfaEnabled: Boolean(totp),
      mfaMethod: totp ? 'authenticator' : null,
      backupCodesRemaining: backup?.backupCodeHashes.length ?? 0,
      backupCodes: [],
      passkeys: passkeys.map((pk) => ({
        id: pk.id,
        name: pk.friendlyName,
        deviceType: pk.deviceType,
        createdAt: formatShortDate(pk.createdAt),
        lastUsedAt: pk.lastUsedAt ? formatRelativeTime(pk.lastUsedAt) : 'Never',
      })),
      recentActivity: auditLogs.map((log) => ({
        id: log.id,
        action: log.eventType,
        date: formatShortDate(log.createdAt),
        device: log.deviceSummary || 'Web session',
        location: log.ipAddress ? `IP ${log.ipAddress}` : 'Web',
        outcome: log.outcome,
      })),
    };
  }

  async changePassword(
    userId: string,
    currentSessionId: string,
    newPassword: unknown,
    req: Request
  ): Promise<SecurityState> {
    this.ensureDb();
    if (typeof newPassword !== 'string') {
      throw new DomainServiceError(400, 'INVALID_CREDENTIALS', 'Enter a valid password.');
    }

    const evalRes = evaluateRegistrationPassword(newPassword);
    if (evalRes.error) {
      throw new DomainServiceError(400, 'INVALID_CREDENTIALS', evalRes.error);
    }

    const prisma = this.databaseService.getClient();
    const passwordHash = await hashPasswordArgon2id(newPassword);
    const now = new Date();
    const deviceCtx = parseDeviceContext(req, this.config.sessionSecret);

    await prisma.$transaction([
      prisma.passwordCredential.update({
        where: { userId },
        data: {
          passwordHash,
          failedAttempts: 0,
          lockedUntil: null,
          passwordUpdatedAt: now,
        },
      }),
      prisma.session.updateMany({
        where: {
          userId,
          id: { not: currentSessionId },
          revokedAt: null,
        },
        data: { revokedAt: now },
      }),
      prisma.securityAuditLog.create({
        data: {
          userId,
          actorType: 'user',
          eventType: 'Password changed',
          outcome: 'Success',
          ipAddress: deviceCtx.ipAddress,
          userAgent: deviceCtx.userAgent,
          deviceSummary: deviceCtx.deviceName,
        },
      }),
    ]);

    return this.getSecurityState(userId);
  }

  async startMfaSetup(
    userId: string,
    accountLabel: string
  ): Promise<{ secretKey: string; otpauthUri: string }> {
    this.ensureDb();
    const prisma = this.databaseService.getClient();
    const secretKey = generateBase32Secret(20);
    const secretEncrypted = this.encryptor.encrypt(secretKey, `totp:${userId}`);

    await prisma.mfaMethod.upsert({
      where: {
        userId_methodType: {
          userId,
          methodType: 'totp',
        },
      },
      update: {
        label: 'Authenticator app',
        secretEncrypted,
        isEnabled: false,
        verifiedAt: null,
      },
      create: {
        userId,
        methodType: 'totp',
        label: 'Authenticator app',
        secretEncrypted,
        isEnabled: false,
      },
    });

    return {
      secretKey,
      otpauthUri: buildOtpAuthUri({
        issuer: 'Opastar Accounts',
        accountLabel,
        secretKey,
      }),
    };
  }

  async confirmMfaSetup(
    userId: string,
    rawCode: unknown,
    req: Request
  ): Promise<SecurityState> {
    this.ensureDb();
    const code = typeof rawCode === 'string' ? rawCode.trim() : '';
    if (!/^\d{6}$/.test(code)) {
      throw new DomainServiceError(400, 'INVALID_CODE', 'Enter a 6-digit code from your authenticator app.');
    }

    const prisma = this.databaseService.getClient();
    const pending = await prisma.mfaMethod.findUnique({
      where: {
        userId_methodType: { userId, methodType: 'totp' },
      },
      select: { id: true, secretEncrypted: true },
    });

    if (!pending?.secretEncrypted) {
      throw new DomainServiceError(400, 'INVALID_CODE', 'Start two-step verification setup first.');
    }

    const secret = this.encryptor.decrypt(pending.secretEncrypted, `totp:${userId}`);
    if (!verifyTotpCode(secret, code)) {
      throw new DomainServiceError(400, 'INVALID_CODE', 'The 6-digit code is invalid or expired.');
    }

    const plainBackupCodes = generateBackupCodes(8);
    const hashedBackupCodes = plainBackupCodes.map((c) =>
      hashBackupCode(this.config.otpHashSecret, userId, c)
    );
    const now = new Date();
    const deviceCtx = parseDeviceContext(req, this.config.sessionSecret);

    await prisma.$transaction([
      prisma.mfaMethod.update({
        where: { id: pending.id },
        data: { isEnabled: true, verifiedAt: now },
      }),
      prisma.mfaMethod.upsert({
        where: { userId_methodType: { userId, methodType: 'backup_codes' } },
        update: {
          label: 'Backup codes',
          backupCodeHashes: hashedBackupCodes,
          isEnabled: true,
          verifiedAt: now,
        },
        create: {
          userId,
          methodType: 'backup_codes',
          label: 'Backup codes',
          backupCodeHashes: hashedBackupCodes,
          isEnabled: true,
          verifiedAt: now,
        },
      }),
      prisma.securityAuditLog.create({
        data: {
          userId,
          actorType: 'user',
          eventType: 'Two-step verification enabled',
          outcome: 'Success',
          ipAddress: deviceCtx.ipAddress,
          userAgent: deviceCtx.userAgent,
          deviceSummary: deviceCtx.deviceName,
        },
      }),
    ]);

    const state = await this.getSecurityState(userId);
    return {
      ...state,
      backupCodes: plainBackupCodes,
    };
  }

  async disableMfa(userId: string, req: Request): Promise<SecurityState> {
    this.ensureDb();
    const prisma = this.databaseService.getClient();
    const deviceCtx = parseDeviceContext(req, this.config.sessionSecret);

    await prisma.$transaction([
      prisma.mfaMethod.deleteMany({
        where: { userId },
      }),
      prisma.securityAuditLog.create({
        data: {
          userId,
          actorType: 'user',
          eventType: 'Two-step verification disabled',
          outcome: 'Warning',
          ipAddress: deviceCtx.ipAddress,
          userAgent: deviceCtx.userAgent,
          deviceSummary: deviceCtx.deviceName,
        },
      }),
    ]);

    return this.getSecurityState(userId);
  }

  async regenerateBackupCodes(userId: string, req: Request): Promise<SecurityState> {
    this.ensureDb();
    const prisma = this.databaseService.getClient();
    const plainBackupCodes = generateBackupCodes(8);
    const hashedBackupCodes = plainBackupCodes.map((c) =>
      hashBackupCode(this.config.otpHashSecret, userId, c)
    );
    const now = new Date();
    const deviceCtx = parseDeviceContext(req, this.config.sessionSecret);

    await prisma.$transaction([
      prisma.mfaMethod.upsert({
        where: { userId_methodType: { userId, methodType: 'backup_codes' } },
        update: {
          backupCodeHashes: hashedBackupCodes,
          isEnabled: true,
          verifiedAt: now,
        },
        create: {
          userId,
          methodType: 'backup_codes',
          label: 'Backup codes',
          backupCodeHashes: hashedBackupCodes,
          isEnabled: true,
          verifiedAt: now,
        },
      }),
      prisma.securityAuditLog.create({
        data: {
          userId,
          actorType: 'user',
          eventType: 'Backup codes regenerated',
          outcome: 'Success',
          ipAddress: deviceCtx.ipAddress,
          userAgent: deviceCtx.userAgent,
          deviceSummary: deviceCtx.deviceName,
        },
      }),
    ]);

    const state = await this.getSecurityState(userId);
    return {
      ...state,
      backupCodes: plainBackupCodes,
    };
  }

  async getPreferences(userId: string): Promise<NotificationPreferences> {
    this.ensureDb();
    const prisma = this.databaseService.getClient();
    const settings = await prisma.userSecuritySetting.findUnique({
      where: { userId },
      select: { productUpdates: true },
    });

    return {
      securityAlerts: true,
      productUpdates: Boolean(settings?.productUpdates),
    };
  }

  async updatePreferences(
    userId: string,
    payload: { productUpdates?: unknown }
  ): Promise<NotificationPreferences> {
    this.ensureDb();
    const productUpdates = Boolean(payload.productUpdates);
    const prisma = this.databaseService.getClient();

    await prisma.userSecuritySetting.upsert({
      where: { userId },
      update: { productUpdates },
      create: {
        userId,
        securityAlerts: true,
        productUpdates,
      },
    });

    return {
      securityAlerts: true,
      productUpdates,
    };
  }

  async listConnectedProducts(userId: string): Promise<ConnectedProduct[]> {
    this.ensureDb();
    const prisma = this.databaseService.getClient();

    const clients = await prisma.oAuthClient.findMany({
      where: {
        clientId: { not: 'accounts-portal' },
        status: { not: 'coming_soon' },
        userConsents: {
          some: { userId },
        },
      },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        clientId: true,
        name: true,
        domain: true,
        href: true,
        description: true,
        isFirstParty: true,
        allowedScopes: true,
        status: true,
        userConsents: {
          where: { userId },
          take: 1,
          select: {
            status: true,
            grantedScopes: true,
            lastUsedAt: true,
            grantedAt: true,
          },
        },
      },
    });

    return clients.map((client) => {
      const consent = client.userConsents[0];
      let productStatus: ConnectedProduct['status'] = 'Active';
      if (client.status === 'disabled' || consent?.status === 'revoked') {
        productStatus = 'Disconnected';
      }

      const strippedDescription = (client.description || '')
        .replace(/\s*\(BFF confidential client\)\s*$/i, '')
        .trim();
      const defaultFirstPartyDescription =
        client.clientId === 'opastar-web'
          ? 'Opastar ecosystem home and product portal'
          : client.clientId === 'kespend'
            ? 'Calm personal finance & expense clarity'
            : '';
      const cleanDescription = strippedDescription || defaultFirstPartyDescription;

      return {
        id: client.clientId,
        name: client.name,
        domain: client.domain,
        href: client.href,
        description: cleanDescription,
        lastUsed: consent?.lastUsedAt
          ? formatShortDate(consent.lastUsedAt)
          : consent?.grantedAt
            ? formatShortDate(consent.grantedAt)
            : '',
        status: productStatus,
        firstParty: client.isFirstParty,
        scopes: consent?.grantedScopes?.length
          ? consent.grantedScopes
          : client.allowedScopes,
      };
    });
  }

  async setProductConnectionStatus(
    userId: string,
    clientIdentifier: string,
    disconnect: boolean,
    req: Request
  ): Promise<ConnectedProduct[]> {
    this.ensureDb();
    const prisma = this.databaseService.getClient();
    const client = await prisma.oAuthClient.findUnique({
      where: { clientId: clientIdentifier },
      select: { id: true, name: true, allowedScopes: true },
    });

    if (!client) {
      throw new DomainServiceError(404, 'INVALID_CREDENTIALS', 'Connected product not found.');
    }

    const now = new Date();
    const deviceCtx = parseDeviceContext(req, this.config.sessionSecret);

    await prisma.$transaction([
      prisma.userConsent.upsert({
        where: {
          userId_clientId: { userId, clientId: client.id },
        },
        update: {
          status: disconnect ? 'revoked' : 'active',
          revokedAt: disconnect ? now : null,
          ...(disconnect ? {} : { grantedAt: now }),
        },
        create: {
          userId,
          clientId: client.id,
          grantedScopes: client.allowedScopes,
          status: disconnect ? 'revoked' : 'active',
          revokedAt: disconnect ? now : null,
        },
      }),
      ...(disconnect
        ? [
            prisma.oAuthRefreshToken.updateMany({
              where: {
                userId,
                clientId: client.id,
                revokedAt: null,
              },
              data: {
                revokedAt: now,
                revokedReason: 'consent_revoked',
              },
            }),
          ]
        : []),
      prisma.securityAuditLog.create({
        data: {
          userId,
          actorType: 'user',
          eventType: disconnect
            ? `Disconnected ${client.name}`
            : `Reconnected ${client.name}`,
          outcome: disconnect ? 'Warning' : 'Success',
          clientId: client.id,
          ipAddress: deviceCtx.ipAddress,
          userAgent: deviceCtx.userAgent,
          deviceSummary: deviceCtx.deviceName,
        },
      }),
    ]);

    return this.listConnectedProducts(userId);
  }

  async getPrivacyState(userId: string): Promise<{
    dataExport: DataExportState;
    deletion: AccountDeletionState;
  }> {
    this.ensureDb();
    const prisma = this.databaseService.getClient();

    const [user, settings] = await Promise.all([
      prisma.user.findUnique({
        where: { id: userId },
        select: { deletionGraceEndsAt: true },
      }),
      prisma.userSecuritySetting.findUnique({
        where: { userId },
        select: {
          dataExportStatus: true,
          dataExportRequestedAt: true,
          dataExportFileLabel: true,
        },
      }),
    ]);

    return {
      dataExport: {
        status: settings?.dataExportStatus ?? 'idle',
        requestedAt: settings?.dataExportRequestedAt
          ? settings.dataExportRequestedAt.toISOString()
          : null,
        fileSizeLabel: settings?.dataExportFileLabel ?? null,
      },
      deletion: {
        scheduled: Boolean(user?.deletionGraceEndsAt),
        graceEndsAt: user?.deletionGraceEndsAt
          ? formatShortDate(user.deletionGraceEndsAt)
          : null,
      },
    };
  }

  async requestDataExport(userId: string): Promise<DataExportState> {
    this.ensureDb();
    const prisma = this.databaseService.getClient();
    const now = new Date();

    const updated = await prisma.userSecuritySetting.upsert({
      where: { userId },
      update: {
        dataExportStatus: 'pending',
        dataExportRequestedAt: now,
        dataExportFileLabel: null,
      },
      create: {
        userId,
        securityAlerts: true,
        productUpdates: false,
        dataExportStatus: 'pending',
        dataExportRequestedAt: now,
      },
      select: {
        dataExportStatus: true,
        dataExportRequestedAt: true,
        dataExportFileLabel: true,
      },
    });

    return {
      status: updated.dataExportStatus,
      requestedAt: updated.dataExportRequestedAt?.toISOString() ?? null,
      fileSizeLabel: updated.dataExportFileLabel,
    };
  }

  async buildUserExportArchive(userId: string): Promise<string> {
    this.ensureDb();
    const [profile, preferences, securityState, connectedProducts] = await Promise.all([
      this.getProfile(userId),
      this.getPreferences(userId),
      this.getSecurityState(userId),
      this.listConnectedProducts(userId),
    ]);

    const prisma = this.databaseService.getClient();
    const sessions = await prisma.session.findMany({
      where: { userId, revokedAt: null },
      orderBy: { lastActiveAt: 'desc' },
      select: {
        id: true,
        createdAt: true,
        lastActiveAt: true,
        expiresAt: true,
        device: {
          select: {
            deviceName: true,
            os: true,
            browser: true,
            deviceKind: true,
          },
        },
      },
    });

    return JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        account: profile,
        preferences,
        security: {
          passwordLastUpdated: securityState.passwordLastUpdated,
          mfaEnabled: securityState.mfaEnabled,
          mfaMethod: securityState.mfaMethod,
          backupCodesRemaining: securityState.backupCodesRemaining,
          recentActivity: securityState.recentActivity,
        },
        activeDevices: sessions.map((s) => ({
          id: s.id,
          deviceName: s.device.deviceName,
          os: s.device.os,
          browser: s.device.browser,
          deviceKind: s.device.deviceKind,
          createdAt: s.createdAt.toISOString(),
          lastActiveAt: s.lastActiveAt.toISOString(),
          expiresAt: s.expiresAt.toISOString(),
        })),
        connectedProducts,
      },
      null,
      2
    );
  }

  async markDataExportReady(userId: string): Promise<DataExportState> {
    this.ensureDb();
    const prisma = this.databaseService.getClient();
    const payload = await this.buildUserExportArchive(userId);
    const bytes = Buffer.byteLength(payload, 'utf8');
    const sizeLabel = `${Math.max(1, Math.ceil(bytes / 1024))} KB JSON`;

    const updated = await prisma.userSecuritySetting.upsert({
      where: { userId },
      update: {
        dataExportStatus: 'ready',
        dataExportFileLabel: sizeLabel,
      },
      create: {
        userId,
        securityAlerts: true,
        productUpdates: false,
        dataExportStatus: 'ready',
        dataExportRequestedAt: new Date(),
        dataExportFileLabel: sizeLabel,
      },
      select: {
        dataExportStatus: true,
        dataExportRequestedAt: true,
        dataExportFileLabel: true,
      },
    });

    return {
      status: updated.dataExportStatus,
      requestedAt: updated.dataExportRequestedAt?.toISOString() ?? null,
      fileSizeLabel: updated.dataExportFileLabel,
    };
  }

  async scheduleAccountDeletion(
    userId: string,
    req: Request
  ): Promise<AccountDeletionState> {
    this.ensureDb();
    const prisma = this.databaseService.getClient();
    const graceEndsAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    const deviceCtx = parseDeviceContext(req, this.config.sessionSecret);

    await prisma.$transaction([
      prisma.user.update({
        where: { id: userId },
        data: { deletionGraceEndsAt: graceEndsAt },
      }),
      prisma.securityAuditLog.create({
        data: {
          userId,
          actorType: 'user',
          eventType: 'Account deletion scheduled',
          outcome: 'Warning',
          ipAddress: deviceCtx.ipAddress,
          userAgent: deviceCtx.userAgent,
          deviceSummary: deviceCtx.deviceName,
        },
      }),
    ]);

    return {
      scheduled: true,
      graceEndsAt: formatShortDate(graceEndsAt),
    };
  }

  async cancelAccountDeletion(
    userId: string,
    req: Request
  ): Promise<AccountDeletionState> {
    this.ensureDb();
    const prisma = this.databaseService.getClient();
    const deviceCtx = parseDeviceContext(req, this.config.sessionSecret);

    await prisma.$transaction([
      prisma.user.update({
        where: { id: userId },
        data: { deletionGraceEndsAt: null },
      }),
      prisma.securityAuditLog.create({
        data: {
          userId,
          actorType: 'user',
          eventType: 'Account deletion cancelled',
          outcome: 'Success',
          ipAddress: deviceCtx.ipAddress,
          userAgent: deviceCtx.userAgent,
          deviceSummary: deviceCtx.deviceName,
        },
      }),
    ]);

    return {
      scheduled: false,
      graceEndsAt: null,
    };
  }

  async requestEmailChange(
    userId: string,
    rawNewEmail: unknown
  ): Promise<{ pendingEmail: string; rawToken: string; displayName: string; currentEmail: string }> {
    this.ensureDb();
    const emailStr = typeof rawNewEmail === 'string' ? rawNewEmail : '';
    const check = validateRecoveryEmail(emailStr);
    if (!check.valid || !check.normalized) {
      throw new DomainServiceError(400, 'INVALID_CREDENTIALS', check.error || 'Enter a valid email address.');
    }

    const normalizedEmail = check.normalized.toLowerCase();
    if (normalizedEmail.endsWith('@opastar.com')) {
      throw new DomainServiceError(
        400,
        'INVALID_CREDENTIALS',
        'Recovery email cannot be an @opastar.com address.'
      );
    }

    const prisma = this.databaseService.getClient();
    const [existingCollision, user] = await Promise.all([
      prisma.userEmail.findUnique({
        where: { email: normalizedEmail },
        select: { userId: true },
      }),
      prisma.user.findUnique({
        where: { id: userId },
        select: {
          displayName: true,
          emails: {
            where: { isPrimary: true },
            take: 1,
            select: { email: true },
          },
        },
      }),
    ]);

    if (existingCollision) {
      throw new DomainServiceError(
        409,
        'INVALID_CREDENTIALS',
        'That email address is already linked to an Opastar Account.'
      );
    }

    if (!user) {
      throw new DomainServiceError(404, 'REAUTH_REQUIRED', 'Account not found.');
    }

    const rawToken = await cryptoRandomEmailChangeToken(
      prisma,
      this.config.otpHashSecret,
      userId,
      normalizedEmail
    );

    return {
      pendingEmail: normalizedEmail,
      rawToken,
      displayName: user.displayName,
      currentEmail: user.emails[0]?.email ?? normalizedEmail,
    };
  }

  async confirmEmailChangeStatus(
    userId: string,
    expectedNewEmail?: unknown
  ): Promise<UserProfile> {
    const profile = await this.getProfile(userId);
    const expected =
      typeof expectedNewEmail === 'string' ? expectedNewEmail.trim().toLowerCase() : '';

    if (expected && profile.email.toLowerCase() !== expected) {
      throw new DomainServiceError(
        400,
        'INVALID_CODE',
        'Open the confirmation link sent to your new email address first, then click Confirm email.'
      );
    }
    if (!profile.emailVerified) {
      throw new DomainServiceError(
        400,
        'INVALID_CODE',
        'Email verification is not complete yet.'
      );
    }
    return profile;
  }
}

async function cryptoRandomEmailChangeToken(
  prisma: ReturnType<DatabaseService['getClient']>,
  otpHashSecret: string,
  userId: string,
  targetEmail: string
): Promise<string> {
  const rawToken = generateOpaqueToken(32);
  const tokenHash = hmacSha256Hex(otpHashSecret, rawToken);
  const now = new Date();

  await prisma.$transaction([
    prisma.verificationToken.updateMany({
      where: { userId, purpose: 'email_change', consumedAt: null },
      data: { consumedAt: now },
    }),
    prisma.verificationToken.create({
      data: {
        userId,
        targetEmail,
        purpose: 'email_change',
        tokenHash,
        expiresAt: new Date(now.getTime() + 30 * 60 * 1000),
      },
    }),
  ]);

  return rawToken;
}

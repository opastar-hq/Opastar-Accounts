import type { DatabaseService } from '../services/databaseService.ts';

export interface ResolvedAccountIdentifier {
  uid: string;
  primaryRecoveryEmail: string;
  opastarEmail: string;
  username: string;
}

/**
 * Repository interface for server-authoritative PostgreSQL identity lookups
 * (username sign-in resolution and email recovery without client enumeration).
 */
export interface UserDirectoryPort {
  isReady(): boolean;
  resolveByIdentifier(identifier: string): Promise<ResolvedAccountIdentifier | null>;
  findUsernamesByRecoveryEmail(recoveryEmail: string): Promise<string[]>;
}

export class PostgresUserDirectory implements UserDirectoryPort {
  private readonly databaseService: DatabaseService;

  constructor(databaseService: DatabaseService) {
    this.databaseService = databaseService;
  }

  isReady(): boolean {
    return this.databaseService.isConfigured();
  }

  async resolveByIdentifier(identifier: string): Promise<ResolvedAccountIdentifier | null> {
    if (!this.databaseService.isConfigured()) {
      return null;
    }

    const normalized = identifier.trim().toLowerCase();
    if (!normalized) return null;

    const prisma = this.databaseService.getClient();

    if (normalized.includes('@')) {
      if (normalized.endsWith('@opastar.com')) {
        const user = await prisma.user.findUnique({
          where: { opastarEmail: normalized },
          select: {
            id: true,
            opastarEmail: true,
            status: true,
            usernameRecord: {
              select: { username: true },
            },
            emails: {
              where: { isPrimary: true },
              take: 1,
              select: { email: true },
            },
          },
        });

        if (!user || user.status !== 'active' || !user.usernameRecord) {
          return null;
        }

        return {
          uid: user.id,
          primaryRecoveryEmail: user.emails[0]?.email ?? '',
          opastarEmail: user.opastarEmail,
          username: user.usernameRecord.username,
        };
      }

      const emailRow = await prisma.userEmail.findUnique({
        where: { email: normalized },
        select: {
          email: true,
          user: {
            select: {
              id: true,
              opastarEmail: true,
              status: true,
              usernameRecord: {
                select: { username: true },
              },
              emails: {
                where: { isPrimary: true },
                take: 1,
                select: { email: true },
              },
            },
          },
        },
      });

      if (!emailRow || emailRow.user.status !== 'active' || !emailRow.user.usernameRecord) {
        return null;
      }

      return {
        uid: emailRow.user.id,
        primaryRecoveryEmail: emailRow.user.emails[0]?.email ?? emailRow.email,
        opastarEmail: emailRow.user.opastarEmail,
        username: emailRow.user.usernameRecord.username,
      };
    }

    const usernameRow = await prisma.username.findUnique({
      where: { username: normalized },
      select: {
        username: true,
        status: true,
        user: {
          select: {
            id: true,
            opastarEmail: true,
            status: true,
            emails: {
              where: { isPrimary: true },
              take: 1,
              select: { email: true },
            },
          },
        },
      },
    });

    if (
      !usernameRow ||
      usernameRow.status !== 'active' ||
      usernameRow.user.status !== 'active'
    ) {
      return null;
    }

    return {
      uid: usernameRow.user.id,
      primaryRecoveryEmail: usernameRow.user.emails[0]?.email ?? '',
      opastarEmail: usernameRow.user.opastarEmail,
      username: usernameRow.username,
    };
  }

  async findUsernamesByRecoveryEmail(recoveryEmail: string): Promise<string[]> {
    if (!this.databaseService.isConfigured()) {
      return [];
    }

    const normalized = recoveryEmail.trim().toLowerCase();
    if (!normalized) return [];

    const prisma = this.databaseService.getClient();
    const matches = await prisma.userEmail.findMany({
      where: {
        email: normalized,
        user: { status: 'active' },
      },
      select: {
        user: {
          select: {
            usernameRecord: {
              select: { username: true },
            },
          },
        },
      },
    });

    return matches
      .map((entry) => entry.user.usernameRecord?.username)
      .filter((u): u is string => Boolean(u));
  }
}

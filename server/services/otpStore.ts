import crypto from 'node:crypto';
import type { DatabaseService } from './databaseService.ts';
import { hmacSha256Hex, timingSafeHexEqual } from './cryptoService.ts';

export type OtpPurpose = 'email_verification' | 'recovery' | 'security_stepup';

export interface StoredOtpChallenge {
  id: string;
  userId: string | null;
  purpose: OtpPurpose;
  targetEmail: string;
  codeDigestHex: string;
  attemptsRemaining: number;
  resendAvailableAt: Date;
  expiresAt: Date;
  consumedAt: Date | null;
}

export interface OtpChallengeBackend {
  findLatestActive(
    userId: string | null,
    purpose: OtpPurpose,
    normalizedEmail: string,
    now: Date
  ): Promise<StoredOtpChallenge | null>;
  saveNewChallenge(input: {
    userId: string | null;
    purpose: OtpPurpose;
    normalizedEmail: string;
    codeDigestHex: string;
    attemptsRemaining: number;
    resendAvailableAt: Date;
    expiresAt: Date;
    now: Date;
  }): Promise<StoredOtpChallenge>;
  decrementAttempts(challengeId: string, now: Date): Promise<number>;
  markConsumed(challengeId: string, now: Date): Promise<boolean>;
}

export type OtpIssueResult =
  | { ok: true; code: string; expiresInSeconds: number }
  | { ok: false; reason: 'cooldown'; retryAfterSeconds: number };

export type OtpVerifyResult =
  | { ok: true }
  | { ok: false; reason: 'missing' | 'expired' | 'attempts_exceeded' | 'mismatch' };

const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes
const OTP_RESEND_COOLDOWN_MS = 60 * 1000; // 60 seconds
const OTP_MAX_ATTEMPTS = 5;
const MAX_IN_MEMORY_CHALLENGES = 10_000;

export class PostgresOtpChallengeBackend implements OtpChallengeBackend {
  private readonly databaseService: DatabaseService;

  constructor(databaseService: DatabaseService) {
    this.databaseService = databaseService;
  }

  async findLatestActive(
    userId: string | null,
    purpose: OtpPurpose,
    normalizedEmail: string,
    now: Date
  ): Promise<StoredOtpChallenge | null> {
    const prisma = this.databaseService.getClient();
    const record = await prisma.otpChallenge.findFirst({
      where: {
        userId,
        purpose,
        targetEmail: normalizedEmail,
        consumedAt: null,
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!record) return null;
    // If expired already, leave null if caller strictly wants un-consumed; caller inspects expiresAt
    if (record.expiresAt <= now && record.attemptsRemaining <= 0) {
      return null;
    }
    return record;
  }

  async saveNewChallenge(input: {
    userId: string | null;
    purpose: OtpPurpose;
    normalizedEmail: string;
    codeDigestHex: string;
    attemptsRemaining: number;
    resendAvailableAt: Date;
    expiresAt: Date;
    now: Date;
  }): Promise<StoredOtpChallenge> {
    const prisma = this.databaseService.getClient();
    return prisma.$transaction(async (tx) => {
      // Invalidate previous unconsumed challenges for same target + purpose
      await tx.otpChallenge.updateMany({
        where: {
          userId: input.userId,
          purpose: input.purpose,
          targetEmail: input.normalizedEmail,
          consumedAt: null,
        },
        data: { consumedAt: input.now },
      });

      return tx.otpChallenge.create({
        data: {
          userId: input.userId,
          purpose: input.purpose,
          targetEmail: input.normalizedEmail,
          codeDigestHex: input.codeDigestHex,
          attemptsRemaining: input.attemptsRemaining,
          resendAvailableAt: input.resendAvailableAt,
          expiresAt: input.expiresAt,
        },
      });
    });
  }

  async decrementAttempts(challengeId: string, now: Date): Promise<number> {
    const prisma = this.databaseService.getClient();
    return prisma.$transaction(async (tx) => {
      const updated = await tx.otpChallenge.update({
        where: { id: challengeId },
        data: {
          attemptsRemaining: { decrement: 1 },
        },
        select: { attemptsRemaining: true },
      });

      if (updated.attemptsRemaining <= 0) {
        await tx.otpChallenge.update({
          where: { id: challengeId },
          data: { consumedAt: now },
        });
      }
      return Math.max(0, updated.attemptsRemaining);
    });
  }

  async markConsumed(challengeId: string, now: Date): Promise<boolean> {
    const prisma = this.databaseService.getClient();
    const res = await prisma.otpChallenge.updateMany({
      where: {
        id: challengeId,
        consumedAt: null,
        expiresAt: { gt: now },
        attemptsRemaining: { gt: 0 },
      },
      data: { consumedAt: now },
    });
    return res.count === 1;
  }
}

export class InMemoryOtpChallengeBackend implements OtpChallengeBackend {
  private readonly rows = new Map<string, StoredOtpChallenge>();

  private keyFor(userId: string | null, purpose: OtpPurpose, email: string): string {
    return `${purpose}:${userId ?? 'anon'}:${email}`;
  }

  async findLatestActive(
    userId: string | null,
    purpose: OtpPurpose,
    normalizedEmail: string
  ): Promise<StoredOtpChallenge | null> {
    const key = this.keyFor(userId, purpose, normalizedEmail);
    const existing = this.rows.get(key);
    if (!existing || existing.consumedAt !== null) return null;
    return existing;
  }

  async saveNewChallenge(input: {
    userId: string | null;
    purpose: OtpPurpose;
    normalizedEmail: string;
    codeDigestHex: string;
    attemptsRemaining: number;
    resendAvailableAt: Date;
    expiresAt: Date;
    now: Date;
  }): Promise<StoredOtpChallenge> {
    if (this.rows.size >= MAX_IN_MEMORY_CHALLENGES) {
      for (const [k, row] of this.rows.entries()) {
        if (row.expiresAt <= input.now || row.consumedAt !== null) {
          this.rows.delete(k);
        }
      }
      while (this.rows.size >= MAX_IN_MEMORY_CHALLENGES) {
        const oldest = this.rows.keys().next().value;
        if (!oldest) break;
        this.rows.delete(oldest);
      }
    }

    const record: StoredOtpChallenge = {
      id: crypto.randomUUID(),
      userId: input.userId,
      purpose: input.purpose,
      targetEmail: input.normalizedEmail,
      codeDigestHex: input.codeDigestHex,
      attemptsRemaining: input.attemptsRemaining,
      resendAvailableAt: input.resendAvailableAt,
      expiresAt: input.expiresAt,
      consumedAt: null,
    };

    this.rows.set(this.keyFor(input.userId, input.purpose, input.normalizedEmail), record);
    return record;
  }

  async decrementAttempts(challengeId: string, now: Date): Promise<number> {
    for (const row of this.rows.values()) {
      if (row.id === challengeId) {
        row.attemptsRemaining = Math.max(0, row.attemptsRemaining - 1);
        if (row.attemptsRemaining <= 0) {
          row.consumedAt = now;
        }
        return row.attemptsRemaining;
      }
    }
    return 0;
  }

  async markConsumed(challengeId: string, now: Date): Promise<boolean> {
    for (const row of this.rows.values()) {
      if (
        row.id === challengeId &&
        row.consumedAt === null &&
        row.expiresAt > now &&
        row.attemptsRemaining > 0
      ) {
        row.consumedAt = now;
        return true;
      }
    }
    return false;
  }
}

export class OtpSecurityStore {
  private readonly secretKey: Buffer;
  private readonly backend: OtpChallengeBackend;

  constructor(configuredSecret?: string, backend?: OtpChallengeBackend) {
    const trimmed = configuredSecret?.trim();
    this.secretKey = trimmed
      ? Buffer.from(trimmed, 'utf8')
      : crypto.randomBytes(32);
    this.backend = backend ?? new InMemoryOtpChallengeBackend();
  }

  private computeDigest(
    uid: string | null,
    purpose: OtpPurpose,
    normalizedEmail: string,
    code: string
  ): string {
    return hmacSha256Hex(
      this.secretKey,
      `${purpose}:${uid ?? 'anon'}:${normalizedEmail}:${code}`
    );
  }

  async issueCode(
    uid: string | null,
    purpose: OtpPurpose,
    email: string,
    now: Date = new Date()
  ): Promise<OtpIssueResult> {
    const normalizedEmail = email.trim().toLowerCase();
    const existing = await this.backend.findLatestActive(
      uid,
      purpose,
      normalizedEmail,
      now
    );

    if (
      existing &&
      existing.consumedAt === null &&
      existing.expiresAt > now &&
      existing.resendAvailableAt > now
    ) {
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((existing.resendAvailableAt.getTime() - now.getTime()) / 1000)
      );
      return { ok: false, reason: 'cooldown', retryAfterSeconds };
    }

    const code = String(crypto.randomInt(100_000, 1_000_000));
    const codeDigestHex = this.computeDigest(uid, purpose, normalizedEmail, code);

    await this.backend.saveNewChallenge({
      userId: uid,
      purpose,
      normalizedEmail,
      codeDigestHex,
      attemptsRemaining: OTP_MAX_ATTEMPTS,
      resendAvailableAt: new Date(now.getTime() + OTP_RESEND_COOLDOWN_MS),
      expiresAt: new Date(now.getTime() + OTP_TTL_MS),
      now,
    });

    return {
      ok: true,
      code,
      expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
    };
  }

  async verifyCode(
    uid: string | null,
    purpose: OtpPurpose,
    email: string,
    candidateCode: string,
    now: Date = new Date()
  ): Promise<OtpVerifyResult> {
    const normalizedEmail = email.trim().toLowerCase();
    const record = await this.backend.findLatestActive(
      uid,
      purpose,
      normalizedEmail,
      now
    );

    if (!record || record.consumedAt !== null) {
      return { ok: false, reason: 'missing' };
    }
    if (record.expiresAt <= now) {
      await this.backend.markConsumed(record.id, now);
      return { ok: false, reason: 'expired' };
    }
    if (record.attemptsRemaining <= 0) {
      return { ok: false, reason: 'attempts_exceeded' };
    }

    const cleanCode = candidateCode.trim();
    const actualDigest = this.computeDigest(uid, purpose, normalizedEmail, cleanCode);
    const isMatch = timingSafeHexEqual(record.codeDigestHex, actualDigest);

    if (!isMatch) {
      const remaining = await this.backend.decrementAttempts(record.id, now);
      if (remaining <= 0) {
        return { ok: false, reason: 'attempts_exceeded' };
      }
      return { ok: false, reason: 'mismatch' };
    }

    const consumed = await this.backend.markConsumed(record.id, now);
    if (!consumed) {
      return { ok: false, reason: 'missing' };
    }

    return { ok: true };
  }
}

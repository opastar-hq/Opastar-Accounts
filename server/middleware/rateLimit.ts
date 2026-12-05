import type { NextFunction, Request, Response } from 'express';
import type { DatabaseService } from '../services/databaseService.ts';

export interface RateLimitConsumeResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds?: number;
}

export interface RateLimitStore {
  consume(
    bucketKey: string,
    maxRequests: number,
    windowSeconds: number,
    nowMs?: number
  ): Promise<RateLimitConsumeResult>;
}

export interface RateLimitOptions {
  bucket: string;
  maxRequests: number;
  windowSeconds: number;
  keyResolver: (req: Request, res: Response) => string;
  store?: RateLimitStore;
  formatErrorMessage?: (retryAfterSeconds: number) => string;
}

export function formatRetryWait(totalSeconds: number): string {
  const clamped = Math.max(1, Math.ceil(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

interface MemoryBucketRecord {
  timestamps: number[];
  expiresAt: number;
}

const MAX_STORE_ENTRIES = 10_000;

export class MemoryRateLimitStore implements RateLimitStore {
  private readonly store = new Map<string, MemoryBucketRecord>();

  private pruneExpired(now: number): void {
    if (this.store.size < MAX_STORE_ENTRIES) {
      return;
    }
    for (const [key, entry] of this.store.entries()) {
      if (entry.expiresAt <= now) {
        this.store.delete(key);
      }
    }
    while (this.store.size >= MAX_STORE_ENTRIES) {
      const oldestKey = this.store.keys().next().value;
      if (!oldestKey) break;
      this.store.delete(oldestKey);
    }
  }

  async consume(
    bucketKey: string,
    maxRequests: number,
    windowSeconds: number,
    nowMs: number = Date.now()
  ): Promise<RateLimitConsumeResult> {
    this.pruneExpired(nowMs);

    const windowMs = windowSeconds * 1000;
    const cutoff = nowMs - windowMs;
    const existing = this.store.get(bucketKey);
    const validTimestamps = existing
      ? existing.timestamps.filter((ts) => ts > cutoff)
      : [];

    if (validTimestamps.length >= maxRequests) {
      const oldestInWindow = validTimestamps[0] ?? nowMs;
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((oldestInWindow + windowMs - nowMs) / 1000)
      );
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds,
      };
    }

    validTimestamps.push(nowMs);
    this.store.set(bucketKey, {
      timestamps: validTimestamps,
      expiresAt: nowMs + windowMs,
    });

    return {
      allowed: true,
      remaining: Math.max(0, maxRequests - validTimestamps.length),
    };
  }
}

/**
 * Shared PostgreSQL-backed sliding-window rate limiter (`rate_limit_buckets`),
 * preserving limits across restarts and horizontal Express instances.
 */
export class PostgresRateLimitStore implements RateLimitStore {
  private readonly databaseService: DatabaseService;

  constructor(databaseService: DatabaseService) {
    this.databaseService = databaseService;
  }

  async consume(
    bucketKey: string,
    maxRequests: number,
    windowSeconds: number,
    nowMs: number = Date.now()
  ): Promise<RateLimitConsumeResult> {
    const prisma = this.databaseService.getClient();
    const windowMs = windowSeconds * 1000;
    const cutoff = nowMs - windowMs;
    const expiresAt = new Date(nowMs + windowMs);
    const cleanKey = bucketKey.slice(0, 320);

    return prisma.$transaction(async (tx) => {
      const existing = await tx.rateLimitBucket.findUnique({
        where: { bucketKey: cleanKey },
      });

      const validTimestamps = existing
        ? existing.timestamps.map((v) => Number(v)).filter((ts) => ts > cutoff)
        : [];

      if (validTimestamps.length >= maxRequests) {
        const oldest = validTimestamps[0] ?? nowMs;
        const retryAfterSeconds = Math.max(
          1,
          Math.ceil((oldest + windowMs - nowMs) / 1000)
        );
        return {
          allowed: false,
          remaining: 0,
          retryAfterSeconds,
        };
      }

      validTimestamps.push(nowMs);
      const nextBigInts = validTimestamps.map((ts) => BigInt(ts));

      await tx.rateLimitBucket.upsert({
        where: { bucketKey: cleanKey },
        create: {
          bucketKey: cleanKey,
          timestamps: nextBigInts,
          expiresAt,
        },
        update: {
          timestamps: nextBigInts,
          expiresAt,
        },
      });

      return {
        allowed: true,
        remaining: Math.max(0, maxRequests - validTimestamps.length),
      };
    });
  }
}

const defaultMemoryStore = new MemoryRateLimitStore();

export function extractClientIp(req: Request): string {
  const forwarded = req.header('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  return req.ip || req.socket.remoteAddress || 'unknown';
}

export function createRateLimiter(
  options: RateLimitOptions
): (req: Request, res: Response, next: NextFunction) => void {
  const store = options.store ?? defaultMemoryStore;

  return (req, res, next) => {
    const identifierKey = options.keyResolver(req, res);
    const fullKey = `${options.bucket}:${identifierKey}`;

    void store
      .consume(fullKey, options.maxRequests, options.windowSeconds)
      .then((result) => {
        if (!result.allowed) {
          const retryAfterSeconds = result.retryAfterSeconds ?? 60;
          const message = options.formatErrorMessage
            ? options.formatErrorMessage(retryAfterSeconds)
            : 'Too many requests. Please wait a moment before trying again.';
          res.setHeader('Retry-After', String(retryAfterSeconds));
          res.status(429).json({
            error: {
              code: 'RATE_LIMITED',
              message,
              requestId: String(res.locals.requestId ?? ''),
              retryAfterSeconds,
            },
          });
          return;
        }

        next();
      })
      .catch((error) => {
        console.error(
          '[rate-limit] store failure:',
          error instanceof Error ? error.message : 'Unknown store error'
        );
        res.status(503).json({
          error: {
            code: 'SERVICE_UNAVAILABLE',
            message: 'Rate limiting service is temporarily unavailable.',
            requestId: String(res.locals.requestId ?? ''),
          },
        });
      });
  };
}

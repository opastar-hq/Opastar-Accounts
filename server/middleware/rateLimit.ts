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

function isTransientRateLimitDbError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const err = error as { code?: string; message?: string };
  if (err.code === 'P2002' || err.code === 'P2028' || err.code === 'P1001' || err.code === 'P1008') {
    return true;
  }
  if (typeof err.message === 'string') {
    const msg = err.message.toLowerCase();
    return (
      msg.includes('unique constraint') ||
      msg.includes('unable to start a transaction') ||
      msg.includes('transaction already closed') ||
      msg.includes('connection terminated') ||
      msg.includes('timeout') ||
      msg.includes('econnreset')
    );
  }
  return false;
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

  private async consumeWithPool(
    cleanKey: string,
    maxRequests: number,
    windowMs: number,
    cutoff: number,
    nowMs: number,
    expiresAt: Date
  ): Promise<RateLimitConsumeResult> {
    const pool = this.databaseService.getPool();
    const sql = `
      WITH prior AS (
        SELECT timestamps
        FROM rate_limit_buckets
        WHERE bucket_key = $1
        FOR UPDATE
      ),
      prior_valid AS (
        SELECT COALESCE(
          ARRAY(
            SELECT t
            FROM prior, unnest(prior.timestamps) AS t
            WHERE t > $2::bigint
          ),
          ARRAY[]::bigint[]
        ) AS arr
      ),
      upserted AS (
        INSERT INTO rate_limit_buckets (bucket_key, timestamps, expires_at, updated_at)
        SELECT
          $1,
          CASE
            WHEN COALESCE(array_length(prior_valid.arr, 1), 0) >= $4::int THEN prior_valid.arr
            ELSE prior_valid.arr || $3::bigint
          END,
          $5::timestamptz,
          NOW()
        FROM prior_valid
        ON CONFLICT (bucket_key) DO UPDATE
        SET
          timestamps = CASE
            WHEN COALESCE(array_length(
              ARRAY(SELECT t FROM unnest(rate_limit_buckets.timestamps) AS t WHERE t > $2::bigint),
              1
            ), 0) >= $4::int
            THEN ARRAY(SELECT t FROM unnest(rate_limit_buckets.timestamps) AS t WHERE t > $2::bigint)
            ELSE ARRAY(SELECT t FROM unnest(rate_limit_buckets.timestamps) AS t WHERE t > $2::bigint) || $3::bigint
          END,
          expires_at = $5::timestamptz,
          updated_at = NOW()
        RETURNING timestamps, (xmax = 0) AS inserted
      )
      SELECT
        (SELECT COALESCE(array_length(arr, 1), 0) FROM prior_valid) AS prev_count,
        (SELECT arr[1] FROM prior_valid) AS oldest_ts,
        upserted.timestamps AS next_timestamps,
        upserted.inserted AS inserted
      FROM upserted;
    `;

    const result = await pool.query<{
      prev_count: number;
      oldest_ts: string | number | null;
      next_timestamps: Array<string | number>;
      inserted: boolean;
    }>(sql, [cleanKey, cutoff, nowMs, maxRequests, expiresAt]);

    const row = result.rows[0];
    const prevCount = Number(row?.prev_count ?? 0);
    const nextTimestamps = (row?.next_timestamps ?? []).map((v) => Number(v));
    const concurrentMaxOneRejected =
      prevCount === 0 && !row?.inserted && maxRequests <= 1 && nextTimestamps.length >= maxRequests;

    if (prevCount >= maxRequests || concurrentMaxOneRejected) {
      const oldest = Number(row?.oldest_ts ?? nextTimestamps[0] ?? nowMs);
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

    return {
      allowed: true,
      remaining: Math.max(0, maxRequests - nextTimestamps.length),
    };
  }

  private async consumeWithPrismaTransaction(
    cleanKey: string,
    maxRequests: number,
    windowMs: number,
    cutoff: number,
    nowMs: number,
    expiresAt: Date
  ): Promise<RateLimitConsumeResult> {
    const prisma = this.databaseService.getClient();
    const maxAttempts = 3;
    let lastError: unknown;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        return await prisma.$transaction(
          async (tx) => {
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
          },
          {
            maxWait: 4_000,
            timeout: 8_000,
          }
        );
      } catch (error) {
        lastError = error;
        if (attempt < maxAttempts && isTransientRateLimitDbError(error)) {
          await new Promise((resolve) => setTimeout(resolve, attempt * 75));
          continue;
        }
        throw error;
      }
    }

    throw lastError;
  }

  async consume(
    bucketKey: string,
    maxRequests: number,
    windowSeconds: number,
    nowMs: number = Date.now()
  ): Promise<RateLimitConsumeResult> {
    const windowMs = windowSeconds * 1000;
    const cutoff = nowMs - windowMs;
    const expiresAt = new Date(nowMs + windowMs);
    const cleanKey = bucketKey.slice(0, 320);

    const hasPool =
      typeof (this.databaseService as { getPool?: unknown }).getPool === 'function';

    if (hasPool) {
      const maxAttempts = 2;
      let lastError: unknown;
      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
          return await this.consumeWithPool(
            cleanKey,
            maxRequests,
            windowMs,
            cutoff,
            nowMs,
            expiresAt
          );
        } catch (error) {
          lastError = error;
          if (attempt < maxAttempts && isTransientRateLimitDbError(error)) {
            await new Promise((resolve) => setTimeout(resolve, 60));
            continue;
          }
          throw error;
        }
      }
      throw lastError;
    }

    return this.consumeWithPrismaTransaction(
      cleanKey,
      maxRequests,
      windowMs,
      cutoff,
      nowMs,
      expiresAt
    );
  }
}

const defaultMemoryStore = new MemoryRateLimitStore();
const PRIMARY_STORE_CONSUME_TIMEOUT_MS = 3_500;

export function extractClientIp(req: Request): string {
  const forwarded = req.header('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  return req.ip || req.socket.remoteAddress || 'unknown';
}

function consumeWithTimeout(
  store: RateLimitStore,
  fullKey: string,
  maxRequests: number,
  windowSeconds: number
): Promise<RateLimitConsumeResult> {
  return new Promise<RateLimitConsumeResult>((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new Error(`Primary rate limit store timed out after ${PRIMARY_STORE_CONSUME_TIMEOUT_MS}ms`));
    }, PRIMARY_STORE_CONSUME_TIMEOUT_MS);
    timer.unref?.();

    store
      .consume(fullKey, maxRequests, windowSeconds)
      .then((res) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(res);
      })
      .catch((err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(err);
      });
  });
}

export function createRateLimiter(
  options: RateLimitOptions
): (req: Request, res: Response, next: NextFunction) => void {
  const store = options.store ?? defaultMemoryStore;

  return (req, res, next) => {
    const identifierKey = options.keyResolver(req, res);
    const fullKey = `${options.bucket}:${identifierKey}`;

    const handleResult = (result: RateLimitConsumeResult) => {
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
    };

    void consumeWithTimeout(store, fullKey, options.maxRequests, options.windowSeconds)
      .then(handleResult)
      .catch((error) => {
        console.warn(
          '[rate-limit] primary store error; falling back to in-memory limiter:',
          error instanceof Error ? error.message : 'Unknown store error'
        );
        return defaultMemoryStore
          .consume(fullKey, options.maxRequests, options.windowSeconds)
          .then(handleResult)
          .catch((fallbackError) => {
            console.error(
              '[rate-limit] fallback store failure:',
              fallbackError instanceof Error ? fallbackError.message : 'Unknown store error'
            );
            res.status(503).json({
              error: {
                code: 'SERVICE_UNAVAILABLE',
                message: 'Rate limiting service is temporarily unavailable.',
                requestId: String(res.locals.requestId ?? ''),
              },
            });
          });
      });
  };
}

import type { ConnectedProduct, SecurityState, SessionDevice } from '../services/types';

export interface CachedAccountSummary {
  userId: string;
  security: SecurityState;
  devices: SessionDevice[];
  products: ConnectedProduct[];
  updatedAt: number;
}

const SUMMARY_CACHE_TTL_MS = 60_000;

let cachedSummary: CachedAccountSummary | null = null;

export function getCachedAccountSummary(userId: string | undefined): CachedAccountSummary | null {
  if (!userId || !cachedSummary || cachedSummary.userId !== userId) {
    return null;
  }
  if (Date.now() - cachedSummary.updatedAt > SUMMARY_CACHE_TTL_MS) {
    return null;
  }
  return cachedSummary;
}

export function setCachedAccountSummary(entry: Omit<CachedAccountSummary, 'updatedAt'>): void {
  cachedSummary = {
    ...entry,
    updatedAt: Date.now(),
  };
}

export function clearCachedAccountSummary(): void {
  cachedSummary = null;
}

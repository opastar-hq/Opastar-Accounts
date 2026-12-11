import type { ConnectedProduct, SecurityState, SessionDevice } from '../services/types';

export interface CachedAccountSummary {
  userId: string;
  security: SecurityState;
  devices: SessionDevice[];
  products: ConnectedProduct[];
  updatedAt: number;
}

const SUMMARY_CACHE_TTL_MS = 60_000;
const SUMMARY_STORAGE_KEY = 'opastar_account_summary_v1';

let cachedSummary: CachedAccountSummary | null = null;

function readStorageCache(): CachedAccountSummary | null {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return null;
    const raw = window.sessionStorage.getItem(SUMMARY_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedAccountSummary;
    if (!parsed || typeof parsed.userId !== 'string' || typeof parsed.updatedAt !== 'number') {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function getCachedAccountSummary(userId: string | undefined): CachedAccountSummary | null {
  if (!userId) return null;
  const candidate =
    cachedSummary && cachedSummary.userId === userId ? cachedSummary : readStorageCache();
  if (!candidate || candidate.userId !== userId) {
    return null;
  }
  if (Date.now() - candidate.updatedAt > SUMMARY_CACHE_TTL_MS) {
    return null;
  }
  cachedSummary = candidate;
  return candidate;
}

export function setCachedAccountSummary(entry: Omit<CachedAccountSummary, 'updatedAt'>): void {
  const next: CachedAccountSummary = {
    ...entry,
    updatedAt: Date.now(),
  };
  cachedSummary = next;
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.setItem(SUMMARY_STORAGE_KEY, JSON.stringify(next));
    }
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export function clearCachedAccountSummary(): void {
  cachedSummary = null;
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.removeItem(SUMMARY_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

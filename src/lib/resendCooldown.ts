import { useCallback, useEffect, useState } from 'react';

export const RESEND_COOLDOWN_SECONDS = 60; // 1 minute
const STORAGE_PREFIX = 'opastar_resend_until';

export function buildResendStorageKey(flow: string, scope?: string): string {
  const normalizedScope = (scope ?? '').trim().toLowerCase() || 'default';
  return `${STORAGE_PREFIX}:${flow}:${normalizedScope}`;
}

export function formatCooldownTime(totalSeconds: number): string {
  const clamped = Math.max(0, Math.ceil(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function computeRemainingSeconds(
  expiresAtMs: number | null,
  nowMs: number = Date.now()
): number {
  if (expiresAtMs === null || !Number.isFinite(expiresAtMs)) {
    return 0;
  }
  return Math.max(0, Math.ceil((expiresAtMs - nowMs) / 1000));
}

function readStoredExpiry(storageKey: string): number | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function writeStoredExpiry(storageKey: string, expiresAtMs: number): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(storageKey, String(expiresAtMs));
  } catch {
    // Ignore storage restrictions.
  }
}

function removeStoredExpiry(storageKey: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(storageKey);
  } catch {
    // Ignore storage restrictions.
  }
}

export function setResendCooldown(
  flow: string,
  scope?: string,
  seconds: number = RESEND_COOLDOWN_SECONDS
): number {
  const cleanSeconds = Math.max(1, Math.ceil(seconds));
  const expiresAtMs = Date.now() + cleanSeconds * 1000;
  writeStoredExpiry(buildResendStorageKey(flow, scope), expiresAtMs);
  return cleanSeconds;
}

export function ensureResendCooldown(
  flow: string,
  scope?: string,
  seconds: number = RESEND_COOLDOWN_SECONDS
): number {
  const key = buildResendStorageKey(flow, scope);
  const existing = readStoredExpiry(key);
  if (existing !== null) {
    return computeRemainingSeconds(existing);
  }
  return setResendCooldown(flow, scope, seconds);
}

export function useResendCooldown(flow: string, scope?: string) {
  const storageKey = buildResendStorageKey(flow, scope);
  const [secondsLeft, setSecondsLeft] = useState<number>(() =>
    computeRemainingSeconds(readStoredExpiry(storageKey))
  );

  const syncFromStorage = useCallback(() => {
    setSecondsLeft(computeRemainingSeconds(readStoredExpiry(storageKey)));
  }, [storageKey]);

  useEffect(() => {
    syncFromStorage();
  }, [syncFromStorage]);

  useEffect(() => {
    if (secondsLeft <= 0) return;

    const timer = window.setInterval(syncFromStorage, 1000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncFromStorage();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [secondsLeft, syncFromStorage]);

  const startCooldown = useCallback(
    (seconds: number = RESEND_COOLDOWN_SECONDS) => {
      const cleanSeconds = Math.max(1, Math.ceil(seconds));
      writeStoredExpiry(storageKey, Date.now() + cleanSeconds * 1000);
      setSecondsLeft(cleanSeconds);
    },
    [storageKey]
  );

  const ensureStarted = useCallback(
    (seconds: number = RESEND_COOLDOWN_SECONDS) => {
      const existing = readStoredExpiry(storageKey);
      if (existing !== null) {
        const remaining = computeRemainingSeconds(existing);
        setSecondsLeft(remaining);
        return remaining;
      }
      const cleanSeconds = Math.max(1, Math.ceil(seconds));
      writeStoredExpiry(storageKey, Date.now() + cleanSeconds * 1000);
      setSecondsLeft(cleanSeconds);
      return cleanSeconds;
    },
    [storageKey]
  );

  const clearCooldown = useCallback(() => {
    removeStoredExpiry(storageKey);
    setSecondsLeft(0);
  }, [storageKey]);

  return {
    secondsLeft,
    formattedTime: formatCooldownTime(secondsLeft),
    isActive: secondsLeft > 0,
    startCooldown,
    ensureStarted,
    clearCooldown,
  };
}

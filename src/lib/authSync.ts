const AUTH_SYNC_CHANNEL = 'opastar_auth_sync';
const AUTH_SYNC_STORAGE_KEY = 'opastar_auth_sync_event';

export type CrossTabAuthEventType = 'signed-out' | 'signed-in';

export interface CrossTabAuthEvent {
  type: CrossTabAuthEventType;
  tabId: string;
  ts: number;
}

const currentTabId = (() => {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
  } catch {
    // Fallback below if crypto.randomUUID is unavailable.
  }
  return `tab_${Math.random().toString(36).slice(2)}_${Date.now().toString(36)}`;
})();

export function broadcastCrossTabAuthEvent(type: CrossTabAuthEventType): void {
  if (typeof window === 'undefined') return;
  const payload: CrossTabAuthEvent = {
    type,
    tabId: currentTabId,
    ts: Date.now(),
  };

  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const channel = new BroadcastChannel(AUTH_SYNC_CHANNEL);
      channel.postMessage(payload);
      channel.close();
    }
  } catch {
    // Ignore restricted BroadcastChannel environments.
  }

  try {
    window.localStorage.setItem(AUTH_SYNC_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota or private-mode restrictions.
  }
}

export function subscribeCrossTabAuthEvents(
  handler: (event: CrossTabAuthEvent) => void
): () => void {
  if (typeof window === 'undefined') return () => undefined;

  let lastHandledKey = '';
  const dispatchIfRemote = (raw: unknown) => {
    if (!raw || typeof raw !== 'object') return;
    const candidate = raw as Partial<CrossTabAuthEvent>;
    if (
      (candidate.type !== 'signed-out' && candidate.type !== 'signed-in') ||
      typeof candidate.tabId !== 'string' ||
      typeof candidate.ts !== 'number'
    ) {
      return;
    }
    if (candidate.tabId === currentTabId) return;

    const dedupeKey = `${candidate.tabId}:${candidate.ts}:${candidate.type}`;
    if (dedupeKey === lastHandledKey) return;
    lastHandledKey = dedupeKey;

    handler({
      type: candidate.type,
      tabId: candidate.tabId,
      ts: candidate.ts,
    });
  };

  let channel: BroadcastChannel | null = null;
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel(AUTH_SYNC_CHANNEL);
      channel.onmessage = (msg) => {
        dispatchIfRemote(msg.data);
      };
    }
  } catch {
    channel = null;
  }

  const onStorage = (e: StorageEvent) => {
    if (e.key !== AUTH_SYNC_STORAGE_KEY || !e.newValue) return;
    try {
      dispatchIfRemote(JSON.parse(e.newValue));
    } catch {
      // Ignore malformed storage payloads.
    }
  };

  window.addEventListener('storage', onStorage);

  return () => {
    window.removeEventListener('storage', onStorage);
    if (channel) {
      try {
        channel.close();
      } catch {
        // Ignore close errors.
      }
    }
  };
}

/** Saved by /connect so a business that registers first can finish connecting from its dashboard. */
export const PENDING_CONNECT_KEY = "zl_pending_connect";

export interface PendingConnect {
  t: string;
  origin: string;
  saved_at: number;
}

const MAX_AGE_MS = 30 * 60 * 1000; // connect links last 30 minutes

export function readPendingConnect(): PendingConnect | null {
  try {
    const raw = window.localStorage.getItem(PENDING_CONNECT_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as PendingConnect;
    if (!p?.t || !p.origin || Date.now() - p.saved_at > MAX_AGE_MS) {
      window.localStorage.removeItem(PENDING_CONNECT_KEY);
      return null;
    }
    return p;
  } catch {
    return null;
  }
}

export function hostOf(origin: string): string {
  try {
    return new URL(origin).host;
  } catch {
    return origin;
  }
}

import { decodeGistSnapshot } from "../shared/notesEnvelope";
import { isLanguageSetting, type LanguageSetting } from "../shared/language";

export const CACHE_KEY = "firstlight.online.cache.v1";
const BACKOFF_KEY = "firstlight.online.backoff.v1";
export const ONLINE_CACHE_TTL_MS = 10 * 60 * 1000;
export const ONLINE_RETRY_DELAY_MS = 60 * 1000;

// Store only the verified file, never the API response, token or decrypted Notes.
export interface CachedFile {
  language?: LanguageSetting;
  gistId: string;
  gistUrl: string;
  remoteUpdatedAt: string;
  content: string;
}

interface CacheEntry {
  fetchedAt: number;
  file: CachedFile | null; // Cache a successful empty discovery too.
}

function storage(remember: boolean) {
  return remember ? localStorage : sessionStorage;
}

export async function readOnlineCache(token: string, remember: boolean, signal?: AbortSignal) {
  try {
    const raw = storage(remember).getItem(CACHE_KEY);
    if (!raw) return;
    const { fetchedAt, file } = JSON.parse(raw) as CacheEntry;
    if (!Number.isFinite(fetchedAt)) return;
    if (file === null) return { fetchedAt, file };
    if (typeof file.gistId !== "string" || !file.gistId || !Number.isFinite(Date.parse(file.remoteUpdatedAt)) || typeof file.content !== "string") return;
    if (!isLanguageSetting(file.language)) delete file.language;
    const url = new URL(file.gistUrl);
    if (url.origin !== "https://gist.github.com" || url.username || url.password) return;
    // Authentication also binds the cache to the current token, even for zero Notes.
    const { snapshot } = await decodeGistSnapshot(file.content, token, signal);
    return { fetchedAt, file, snapshot };
  } catch {
    return undefined;
  }
}

export function writeOnlineCache(remember: boolean, file: CachedFile | null, fetchedAt = Date.now()): boolean {
  try {
    storage(remember).setItem(CACHE_KEY, JSON.stringify({ fetchedAt, file } satisfies CacheEntry));
    storage(remember).removeItem(BACKOFF_KEY);
    return true;
  } catch {
    return false;
  }
}

export function clearOnlineCache(): void {
  for (const remember of [true, false]) {
    try {
      storage(remember).removeItem(CACHE_KEY);
      storage(remember).removeItem(BACKOFF_KEY);
    } catch {
      // A blocked store must not prevent clearing the other one.
    }
  }
}

export function isOnlineCacheFresh(fetchedAt: number, now = Date.now()): boolean {
  const age = now - fetchedAt;
  return age >= 0 && age < ONLINE_CACHE_TTL_MS;
}

export function canAttemptOnlineRefresh(remember: boolean, now = Date.now()): boolean {
  try {
    return !(Number(storage(remember).getItem(BACKOFF_KEY)) > now);
  } catch {
    return true;
  }
}

/** A short lease also covers a navigation that interrupts a background request. */
export function deferOnlineRefresh(remember: boolean, retryAt?: number, now = Date.now()): void {
  try {
    const until = Math.max(now + ONLINE_RETRY_DELAY_MS, retryAt !== undefined && Number.isFinite(retryAt) ? retryAt : 0);
    storage(remember).setItem(BACKOFF_KEY, String(until));
  } catch {
    // Cache failures must not prevent a manual connection.
  }
}

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS, snapshotFrom } from "../shared/model";
import { encodeGistSnapshot } from "../shared/notesEnvelope";
import {
  ONLINE_CACHE_TTL_MS,
  ONLINE_RETRY_DELAY_MS,
  canAttemptOnlineRefresh,
  clearOnlineCache,
  isOnlineCacheFresh,
  readOnlineCache,
  deferOnlineRefresh,
  writeOnlineCache
} from "./onlineCache";

function mockStorage() {
  const items = new Map<string, string>();
  return {
    setItem: (key: string, value: string) => items.set(key, value),
    getItem: (key: string) => items.get(key) ?? null,
    removeItem: (key: string) => items.delete(key)
  };
}

beforeEach(() => {
  vi.stubGlobal("localStorage", mockStorage());
  vi.stubGlobal("sessionStorage", mockStorage());
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const key = "firstlight.online.cache.v1";
const token = "firstlight-cache-test";
const time = "2026-08-01T10:00:00.000+08:00";
const snapshot = snapshotFrom([{ title: "Cached", url: "https://cached.test" }], DEFAULT_SETTINGS, [
  { id: "a", name: "Note", content: "private note body", createtime: time, updatetime: time }
]);
const file = { gistId: "a", gistUrl: "https://gist.github.com/a", remoteUpdatedAt: time, content: await encodeGistSnapshot(snapshot, token) };

describe("Online snapshot cache", () => {
  it.each([true, false])("authenticates before display and respects remember=%s", async (remember) => {
    expect(writeOnlineCache(remember, file, 1000)).toBe(true);
    const raw = (remember ? localStorage : sessionStorage).getItem(key);
    expect(raw).not.toContain("private note body");
    expect(raw).not.toContain(token);
    expect(await readOnlineCache(token, !remember)).toBeUndefined();
    expect(await readOnlineCache("other-token", remember)).toBeUndefined();
    expect((await readOnlineCache(token, remember))?.snapshot).toEqual(snapshot);
    expect(isOnlineCacheFresh(1000, 1000 + ONLINE_CACHE_TTL_MS - 1)).toBe(true);
    expect(isOnlineCacheFresh(1000, 1000 + ONLINE_CACHE_TTL_MS)).toBe(false);
    expect(isOnlineCacheFresh(1000, 999)).toBe(false);
  });

  it.each([
    "not json",
    "null",
    "{}",
    JSON.stringify({ fetchedAt: 123, file: { ...file, gistUrl: "javascript:alert(1)" } }),
    JSON.stringify({ fetchedAt: 123, file: { ...file, content: "{}" } })
  ])("ignores invalid records (%#)", async (raw) => {
    localStorage.setItem(key, raw);
    expect(await readOnlineCache(token, true)).toBeUndefined();
  });

  it("clears both scopes and retries after failures, never before a server deadline", async () => {
    deferOnlineRefresh(true, undefined, 1000);
    expect(canAttemptOnlineRefresh(true, 1000 + ONLINE_RETRY_DELAY_MS - 1)).toBe(false);
    expect(canAttemptOnlineRefresh(true, 1000 + ONLINE_RETRY_DELAY_MS)).toBe(true);
    expect(canAttemptOnlineRefresh(false, 1000)).toBe(true);
    deferOnlineRefresh(true, 500_000, 1000);
    expect(canAttemptOnlineRefresh(true, 499_999)).toBe(false);
    expect(canAttemptOnlineRefresh(true, 500_000)).toBe(true);
    writeOnlineCache(true, null);
    expect((await readOnlineCache(token, true))?.file).toBeNull();
    expect(canAttemptOnlineRefresh(true, 1000)).toBe(true);
    writeOnlineCache(false, file);
    deferOnlineRefresh(false);
    clearOnlineCache();
    expect(await readOnlineCache(token, false)).toBeUndefined();
    expect(await readOnlineCache(token, true)).toBeUndefined();
    expect(canAttemptOnlineRefresh(false)).toBe(true);
  });

  it("survives blocked storage", async () => {
    vi.stubGlobal("localStorage", undefined);
    expect(await readOnlineCache(token, true)).toBeUndefined();
    expect(canAttemptOnlineRefresh(true)).toBe(true);
    expect(writeOnlineCache(true, file)).toBe(false);
    expect(() => deferOnlineRefresh(true)).not.toThrow();
    expect(() => clearOnlineCache()).not.toThrow();
  });
});

// @vitest-environment jsdom
import { act, StrictMode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ONLINE_CACHE_TTL_MS, readOnlineCache, writeOnlineCache } from "./onlineCache";
import { OnlineApp } from "./OnlineApp";
import { DEFAULT_SETTINGS, snapshotFrom } from "../shared/model";
import { click, control, input, key, mountUi } from "./testing";

vi.mock("./DynamicBackground", () => ({ DynamicBackground: () => null }));
// The storage tests exercise real encrypted files. Here we control network timing.
vi.mock("../shared/notesEnvelope", () => ({
  decodeGistSnapshot: async (title: string) => ({ snapshot: snapshotFrom([{ title, url: "https://cached.test" }], DEFAULT_SETTINGS) })
}));
const gistCalls = { discover: 0, read: 0, failRead: false, empty: false, settings: DEFAULT_SETTINGS, wait: undefined as Promise<void> | undefined };
vi.mock("../shared/gist", async () => {
  const actual = await vi.importActual<typeof import("../shared/gist")>("../shared/gist");
  return {
    ...actual,
    GistClient: class {
      constructor(private token: string) {}
      async discover() {
        gistCalls.discover += 1;
        if (this.token === "offline-token") throw new Error("Network unavailable");
        if (this.token !== "valid-test-token") throw new Error("Bad credentials");
        return gistCalls.empty ? [] : [{ gistId: "a", updatedAt: "2026-08-03T02:00:00Z" }];
      }
      async read(_id: string, verified: (text: string) => void) {
        gistCalls.read += 1;
        if (gistCalls.wait) await gistCalls.wait;
        if (gistCalls.failRead) throw new Error("Network unavailable");
        verified("Old account");
        return {
          snapshot: snapshotFrom([{ title: "Old account", url: "https://old.test" }], gistCalls.settings),
          gistId: "a",
          htmlUrl: "https://gist.github.com/a",
          updatedAt: "2026-08-03T02:00:00Z"
        };
      }
    }
  };
});

let mounted: Awaited<ReturnType<typeof mountUi>> | undefined;
function cacheSnapshot(title = "Cached account", fetchedAt = Date.now(), remoteUpdatedAt = "2026-08-01T02:00:00Z") {
  writeOnlineCache(true, { gistId: "a", gistUrl: "https://gist.github.com/a", remoteUpdatedAt, content: title }, fetchedAt);
}

afterEach(async () => {
  await mounted?.unmount();
  vi.useRealTimers();
  localStorage.clear();
  sessionStorage.clear();
  gistCalls.discover = 0;
  gistCalls.read = 0;
  gistCalls.failRead = false;
  gistCalls.empty = false;
  gistCalls.settings = DEFAULT_SETTINGS;
  gistCalls.wait = undefined;
});

describe("Online connection state", () => {
  it("retains a remembered credential when startup reconnection fails", async () => {
    localStorage.setItem("firstlight.online.token", "offline-token");
    mounted = await mountUi(<OnlineApp />);
    expect(localStorage.getItem("firstlight.online.token")).toBe("offline-token");
    expect(document.querySelector(".sync-toast")?.textContent).toContain("Network unavailable");
  });

  it("reports repaired local fields outside the settings drawer", async () => {
    localStorage.setItem("firstlight.online.settings", JSON.stringify({ ...DEFAULT_SETTINGS, foreground: { color: "bad", fontSize: 18 } }));
    mounted = await mountUi(<OnlineApp />);
    expect(document.querySelector(".sync-toast")?.textContent).toContain("foreground.color");
  });
  it("reloads a session credential correctly under StrictMode", async () => {
    sessionStorage.setItem("firstlight.online.token", "valid-test-token");
    mounted = await mountUi(
      <StrictMode>
        <OnlineApp />
      </StrictMode>
    );
    expect(document.querySelector(".bookmark-cell")?.textContent).toContain("Old account");
  });
  it.each(["wrong-token", "非 ASCII token"])("clears old account content and credentials when replacement %s fails", async (replacement) => {
    mounted = await mountUi(<OnlineApp />);
    await click(control("Open settings"));
    await input(control<HTMLInputElement>("GitHub token"), "valid-test-token");
    await click(document.querySelector<HTMLButtonElement>(".token-row button")!);
    expect(document.querySelector(".bookmark-cell")?.textContent).toContain("Old account");
    await input(control<HTMLInputElement>("GitHub token"), replacement);
    await click(document.querySelector<HTMLButtonElement>(".token-row button")!);
    expect(document.querySelector(".bookmark-cell")).toBeNull();
    expect(document.querySelector('[role="alert"]')?.textContent).toBeTruthy();
    expect(sessionStorage.getItem("firstlight.online.token")).toBeNull();
    await key(control("GitHub token"), "Escape");
  });
});

describe("Online local persistence", () => {
  it("flushes Online settings before immediate pagehide", async () => {
    vi.useFakeTimers();
    mounted = await mountUi(<OnlineApp />);
    await click(control("Open settings"));
    await input(control<HTMLInputElement>("Text size"), "19");
    await act(async () => window.dispatchEvent(new Event("pagehide")));
    expect(localStorage.getItem("firstlight.online.settings")).toContain("19");
  });
  it("keeps a connection error visible after unrelated settings are saved", async () => {
    vi.useFakeTimers();
    mounted = await mountUi(<OnlineApp />);
    await click(control("Open settings"));
    await input(control<HTMLInputElement>("GitHub token"), "offline-token");
    await click(document.querySelector<HTMLButtonElement>(".token-row button")!);
    expect(document.querySelector(".error-card")?.textContent).toContain("Network unavailable");
    await input(control<HTMLInputElement>("Text size"), "19");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(130);
    });
    expect(document.querySelector(".error-card")?.textContent).toContain("Network unavailable");
    expect(localStorage.getItem("firstlight.online.settings")).toContain("19");
  });
  it("allows clearing an offline remembered token", async () => {
    localStorage.setItem("firstlight.online.token", "offline-token");
    mounted = await mountUi(<OnlineApp />);
    await click(control("Open settings"));
    await input(control<HTMLInputElement>("GitHub token"), "");
    const button = document.querySelector<HTMLButtonElement>(".token-row button")!;
    expect(button.disabled).toBe(false);
    await click(button);
    expect(localStorage.getItem("firstlight.online.token")).toBeNull();
    expect(sessionStorage.getItem("firstlight.online.token")).toBeNull();
  });
});

describe("Online display settings refresh", () => {
  const key = "firstlight.online.settings";
  const mobile = { ...DEFAULT_SETTINGS, foreground: { ...DEFAULT_SETTINGS.foreground, fontSize: 19 }, clockPosition: "right" as const };
  const refresh = () => click(document.querySelector<HTMLButtonElement>(".sync-actions-readonly button")!);

  it("keeps language local until manual refresh, ignoring the obsolete preference and its timestamp", async () => {
    localStorage.setItem("firstlight.online.token", "valid-test-token");
    localStorage.setItem("firstlight.language.v1", JSON.stringify({ preference: "zh", updatedAt: Number.MAX_SAFE_INTEGER, gistId: "a" }));
    cacheSnapshot();
    mounted = await mountUi(<OnlineApp />);
    await click(control("Open settings"));
    await click(document.querySelector<HTMLButtonElement>('.language-settings button[lang="zh-CN"]')!);
    await act(async () => window.dispatchEvent(new Event("pagehide")));
    expect(JSON.parse(localStorage.getItem(key)!).language).toBe("zh");
    expect(document.documentElement.lang).toBe("zh-CN");
    expect(gistCalls.discover).toBe(0);
    expect(gistCalls.read).toBe(0);
    gistCalls.settings = { ...DEFAULT_SETTINGS, language: "en" };
    await refresh();
    expect(document.documentElement.lang).toBe("en");
    expect(document.querySelector('.language-settings button[lang="en"]')?.getAttribute("aria-pressed")).toBe("true");
    expect(localStorage.getItem(key)).toBeNull();
  });

  it.each(["auto", "en"] as const)("background refresh only replaces a phone language when the desktop choice changed to %s", async (language) => {
    localStorage.setItem("firstlight.online.token", "valid-test-token");
    localStorage.setItem(key, JSON.stringify({ ...mobile, language: "zh" }));
    cacheSnapshot("Older revision", Date.now() - ONLINE_CACHE_TTL_MS);
    gistCalls.settings = { ...DEFAULT_SETTINGS, language, clockPosition: "center" };
    mounted = await mountUi(<OnlineApp />);
    expect(document.documentElement.lang).toBe(language === "auto" ? "zh-CN" : "en");
    expect(document.querySelector(".clock-center")).not.toBeNull();
    expect(JSON.parse(localStorage.getItem(key)!).foreground.fontSize).toBe(19);
  });

  it("uses the verified PC config on explicit refresh even when the timestamp and cached config already match", async () => {
    localStorage.setItem("firstlight.online.token", "valid-test-token");
    localStorage.setItem(key, JSON.stringify(mobile));
    cacheSnapshot("Same revision", Date.now(), "2026-08-03T02:00:00Z");
    mounted = await mountUi(<OnlineApp />);
    await click(control("Open settings"));
    expect(control<HTMLInputElement>("Text size").value).toBe("19");
    await refresh();
    expect(control<HTMLInputElement>("Text size").value).toBe(String(DEFAULT_SETTINGS.foreground.fontSize));
    expect(document.querySelector(".clock-left")).not.toBeNull();
    expect(localStorage.getItem(key)).toBeNull();
    await mounted.unmount();
    mounted = await mountUi(<OnlineApp />);
    expect(document.querySelector(".clock-left")).not.toBeNull();
    expect(gistCalls.read).toBe(1);
  });

  it("keeps the local override on failure but cancels an older delayed save when retry succeeds", async () => {
    vi.useFakeTimers();
    localStorage.setItem("firstlight.online.token", "valid-test-token");
    localStorage.setItem(key, JSON.stringify(mobile));
    cacheSnapshot();
    mounted = await mountUi(<OnlineApp />);
    await click(control("Open settings"));
    gistCalls.failRead = true;
    await refresh();
    expect(control<HTMLInputElement>("Text size").value).toBe("19");
    expect(JSON.parse(localStorage.getItem(key)!).foreground.fontSize).toBe(19);
    gistCalls.failRead = false;
    await input(control<HTMLInputElement>("Text size"), "22");
    await refresh();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(150);
    });
    expect(control<HTMLInputElement>("Text size").value).toBe(String(DEFAULT_SETTINGS.foreground.fontSize));
    expect(localStorage.getItem(key)).toBeNull();
  });

  it("does not discard an edit made while the PC snapshot is downloading", async () => {
    let release!: () => void;
    gistCalls.wait = new Promise<void>((resolve) => {
      release = resolve;
    });
    localStorage.setItem("firstlight.online.token", "valid-test-token");
    cacheSnapshot();
    mounted = await mountUi(<OnlineApp />);
    await click(control("Open settings"));
    await refresh();
    await input(control<HTMLInputElement>("Text size"), "21");
    await act(async () => release());
    expect(control<HTMLInputElement>("Text size").value).toBe("21");
  });

  it("applies changed desktop settings during a background check without resetting unrelated phone choices", async () => {
    localStorage.setItem("firstlight.online.token", "valid-test-token");
    localStorage.setItem(key, JSON.stringify(mobile));
    cacheSnapshot("Older revision", Date.now() - ONLINE_CACHE_TTL_MS);
    gistCalls.settings = { ...DEFAULT_SETTINGS, clockPosition: "center", features: { ...DEFAULT_SETTINGS.features, searchPosition: "hidden" } };
    mounted = await mountUi(<OnlineApp />);
    expect(document.querySelector(".clock-center")).not.toBeNull();
    expect(document.querySelector(".search-shell")).toBeNull();
    await click(control("Open settings"));
    expect(control<HTMLInputElement>("Text size").value).toBe("19");
  });
});

describe("Online snapshot cache in the app", () => {
  it("renders a fresh cache immediately without calling GitHub", async () => {
    localStorage.setItem("firstlight.online.token", "valid-test-token");
    cacheSnapshot();
    mounted = await mountUi(<OnlineApp />);
    expect(document.querySelector(".bookmark-cell")?.textContent).toContain("Cached account");
    expect(document.querySelector(".sync-toast")).toBeNull();
    expect(gistCalls.discover).toBe(0);
    expect(gistCalls.read).toBe(0);
  });

  it("keeps showing a stale cache when its background refresh fails and does not retry on every open", async () => {
    localStorage.setItem("firstlight.online.token", "valid-test-token");
    cacheSnapshot("Stale account", Date.now() - ONLINE_CACHE_TTL_MS - 1);
    gistCalls.failRead = true;
    mounted = await mountUi(<OnlineApp />);
    expect(document.querySelector(".bookmark-cell")?.textContent).toContain("Stale account");
    expect(gistCalls.discover).toBe(1);
    await mounted.unmount();
    mounted = undefined;

    mounted = await mountUi(<OnlineApp />);
    expect(document.querySelector(".bookmark-cell")?.textContent).toContain("Stale account");
    expect(gistCalls.discover).toBe(1);
  });

  it("refreshes a stale cache in the background and survives a transient outage", async () => {
    localStorage.setItem("firstlight.online.token", "valid-test-token");
    cacheSnapshot("Stale account", Date.now() - ONLINE_CACHE_TTL_MS - 1);
    mounted = await mountUi(<OnlineApp />);
    expect(document.querySelector(".bookmark-cell")?.textContent).toContain("Old account");
    expect(gistCalls.discover).toBe(1);
    expect(gistCalls.read).toBe(1);
    expect((await readOnlineCache("valid-test-token", true))?.snapshot?.bookmarks[0]?.title).toBe("Old account");
    await mounted.unmount();
    mounted = await mountUi(<OnlineApp />);
    expect(document.querySelector(".bookmark-cell")?.textContent).toContain("Old account");
    expect(gistCalls.discover).toBe(1);
  });

  it("lets the settings button force a refresh despite the cache TTL and failure backoff", async () => {
    localStorage.setItem("firstlight.online.token", "valid-test-token");
    cacheSnapshot("Cached account");
    mounted = await mountUi(<OnlineApp />);
    expect(gistCalls.discover).toBe(0);
    await click(control("Open settings"));
    await click([...document.querySelectorAll<HTMLButtonElement>(".sync-actions-readonly button")][0]!);
    expect(document.querySelector(".bookmark-cell")?.textContent).toContain("Old account");
    expect(gistCalls.discover).toBe(1);

    gistCalls.failRead = true;
    await click([...document.querySelectorAll<HTMLButtonElement>(".sync-actions-readonly button")][0]!);
    expect(document.querySelector(".bookmark-cell")?.textContent).toContain("Old account");
    gistCalls.failRead = false;
    await click(document.querySelector<HTMLButtonElement>(".sync-actions-readonly button")!);
    expect(gistCalls.discover).toBe(3);
    expect(document.querySelector(".bookmark-cell")?.textContent).toContain("Old account");
    await key(control("GitHub token"), "Escape");
  });

  it("checks metadata only when an expired snapshot is unchanged", async () => {
    localStorage.setItem("firstlight.online.token", "valid-test-token");
    cacheSnapshot("Unchanged", Date.now() - ONLINE_CACHE_TTL_MS, "2026-08-03T02:00:00Z");
    mounted = await mountUi(<OnlineApp />);
    await act(async () => document.dispatchEvent(new Event("visibilitychange")));
    expect(document.querySelector(".bookmark-cell")?.textContent).toContain("Unchanged");
    expect(gistCalls.discover).toBe(1);
    expect(gistCalls.read).toBe(0);
  });

  it.each(["offline-token", "valid-test-token"])("does not repeat cold failures or empty discoveries on reload: %s", async (token) => {
    localStorage.setItem("firstlight.online.token", token);
    gistCalls.empty = true;
    mounted = await mountUi(<OnlineApp />);
    await mounted.unmount();
    mounted = await mountUi(<OnlineApp />);
    expect(gistCalls.discover).toBe(1);
    expect(gistCalls.read).toBe(0);
  });

  it("clears the cached snapshot when disconnecting", async () => {
    localStorage.setItem("firstlight.online.token", "valid-test-token");
    cacheSnapshot();
    mounted = await mountUi(<OnlineApp />);
    expect(document.querySelector(".bookmark-cell")?.textContent).toContain("Cached account");
    await click(control("Open settings"));
    await input(control<HTMLInputElement>("GitHub token"), "");
    await click(document.querySelector<HTMLButtonElement>(".token-row button")!);
    expect(await readOnlineCache("valid-test-token", true)).toBeUndefined();
    expect(document.querySelector(".bookmark-cell")).toBeNull();
  });
});

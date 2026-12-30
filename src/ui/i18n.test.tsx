// @vitest-environment jsdom
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { resolveLanguage } from "../shared/language";
import { DEFAULT_SETTINGS } from "../shared/model";
import type { AppState } from "../shared/protocol";
import { AppShell } from "./AppShell";
import { click, control, input, mountUi } from "./testing";

vi.mock("./backgrounds/SilkFlow", () => ({ default: () => null }));
const state: AppState = {
  target: "online",
  bookmarks: [{ title: "Untranslated", url: "https://example.test" }],
  settings: { ...DEFAULT_SETTINGS, background: { type: "dynamic", effect: "silk", from: "#fff755", to: "#ffffff", angle: 0, speed: 9 } },
  sync: { phase: "synced", message: "Synced", gistId: "test-scope" },
  tokenConfigured: true,
  openSetupOnLaunch: false
};
let mounted: Awaited<ReturnType<typeof mountUi>> | undefined;
afterEach(async () => {
  await mounted?.unmount();
  localStorage.clear();
  vi.restoreAllMocks();
});
const pick = (lang: string) => click(document.querySelector<HTMLButtonElement>(`.language-settings button[lang=${lang}]`)!);

describe("interface language", () => {
  it.each([
    ["zh-HK", "zh"],
    ["zh", "zh"],
    ["en-US", "en"],
    ["ja", "en"],
    ["ko-KR", "en"]
  ])("resolves %s without adding extra languages", (locale, expected) => {
    expect(resolveLanguage("auto", locale)).toBe(expected);
    expect(resolveLanguage("en", locale)).toBe("en");
    expect(resolveLanguage("zh", locale)).toBe("zh");
  });
  it("follows the primary system language without syncing the resolved language", async () => {
    const locale = vi.spyOn(navigator, "language", "get").mockReturnValue("ja-JP");
    const save = vi.fn();
    mounted = await mountUi(<AppShell state={{ ...state, language: { preference: "auto", updatedAt: 1 } }} onOpenBookmark={vi.fn()} onSaveLanguage={save} />);
    await click(control("Open settings"));
    const system = document.querySelector<HTMLButtonElement>(".language-settings button")!;
    expect(system.textContent).toBe("System");
    expect(system.getAttribute("aria-pressed")).toBe("true");
    await click(system);
    locale.mockReturnValue("zh-CN");
    await act(async () => window.dispatchEvent(new Event("languagechange")));
    expect(system.textContent).toBe("跟随系统");
    expect(document.documentElement.lang).toBe("zh-CN");
    locale.mockReturnValue("ja-JP");
    await act(async () => window.dispatchEvent(new Event("languagechange")));
    expect(document.documentElement.lang).toBe("en");
    expect(save).not.toHaveBeenCalled();
  });
  it("switches a mounted drawer, accessibility and effect hints immediately; preserves typed input and the newest choice", async () => {
    let finish!: () => void;
    const save = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            finish = resolve;
          })
      )
      .mockResolvedValue(undefined);
    mounted = await mountUi(<AppShell state={state} onOpenBookmark={vi.fn()} onSaveLanguage={save} />);
    await click(control("Open settings"));
    await input(control<HTMLInputElement>("GitHub token"), "not-a-real-credential");
    expect(control<HTMLInputElement>("Flow speed").value).toBe("9");
    await pick("zh-CN");
    expect(document.documentElement.lang).toBe("zh-CN");
    expect(document.querySelector(".language-settings label")?.textContent).toBe("语言");
    expect(document.querySelector(".language-settings [role=status]")).toBeNull();
    expect(document.querySelector(".sync-heading-status")?.textContent).toBe("同步中…");
    expect(control<HTMLInputElement>("流动速度").value).toBe("9");
    expect(control<HTMLInputElement>("GitHub 令牌").value).toBe("not-a-real-credential");
    expect(document.querySelector(".drawer-content")?.textContent).toContain("控制丝绸褶皱向前流动的快慢");
    expect(document.querySelector(".bookmark-cell")?.textContent).toContain("Untranslated");
    expect(document.querySelector(".settings-footer a")?.getAttribute("href")).toBe("./help.html?lang=zh");
    await pick("en");
    expect(document.querySelector(".sync-heading-status")?.textContent).toBe("Syncing…");
    expect(control<HTMLInputElement>("Flow speed").value).toBe("9");
    await act(async () => finish());
    expect(save.mock.calls.map((call) => call[0].preference)).toEqual(["zh", "en"]);
    expect(document.documentElement.lang).toBe("en");
    expect(document.querySelector(".sync-heading-status")?.textContent).toBe("Synced");
    expect(document.querySelector(".language-settings [role=status]")).toBeNull();
  });
  it("accepts a newer remote choice without a write and can retry a failed explicit choice", async () => {
    const save = vi.fn().mockRejectedValueOnce(new Error("Forbidden")).mockResolvedValue(undefined);
    const remote = { ...state, language: { preference: "zh" as const, updatedAt: 12 } };
    mounted = await mountUi(<AppShell state={remote} onOpenBookmark={vi.fn()} onSaveLanguage={save} />);
    await click(control("打开设置"));
    expect(save).not.toHaveBeenCalled();
    await pick("en");
    expect(document.querySelector(".language-settings")?.textContent).not.toContain("Language sync failed");
    expect(document.querySelector(".sync-section-title + [role=alert]")?.textContent).toContain("Language sync failed");
    await pick("en");
    expect(save).toHaveBeenCalledTimes(2);
    expect(document.querySelector(".sync-section-title + [role=alert]")).toBeNull();
    await mounted.render(<AppShell state={remote} onOpenBookmark={vi.fn()} onSaveLanguage={save} />);
    expect(document.documentElement.lang).toBe("en");
    await mounted.render(
      <AppShell state={{ ...state, language: { preference: "zh", updatedAt: Date.now() + 5000 } }} onOpenBookmark={vi.fn()} onSaveLanguage={save} />
    );
    expect(document.documentElement.lang).toBe("zh-CN");
    expect(save).toHaveBeenCalledTimes(2);
  });
});

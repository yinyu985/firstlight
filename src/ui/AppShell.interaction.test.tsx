// @vitest-environment jsdom
import { act, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppShell } from "./AppShell";
import { DEFAULT_SETTINGS, type BookmarkItem, type SyncedSettings } from "../shared/model";
import type { AppState } from "../shared/protocol";
import { click, control, input, key, mountUi } from "./testing";

vi.mock("./DynamicBackground", () => ({ DynamicBackground: () => null }));
let mounted: Awaited<ReturnType<typeof mountUi>> | undefined;
afterEach(async () => {
  await mounted?.unmount();
  localStorage.clear();
});

function Harness({
  settings = DEFAULT_SETTINGS,
  open = vi.fn(),
  bookmarks = [{ title: "Work", children: [{ title: "Guide", url: "https://guide.test" }] }]
}: {
  settings?: SyncedSettings;
  open?: (url: string) => void;
  bookmarks?: BookmarkItem[];
}) {
  const [state, setState] = useState<AppState>({
    target: "extension",
    bookmarks,
    notes: [],
    settings,
    sync: { phase: "local-only", message: "Local only" },
    tokenConfigured: false,
    openSetupOnLaunch: false
  });
  return <AppShell state={state} onOpenBookmark={open} onSaveSettings={(settings) => setState((current) => ({ ...current, settings }))} />;
}

describe("AppShell interactions", () => {
  it("blocks remote actions until the token in the field matches the saved connection", async () => {
    const onUpload = vi.fn();
    const onCompareRemote = vi.fn();
    const render = (token: string, error?: string) => (
      <AppShell
        state={{
          target: "extension",
          bookmarks: [],
          settings: DEFAULT_SETTINGS,
          token,
          tokenConfigured: true,
          openSetupOnLaunch: false,
          sync: { phase: "synced", message: "Synced" }
        }}
        error={error}
        onOpenBookmark={vi.fn()}
        onUpload={onUpload}
        onCompareRemote={onCompareRemote}
        onSaveToken={async () => token}
      />
    );
    mounted = await mountUi(render("active"));
    await click(control("Open settings"));
    const field = control<HTMLInputElement>("GitHub token");
    const [upload, compare] = document.querySelectorAll<HTMLButtonElement>(".sync-actions button");
    expect(upload.disabled).toBe(false);
    await input(field, "replacement");
    expect(upload.disabled).toBe(true);
    expect(compare.disabled).toBe(true);
    await mounted.render(render("active", "Bad credentials"));
    await click(upload);
    await click(compare);
    expect(onUpload).not.toHaveBeenCalled();
    expect(onCompareRemote).not.toHaveBeenCalled();
    await input(field, "");
    expect(upload.disabled).toBe(true);
    await click(document.querySelector<HTMLButtonElement>(".restore-token")!);
    expect(field.value).toBe("active");
    expect(compare.disabled).toBe(false);
    await input(field, ' "active" ');
    await click(document.querySelector<HTMLButtonElement>(".token-row button")!);
    expect(field.value).toBe("active");
    expect(compare.disabled).toBe(false);
    await input(field, "replacement");
    await mounted.render(render("replacement"));
    expect(upload.disabled).toBe(false);
    expect(compare.disabled).toBe(false);
  });

  it("shows domain names for unnamed bookmarks in the grid, folders and search results", async () => {
    const url = "https://bbs.hupu.com/all-gambia";
    const open = vi.fn();
    mounted = await mountUi(
      <Harness
        open={open}
        bookmarks={[
          { title: "", url },
          { title: "Work", children: [{ title: " \t ", url }] }
        ]}
      />
    );
    expect(document.querySelector(".cell-name")?.textContent).toBe("hupu");
    const cells = document.querySelectorAll<HTMLButtonElement>(".bookmark-cell");
    await click(cells[0]);
    expect(open).toHaveBeenCalledWith(url);
    await click(cells[1]);
    expect(document.querySelector(".row-title")?.textContent).toBe("hupu");
    await input(control<HTMLInputElement>("Search bookmarks"), "hupu");
    const results = document.querySelectorAll<HTMLButtonElement>(".search-row");
    expect([...results].map((result) => result.textContent)).toEqual(["hupu", "hupu"]);
    expect(results[1].getAttribute("aria-label")).toBe("hupu — Work");
    expect(results[1].title).toBe("Work / hupu");
    open.mockClear();
    await click(results[1]);
    expect(open).toHaveBeenCalledWith(url);
  });

  it("keeps results clickable with a hidden prompt and icon", async () => {
    const open = vi.fn();
    mounted = await mountUi(
      <Harness open={open} settings={{ ...DEFAULT_SETTINGS, features: { ...DEFAULT_SETTINGS.features, searchText: "hidden", searchIcon: false } }} />
    );
    const search = control<HTMLInputElement>("Search bookmarks");
    expect(search.placeholder).toBe("");
    await input(search, "Guide");
    const result = document.querySelector<HTMLButtonElement>(".search-row")!;
    expect(result.textContent).toBe("Guide");
    await click(result);
    expect(open).toHaveBeenCalledWith("https://guide.test");
    await input(search, "unmatched");
    expect(document.querySelector(".search-results")?.textContent).toBe("NO RESULTS");
    await key(search, "Escape");
    expect(document.querySelector(".search-results")).toBeNull();
  });

  it("returns to the first result when refining a scrolled search", async () => {
    const open = vi.fn();
    const bookmarks = Array.from({ length: 80 }, (_, i) => ({ title: "Guide " + i, url: "https://guide.test/" + i }));
    mounted = await mountUi(<Harness open={open} bookmarks={bookmarks} />);
    const field = control<HTMLInputElement>("Search bookmarks");
    await input(field, "Guide");
    const results = mounted.host.querySelector<HTMLElement>(".search-results")!;
    results.scrollTop = 500;
    await input(field, "Guide 1");
    expect(results.scrollTop).toBe(0);
    await key(field, "Enter");
    expect(open).toHaveBeenCalledExactlyOnceWith("https://guide.test/1");
  });

  it("uses / and Enter outside composition and leaves dialog typing alone", async () => {
    const open = vi.fn();
    mounted = await mountUi(<Harness open={open} />);
    await key(document.body, "/");
    const field = control<HTMLInputElement>("Search bookmarks");
    expect(document.activeElement).toBe(field);
    await input(field, "Guide");
    await act(async () => {
      field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, isComposing: true }));
    });
    expect(open).not.toHaveBeenCalled();
    await key(field, "Enter");
    expect(open).toHaveBeenCalledExactlyOnceWith("https://guide.test");
    await key(field, "Escape");
    expect(field.value).toBe("Guide");
    await click(control("Open settings"));
    const token = control<HTMLInputElement>("GitHub token");
    token.focus();
    await key(token, "/");
    expect(document.activeElement).toBe(token);
  });

  it("keeps the existing grid accessible and expands nested folders", async () => {
    mounted = await mountUi(<Harness />);
    await click(document.querySelector<HTMLButtonElement>(".bookmark-cell")!);
    expect(document.querySelector(".folder-row")?.textContent).toBe("Guide");
    await click(control("Open settings"));
    expect(document.querySelector<HTMLElement>(".center-stage")?.inert).toBe(true);
    await key(control("Home grid rows"), "ArrowDown");
    await key(document.activeElement as HTMLElement, "End");
    await click(document.activeElement as HTMLElement);
    expect(control("Home grid rows").textContent).toContain("8");
    await key(control("Home grid rows"), "Escape");
    expect(document.querySelector(".settings-drawer")).toBeNull();
    expect(document.querySelector<HTMLElement>(".center-stage")?.inert).not.toBe(true);
  });

  it("isolates Notes and supports creating and editing a note", async () => {
    mounted = await mountUi(<Harness />);
    await click(control("Open note panel"));
    await act(async () => {
      await vi.dynamicImportSettled();
    });
    await click(control("Create new note"));
    await input(control<HTMLInputElement>("Note title"), "A note");
    await input(control<HTMLTextAreaElement>("Note content"), "My content");
    expect(document.querySelector(".notes-item-title")?.textContent).toBe("A note");
    const created = [...document.querySelectorAll<HTMLButtonElement>(".notes-sort-row button")].find((button) => button.textContent === "CREATED")!;
    await click(created);
    expect(created.getAttribute("aria-pressed")).toBe("true");
    await key(control("Note content"), "Escape");
    expect(document.querySelector(".notes-window")).toBeNull();
  });
});

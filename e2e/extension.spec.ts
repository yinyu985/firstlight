import { expect, test } from "@playwright/test";
import { launchExtensionContext } from "./browser";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { sampleSnapshot } from "./fixtures";
import { expectFolderAttached, expectNotesMetadataVisible, expectNotesSortContained } from "./layoutAssertions";
import { GIST_DESCRIPTION } from "../src/shared/model";
import { decodeGistSnapshot, encodeGistSnapshot } from "../src/shared/notesEnvelope";

test("starts the extension app", async () => {
  const extensionPath = resolve(import.meta.dirname, "../dist/extension");
  const userDataDir = await mkdtemp(join(tmpdir(), "firstlight-e2e-"));
  const context = await launchExtensionContext(userDataDir, extensionPath);

  try {
    let [serviceWorker] = context.serviceWorkers();
    serviceWorker ??= await context.waitForEvent("serviceworker");
    const extensionId = new URL(serviceWorker.url()).host;
    // Reuse Chromium's startup tab so it cannot consume first-run setup in a
    // different page before this test opens the extension.
    const page = context.pages()[0] ?? (await context.newPage());
    const pageErrors: Error[] = [];
    page.on("pageerror", (error) => pageErrors.push(error));

    const newTabUrl = `chrome-extension://${extensionId}/newtab.html`;
    if (page.url() !== newTabUrl && !page.url().startsWith("chrome://newtab")) await page.goto(newTabUrl);

    await expect(page).toHaveTitle("Firstlight");
    await expect(page.getByRole("dialog", { name: "FIRSTLIGHT" })).toBeVisible();
    await expect(page.getByRole("button", { name: "GRADIENT", exact: true })).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: "DYNAMIC", exact: true }).click();
    await page.getByRole("button", { name: "Dynamic background effect" }).click();
    await page.getByRole("option", { name: "AURA" }).click();
    await expect(page.locator(".aura canvas[width]")).toBeVisible();
    await expect(page.getByLabel("Third glow color")).toHaveValue("#d38422");
    await page.getByRole("button", { name: "GRADIENT", exact: true }).click();
    await expect(page.locator(".aura")).toHaveCount(0);
    await page.keyboard.press("Escape");
    const search = page.getByRole("textbox", { name: "Search bookmarks" });
    await expect(search).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Open settings" })).toBeVisible();

    await page.evaluate(async () => {
      const tree = await chrome.bookmarks.getTree();
      await chrome.bookmarks.create({ parentId: tree[0].children![0].id, title: "Regression bookmark", url: "https://example.test/regression" });
      await chrome.bookmarks.create({ parentId: tree[0].children![0].id, title: "", url: "https://bbs.hupu.com/all-gambia" });
      await chrome.bookmarks.create({ parentId: tree[0].children![0].id, title: "", url: "https://例子.中国" });
      const folder = await chrome.bookmarks.create({ parentId: tree[0].children![0].id, title: "Attached folder" });
      await chrome.bookmarks.create({ parentId: folder.id, title: "Folder entry", url: "https://example.test/entry" });
      await chrome.bookmarks.create({ parentId: folder.id, title: "", url: "https://alice.github.io/page" });
    });
    await expect(page.getByRole("button", { name: "Regression bookmark", exact: false })).toBeVisible();
    await expect(search).toHaveAttribute("placeholder", "SEARCH BOOKMARKS");
    await expect(page.locator(".cell-name").filter({ hasText: /^hupu$/ })).toBeVisible();
    await expect(page.locator(".cell-name").filter({ hasText: /^例子$/ })).toBeVisible();
    const folder = page.getByRole("button", { name: "Attached folder", exact: false });
    await folder.click();
    await expect(page.locator(".folder-row").filter({ hasText: /^alice$/ })).toBeVisible();
    await expectFolderAttached(page, "bottom");
    await folder.click();
    await page.getByRole("button", { name: "Open settings" }).click();
    await page.getByRole("button", { name: "Search text position" }).click();
    await page.getByRole("option", { name: "HIDE", exact: true }).click();
    await page.keyboard.press("Escape");
    await search.fill("Regression");
    await expect(page.locator(".search-row")).toHaveText("Regression bookmark");
    await search.fill("例子");
    await expect(page.locator(".search-row")).toHaveText("例子");
    await page.getByRole("button", { name: "Clear search" }).click();

    await page.getByRole("button", { name: "Open note panel" }).click();
    await expectNotesSortContained(page);
    await page.getByRole("group", { name: "Sort notes" }).getByRole("button", { name: "CREATED", exact: true }).click();
    await page.getByRole("button", { name: "Create new note" }).click();
    await page.getByRole("textbox", { name: "Note title" }).fill("Persistent note");
    await page.getByRole("textbox", { name: "Note content" }).fill("Last keystrokes survive closing");
    await expectNotesMetadataVisible(page);
    const initialViewport = page.viewportSize()!;
    await page.setViewportSize({ width: 1024, height: 768 });
    await expectNotesMetadataVisible(page);
    await page.setViewportSize(initialViewport);
    await page.keyboard.press("Escape");
    await expect
      .poll(async () =>
        page.evaluate(async () => {
          const response = await chrome.runtime.sendMessage({ type: "GET_STATE" });
          return response.state.notes[0]?.content;
        })
      )
      .toBe("Last keystrokes survive closing");
    await page.reload();
    await page.getByRole("button", { name: "Open note panel" }).click();
    await expect(page.getByRole("textbox", { name: "Note content" })).toHaveValue("Last keystrokes survive closing");
    // No debounce wait and no normal Notes close before the real page reload.
    await page.getByRole("textbox", { name: "Note content" }).fill("Immediate refresh retains the last input");
    await page.reload();
    await page.getByRole("button", { name: "Open note panel" }).click();
    await expect(page.getByRole("textbox", { name: "Note content" })).toHaveValue("Immediate refresh retains the last input");
    const content = page.getByRole("textbox", { name: "Note content" });
    // Seed the fixture through storage, then measure a real key in the existing
    // large note; CDP bulk insertion is not the input-latency measurement.
    await page.evaluate(async () => {
      const { state } = await chrome.runtime.sendMessage({ type: "GET_STATE" });
      await chrome.runtime.sendMessage({
        type: "SAVE_NOTES",
        base: state.notes,
        notes: [{ ...state.notes[0], content: ("Large note content ".repeat(60) + "\n").repeat(1000) }]
      });
    });
    await expect.poll(() => content.evaluate((node) => (node as HTMLTextAreaElement).value.length)).toBe(1_141_000);
    await content.focus();
    await content.evaluate((node) => {
      const input = node as HTMLTextAreaElement;
      input.setSelectionRange(input.value.length, input.value.length);
      Object.assign(window, {
        firstlightInputLatency: new Promise<number>((resolve) => {
          input.addEventListener(
            "beforeinput",
            () => {
              const started = performance.now();
              requestAnimationFrame(() => resolve(performance.now() - started));
            },
            { once: true }
          );
        })
      });
    });
    await page.keyboard.insertText("!");
    const inputLatency = await page.evaluate(() => (window as typeof window & { firstlightInputLatency: Promise<number> }).firstlightInputLatency);
    // A coarse regression guard, not a cross-hardware latency guarantee.
    expect(inputLatency).toBeLessThan(1000);
    await expect(content).toHaveValue(/!$/);
    await page.keyboard.press("Escape");

    await page.evaluate(async () => {
      const response = (await chrome.runtime.sendMessage({ type: "GET_STATE" })) as {
        state: { settings: Record<string, unknown> };
      };
      await chrome.runtime.sendMessage({
        type: "SAVE_SETTINGS",
        settings: {
          ...response.state.settings,
          background: {
            type: "dynamic",
            effect: "neuroNoise",
            speed: 1,
            parameters: {
              colorFront: "#f4f4f4",
              colorMid: "#248cff",
              colorBack: "#010409",
              brightness: 0.05,
              scale: 1,
              rotation: 0
            }
          }
        }
      });
    });
    await expect(page.locator(".dynamic-background canvas")).toBeVisible();

    await page.reload();
    await expect(page.locator(".app")).toBeVisible();
    await expect(page.locator(".dynamic-background canvas")).toBeVisible();
    expect(await page.locator(".dynamic-background canvas").evaluate((canvas) => (canvas as HTMLCanvasElement).width)).toBeGreaterThan(0);
    expect(pageErrors).toEqual([]);
  } finally {
    await context.close();
    await rm(userDataDir, { recursive: true, force: true });
  }
});

test("switching tabs during a Notes edit cannot replay an old list on close", async () => {
  const profile = await mkdtemp(join(tmpdir(), "firstlight-notes-tabs-"));
  const context = await launchExtensionContext(profile, resolve(import.meta.dirname, "../dist/extension"));
  try {
    const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
    const url = `chrome-extension://${new URL(worker.url()).host}/newtab.html`;
    const first = context.pages()[0] ?? (await context.newPage());
    await first.goto(url);
    await expect(first.locator(".app")).toBeVisible();
    await first.keyboard.press("Escape");
    const second = await context.newPage();
    await second.goto(url);
    await expect(second.locator(".app")).toBeVisible();
    await first.bringToFront();
    await first.getByLabel("Open note panel").click();
    await first.getByLabel("Create new note").click();
    await first.getByLabel("Note title").fill("Alpha");
    // Headless Playwright keeps both tabs visible. Exercise the browser's
    // hide notification while the real extension still has a pending edit.
    await first.evaluate(() => {
      Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await second.bringToFront();
    await second.getByLabel("Open note panel").click();
    await expect(second.getByLabel("Note title")).toHaveValue("Alpha");
    await second.getByLabel("Create new note").click();
    await second.getByLabel("Note title").fill("Beta");
    await expect(first.locator(".notes-item")).toHaveCount(2);
    await first.bringToFront();
    await first.evaluate(() => {
      Reflect.deleteProperty(document, "visibilityState");
      document.dispatchEvent(new Event("visibilitychange"));
    });
    const beta = first.locator(".notes-item").filter({ hasText: "Beta" });
    await beta.focus();
    await first.keyboard.down("Delete");
    await first.keyboard.down("Delete");
    await first.keyboard.up("Delete");
    await expect(first.getByLabel("Confirm delete Beta")).toBeVisible();
    await second.getByLabel("Note content").fill("Newer text from the other tab");
    await expect(first.getByLabel("Confirm delete Beta")).toHaveCount(0);
    await expect(first.getByLabel("Note title")).toHaveValue("Alpha");
    await beta.press("Delete");
    await expect(first.getByLabel("Confirm delete Beta")).toBeVisible();
    await first.getByLabel("Close notes").click();
    await first.reload();
    await first.getByLabel("Open note panel").click();
    await expect(first.locator(".notes-item-title")).toHaveText(["Beta", "Alpha"]);
    await expect(first.getByLabel("Note content")).toHaveValue("Newer text from the other tab");
  } finally {
    await context.close();
    await rm(profile, { recursive: true, force: true });
  }
});

test("an out-of-date tab can add a note without reverting another tab's saved text", async () => {
  const profile = await mkdtemp(join(tmpdir(), "firstlight-notes-overlap-"));
  const context = await launchExtensionContext(profile, resolve(import.meta.dirname, "../dist/extension"));
  try {
    const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
    const url = `chrome-extension://${new URL(worker.url()).host}/newtab.html`;
    const a = context.pages()[0] ?? (await context.newPage());
    await a.goto(url);
    await expect(a.locator(".app")).toBeVisible();
    await a.keyboard.press("Escape");
    await a.getByLabel("Open note panel").click();
    await a.getByLabel("Create new note").click();
    await a.getByLabel("Note title").fill("Alpha");
    await a.getByLabel("Note content").fill("Before");
    const b = await context.newPage();
    await b.goto(url);
    await b.getByLabel("Open note panel").click();
    await expect(b.getByLabel("Note content")).toHaveValue("Before");

    // Hold B's first draft at the message boundary until A has saved. This
    // makes the overlap independent of the machine's storage latency.
    const gate = await b.evaluateHandle(() => {
      const send = chrome.runtime.sendMessage.bind(chrome.runtime);
      let release!: () => void;
      const wait = new Promise<void>((resolve) => {
        release = resolve;
      });
      let held = false;
      Object.assign(chrome.runtime, {
        sendMessage: async (request: { type: string }) => {
          if (request.type === "SAVE_NOTES") {
            held = true;
            await wait;
          }
          return send(request);
        }
      });
      return { release, held: () => held };
    });
    await b.getByLabel("Create new note").click();
    await b.getByLabel("Note title").fill("Beta");
    await expect.poll(() => gate.evaluate((g) => g.held())).toBe(true);
    await a.getByLabel("Note content").fill("Latest from A");
    await expect.poll(() => a.evaluate(async () => (await chrome.storage.local.get("firstlight.notes"))["firstlight.notes"][0].content)).toBe("Latest from A");
    await gate.evaluate((g) => g.release());
    await expect(a.locator(".notes-item")).toHaveCount(2);
    await expect(a.getByLabel("Note content")).toHaveValue("Latest from A");
    await b.locator(".notes-item").filter({ hasText: "Alpha" }).click();
    await expect(b.getByLabel("Note content")).toHaveValue("Latest from A");
    await b.reload();
    await b.getByLabel("Open note panel").click();
    await expect(b.locator(".notes-item")).toHaveCount(2);
    await b.locator(".notes-item").filter({ hasText: "Alpha" }).click();
    await expect(b.getByLabel("Note content")).toHaveValue("Latest from A");
  } finally {
    await context.close();
    await rm(profile, { recursive: true, force: true });
  }
});

test("real extension diff restores remote data and uploads a reviewed local change", async () => {
  const extensionPath = resolve(import.meta.dirname, "../dist/extension");
  const userDataDir = await mkdtemp(join(tmpdir(), "firstlight-sync-e2e-"));
  const context = await launchExtensionContext(userDataDir, extensionPath);
  let snapshot = sampleSnapshot();
  let content = await encodeGistSnapshot(snapshot, "firstlight-e2e-token");
  let uploads = 0;
  await context.route("https://api.github.com/**", async (route) => {
    if (route.request().headers().authorization === "Bearer rejected-e2e-token") {
      await route.fulfill({ status: 401, json: { message: "Bad credentials" } });
      return;
    }
    expect(route.request().headers().authorization).toBe("Bearer firstlight-e2e-token");
    if (route.request().method() === "PATCH") {
      const body = route.request().postDataJSON() as { files: { "firstlight.json": { content: string } } };
      content = body.files["firstlight.json"].content;
      snapshot = (await decodeGistSnapshot(content, "firstlight-e2e-token")).snapshot;
      uploads += 1;
    }
    const gist = {
      id: "fixture-gist",
      public: false,
      description: GIST_DESCRIPTION,
      html_url: "https://gist.github.com/fixture-gist",
      updated_at: "2026-08-03T02:00:00Z",
      files: { "firstlight.json": { content } }
    };
    await route.fulfill({ json: new URL(route.request().url()).pathname === "/gists" ? [gist] : gist });
  });
  try {
    let [worker] = context.serviceWorkers();
    worker ??= await context.waitForEvent("serviceworker");
    const page = context.pages()[0] ?? (await context.newPage());
    await page.goto(`chrome-extension://${new URL(worker.url()).host}/newtab.html`);
    await expect(page.locator(".app")).toBeVisible();
    await page.keyboard.press("Escape");
    await page.evaluate(async () => {
      const { state } = await chrome.runtime.sendMessage({ type: "GET_STATE" });
      await chrome.runtime.sendMessage({
        type: "SAVE_SETTINGS",
        settings: { ...state.settings, features: { ...state.settings.features, themeMode: "light" } }
      });
    });
    await expect(page.locator(".app.theme-light")).toBeVisible();
    await page.getByRole("button", { name: "Open settings" }).click();
    await page.getByRole("textbox", { name: "GitHub token" }).fill("firstlight-e2e-token");
    await page.getByRole("button", { name: "SAVE", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "Snapshot comparison" })).toBeVisible();
    await expect(page.getByRole("dialog", { name: "Snapshot comparison" }).getByRole("link", { name: "OPEN GIST" })).toHaveAttribute(
      "href",
      "https://gist.github.com/fixture-gist"
    );
    await expect(page.locator(".cm-mergeView")).toBeVisible();
    await expect(page.locator(".cm-editor").first()).toHaveCSS("background-color", "rgb(247, 248, 245)");
    await expect(page.locator(".diff-dialog")).toHaveCSS("background-color", "rgb(241, 242, 239)");
    await page.keyboard.press("Escape");
    await expect(page.locator(".sync-heading-status")).toHaveText("Sync paused. Open Diff to resume.");
    await page.getByRole("button", { name: "DIFF", exact: true }).click();
    await page.getByRole("button", { name: "Replace local with remote", exact: true }).click();
    await expect
      .poll(async () =>
        page.evaluate(async () => {
          const response = await chrome.runtime.sendMessage({ type: "GET_STATE" });
          return response.state.sync.message;
        })
      )
      .toBe("Restored remote snapshot");
    if (await page.getByRole("dialog", { name: "FIRSTLIGHT" }).count()) await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Open note panel" }).click();
    await expect(page.getByRole("textbox", { name: "Note content" })).toHaveValue("Alpha");
    await page.keyboard.press("Escape");
    const tokenStored = await page.evaluate(async () => {
      const local = await chrome.storage.local.get("firstlight");
      const session = await chrome.storage.session.get("firstlight.token");
      return { local: Boolean(local.firstlight.token), session: Boolean(session["firstlight.token"]) };
    });
    expect(tokenStored).toEqual({ local: false, session: true });
    await page.evaluate(async () => {
      const tree = await chrome.bookmarks.getTree();
      await chrome.bookmarks.create({ parentId: tree[0].children![0].id, title: "Local addition", url: "https://example.test/local" });
    });
    await expect(page.getByRole("button", { name: "Local addition", exact: false })).toBeVisible();
    await page.getByRole("button", { name: "Open settings" }).click();
    await expect(page.locator(".sync-heading-status")).toHaveText("Saved locally. Waiting to upload");
    await page.getByRole("button", { name: "DIFF", exact: true }).click();
    await expect(page.locator(".cm-mergeView")).toBeVisible();
    await expect(page.locator(".cm-editor").first()).toHaveCSS("background-color", "rgb(8, 13, 16)");
    await page.keyboard.press("Escape");
    await expect(page.locator(".sync-heading-status")).toHaveText("Saved locally. Waiting to upload");
    await page.getByRole("button", { name: "DIFF", exact: true }).click();
    await page.getByRole("button", { name: "Replace remote with local", exact: true }).click();
    await expect.poll(() => uploads).toBe(1);
    await expect
      .poll(async () =>
        page.evaluate(async () => {
          const response = await chrome.runtime.sendMessage({ type: "GET_STATE" });
          return response.state.sync.message;
        })
      )
      .toBe("Uploaded to remote");
    expect(snapshot.bookmarks.some((item) => item.title === "Local addition")).toBe(true);
    const field = page.getByRole("textbox", { name: "GitHub token" });
    const overwrite = page.getByRole("button", { name: "Overwrite remote" });
    const compare = page.getByRole("button", { name: "DIFF", exact: true });
    await field.fill("rejected-e2e-token");
    await expect(overwrite).toBeDisabled();
    await page.getByRole("button", { name: "SAVE", exact: true }).click();
    await expect(page.getByRole("alert")).toContainText("Bad credentials");
    await expect(overwrite).toBeDisabled();
    await expect(compare).toBeDisabled();
    await page.getByRole("button", { name: "Use saved token" }).click();
    await expect(field).toHaveValue("firstlight-e2e-token");
    await expect(overwrite).toBeEnabled();
    await expect(compare).toBeEnabled();
    expect(uploads).toBe(1);
  } finally {
    await context.close();
    await rm(userDataDir, { recursive: true, force: true });
  }
});

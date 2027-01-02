import { expect, test, type Page } from "@playwright/test";
import { launchExtensionContext } from "./browser";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { GIST_DESCRIPTION, DEFAULT_SETTINGS, snapshotFrom } from "../src/shared/model";
import { encodeGistSnapshot } from "../src/shared/notesEnvelope";
import type { ExtensionRequest } from "../src/shared/protocol";
import { mockGitHub, sampleSnapshot } from "./fixtures";

const fixtureToken = "firstlight-e2e-token";
async function connect(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Open settings" }).click();
  await page.getByRole("textbox", { name: "GitHub token" }).fill(fixtureToken);
  await page.getByRole("button", { name: "SAVE", exact: true }).click();
  await expect(page.locator(".sync-heading-status")).toHaveClass(/phase-synced/);
}

for (const [locale, expected] of [
  ["zh-TW", "zh-CN"],
  ["ja-JP", "en"],
  ["ko-KR", "en"]
]) {
  test.describe(locale, () => {
    test.use({ locale });
    test("System only resolves to Chinese or English", async ({ page }) => {
      await page.goto("/");
      await expect(page.locator("html")).toHaveAttribute("lang", expected);
      await expect(page.locator(".search-box input")).toHaveAttribute("placeholder", expected === "en" ? "SEARCH BOOKMARKS" : "搜索书签");
      await page.locator(".settings-trigger").click();
      await expect(page.getByRole("button", { name: expected === "en" ? "System" : "跟随系统", exact: true })).toHaveAttribute("aria-pressed", "true");
      await page.getByRole("button", { name: expected === "en" ? "中文" : "English", exact: true }).click();
      await expect(page.locator("html")).toHaveAttribute("lang", expected === "en" ? "zh-CN" : "en");
      await page.reload();
      await expect(page.locator(".search-box input")).toHaveAttribute("placeholder", expected === "en" ? "搜索书签" : "SEARCH BOOKMARKS");
    });
  });
}

test("Online switches language locally, keeps it on a cached reload and restores config.language on refresh", async ({ page }) => {
  const snapshot = sampleSnapshot();
  snapshot.config.language = "en";
  snapshot.config.background = { type: "dynamic", effect: "silk", from: "#fff755", to: "#ffffff", angle: 0, speed: 9 };
  await mockGitHub(page, snapshot);
  const requests: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.hostname === "api.github.com" || ["fetch", "xhr"].includes(request.resourceType())) requests.push(`${request.method()} ${url.pathname}`);
  });
  await connect(page);
  const reads = ["GET /gists", "GET /gists/fixture-gist"];
  expect(requests).toEqual(reads);
  requests.length = 0;
  await expect(page.getByRole("button", { name: "English", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("slider", { name: "Flow speed" })).toBeVisible();
  await page.getByRole("button", { name: "中文", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN");
  await expect(page.getByRole("slider", { name: "流动速度" })).toBeVisible();
  await expect(page.getByText("控制丝绸褶皱向前流动的快慢")).toBeVisible();
  await expect(page.locator(".settings-footer a")).toHaveAttribute("href", "./help.html?lang=zh");
  await expect(page.locator(".sync-heading-status")).toHaveClass(/phase-synced/);
  await expect(page.locator(".language-settings [role=status]")).toHaveCount(0);
  expect(requests).toEqual([]);
  await page.reload();
  await page.getByRole("button", { name: "打开笔记面板" }).click();
  await expect(page.getByRole("textbox", { name: "笔记内容" })).toHaveValue("Alpha");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "打开设置" }).click();
  await expect(page.getByRole("button", { name: "中文", exact: true })).toHaveAttribute("aria-pressed", "true");
  expect(requests).toEqual([]);
  await page.getByRole("button", { name: "立即刷新" }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.getByRole("button", { name: "English", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("slider", { name: "Flow speed" })).toBeVisible();
  expect(requests).toEqual(reads);
});

test("extension saves language with settings and Online receives each firstlight.json upload on refresh", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "Requires the extension worker");
  const path = resolve(import.meta.dirname, "../dist/extension");
  const profile = await mkdtemp(join(tmpdir(), "firstlight-language-"));
  const context = await launchExtensionContext(profile, path);
  try {
    let content = await encodeGistSnapshot(snapshotFrom([], DEFAULT_SETTINGS), fixtureToken);
    const uploads: string[] = [];
    for (const target of [context, page.context()])
      await target.route("https://api.github.com/**", async (route) => {
        const request = route.request();
        if (target === context && request.method() === "PATCH") {
          const files = request.postDataJSON().files;
          expect(Object.keys(files)).toEqual(["firstlight.json"]);
          content = files["firstlight.json"].content;
          uploads.push(JSON.parse(content).config.language);
        } else expect(request.method()).toBe("GET");
        const gist = {
          id: "test-sync",
          description: GIST_DESCRIPTION,
          public: false,
          html_url: "https://gist.github.com/test-sync",
          updated_at: `2026-11-01T12:00:0${uploads.length}Z`,
          files: { "firstlight.json": { content } }
        };
        await route.fulfill({ json: new URL(request.url()).pathname === "/gists" ? [gist] : gist });
      });
    await connect(page);
    const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
    const ext = context.pages()[0] ?? (await context.newPage());
    await ext.goto(`chrome-extension://${new URL(worker.url()).host}/newtab.html`);
    await expect(ext.locator(".app")).toBeVisible();
    const result = await ext.evaluate((token) => chrome.runtime.sendMessage({ type: "SAVE_TOKEN", token }), fixtureToken);
    expect(result.ok).toBe(true);
    expect(result.state.diff).toBeUndefined();
    if (!(await ext.locator(".settings-drawer").isVisible())) await ext.locator(".settings-trigger").click();
    await expect(ext.locator(".sync-heading-status")).toHaveClass(/phase-synced/);
    const messages = await worker.evaluateHandle(() => {
      const received: string[] = [];
      chrome.runtime.onMessage.addListener((request: ExtensionRequest) => {
        if (request.type === "SAVE_SETTINGS") received.push(`SAVE_SETTINGS:${request.settings.language}`);
        if (request.type === "UPLOAD_NOW") received.push(request.type);
      });
      return received;
    });
    const expectedUploads: string[] = [];
    for (const [language, label, locale] of [
      ["zh", "中文", "zh-CN"],
      ["en", "English", "en"],
      ["auto", "System", "en"]
    ]) {
      const choice = ext.getByRole("button", { name: label, exact: true });
      await choice.click();
      await expect(ext.locator("html")).toHaveAttribute("lang", locale);
      await expect(choice).toHaveAttribute("aria-pressed", "true");
      await ext.getByRole("button", { name: locale === "en" ? "UPLOAD" : "上传", exact: true }).click();
      expectedUploads.push(language);
      await expect.poll(() => uploads).toEqual(expectedUploads);
      await expect(ext.locator(".sync-heading-status")).toHaveClass(/phase-synced/);
      expect(await messages.jsonValue()).toEqual(expectedUploads.flatMap((value) => [`SAVE_SETTINGS:${value}`, "UPLOAD_NOW"]));
      await page.getByRole("button", { name: /^(REFRESH NOW|立即刷新)$/ }).click();
      await expect(page.locator("html")).toHaveAttribute("lang", locale);
      await expect(page.getByRole("button", { name: label, exact: true })).toHaveAttribute("aria-pressed", "true");
    }
  } finally {
    await context.close();
    await rm(profile, { recursive: true, force: true });
  }
});

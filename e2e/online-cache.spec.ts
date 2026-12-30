import { expect, test } from "@playwright/test";
import { mockGitHub, sampleSnapshot } from "./fixtures";

test("remembered Online serves reloads locally and coalesces concurrent stale tabs", async ({ page, context }) => {
  const requests: string[] = [];
  context.on("request", (request) => {
    const url = new URL(request.url());
    if (url.hostname === "api.github.com") requests.push(url.pathname);
  });
  await mockGitHub(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Open settings" }).click();
  await page.getByRole("textbox", { name: "GitHub token" }).fill("firstlight-e2e-token");
  await page.getByRole("checkbox", { name: "Remember token on this device" }).check();
  await page.getByRole("button", { name: "SAVE", exact: true }).click();
  await expect(page.getByText("Remote snapshot / read only", { exact: true })).toBeVisible();
  expect(requests).toEqual(["/gists", "/gists/fixture-gist"]);
  requests.length = 0;
  for (let i = 0; i < 5; i++) {
    await page.reload();
    await expect(page.locator(".bookmark-cell").first()).toContainText("Work");
  }
  await page.getByRole("button", { name: "Open note panel" }).click();
  await expect(page.getByRole("textbox", { name: "Note content" })).toHaveValue("Alpha");
  expect(requests).toEqual([]);

  const tabs = await Promise.all([context.newPage(), context.newPage()]);
  let release!: () => void;
  const blocked = new Promise<void>((resolve) => {
    release = resolve;
  });
  for (const tab of tabs) {
    await mockGitHub(tab);
    await tab.route("https://api.github.com/**", async (route) => {
      await blocked;
      await route.fallback();
    });
  }
  await page.evaluate(() => {
    const key = "firstlight.online.cache.v1";
    const cached = JSON.parse(localStorage.getItem(key)!);
    cached.fetchedAt = 0;
    localStorage.setItem(key, JSON.stringify(cached));
  });
  try {
    await Promise.all(tabs.map((tab) => tab.goto("/")));
    for (const tab of tabs) {
      await expect(tab.locator(".bookmark-cell").first()).toContainText("Work");
      await expect(tab.getByText("Connecting…")).toHaveCount(0);
    }
    await expect.poll(() => requests.length).toBe(1);
  } finally {
    release();
  }
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("firstlight.online.cache.v1")!).fetchedAt)).toBeGreaterThan(0);
  await page.evaluate(() => navigator.locks.request("firstlight.online.refresh", () => undefined));
  expect(requests).toEqual(["/gists"]);

  // A manual refresh bypasses even a fresh timestamp; other tabs adopt it locally.
  const updated = sampleSnapshot();
  updated.bookmarks[0].title = "Added in extension";
  await mockGitHub(tabs[0], updated);
  await tabs[0].getByRole("button", { name: "Open settings" }).click();
  await tabs[0].getByRole("button", { name: "REFRESH NOW" }).click();
  await expect(tabs[1].locator(".bookmark-cell").first()).toContainText("Added in extension");
  expect(requests).toEqual(["/gists", "/gists", "/gists/fixture-gist"]);
  await tabs[0].getByRole("textbox", { name: "GitHub token" }).fill("");
  await tabs[0].getByRole("button", { name: "CLEAR", exact: true }).click();
  await expect(tabs[1].locator(".bookmark-cell")).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "Note content" })).toHaveCount(0);
});

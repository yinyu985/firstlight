import { expect, test } from "@playwright/test";
import { connectOnline, sampleSnapshot } from "./fixtures";

function library() {
  const snapshot = sampleSnapshot();
  snapshot.bookmarks = [
    {
      title: "设计工具",
      children: [
        { title: "配色", children: [{ title: "Color Hunt", url: "https://example.test/palette" }] },
        { title: "Figma", url: "https://example.test/design" }
      ]
    },
    ...["GitHub", "开发文档", "日历", "Notion", "Dribbble", "Stack Overflow", "邮箱", "稍后读", "Unsplash", "CodePen", "旅行"].map((title, i) => ({
      title,
      url: `https://example.test/${i}`
    }))
  ];
  return snapshot;
}

test("refining a scrolled query reveals the bookmark Enter will open", async ({ page, context }) => {
  const sample = sampleSnapshot();
  sample.bookmarks = Array.from({ length: 100 }, (_, i) => ({ title: (i < 50 ? "topic " : "topicx ") + i, url: "https://example.test/" + i }));
  await context.route("https://example.test/**", (route) => route.fulfill({ body: "Bookmark" }));
  await connectOnline(page, sample);
  const field = page.getByLabel("Search bookmarks");
  await field.fill("topic");
  const first = page.locator(".search-row").first();
  await expect(first).toHaveText("topic 0");
  await page.locator(".search-results").evaluate((list) => {
    list.scrollTop = list.scrollHeight;
  });
  await expect(first).not.toBeInViewport();
  await field.press("x");
  await expect(first).toHaveText("topicx 50");
  await expect(first).toBeInViewport();
  const opened = context.waitForEvent("page");
  await field.press("Enter");
  await expect(await opened).toHaveURL("https://example.test/50");
});

test("search remains anchored across counts, keyboard selection and clearing", async ({ page }, info) => {
  const snapshot = library();
  snapshot.config.features.searchText = "right";
  await connectOnline(page, snapshot);
  const field = page.getByRole("textbox", { name: "Search bookmarks" });
  const box = page.locator(".search-box");
  const clock = page.locator(".topline time");
  const origin = await box.boundingBox();
  const clockOrigin = await clock.boundingBox();
  await page.keyboard.press("/");
  await expect(field).toBeFocused();
  for (const query of ["example", "Color", "unmatched"]) {
    await field.fill(query);
    const results = page.locator(".search-results");
    await expect(results).toHaveAttribute("aria-busy", "false");
    expect(await box.boundingBox()).toEqual(origin);
    expect(await clock.boundingBox()).toEqual(clockOrigin);
    expect(await results.boundingBox()).toMatchObject({ x: origin!.x, width: origin!.width, y: origin!.y + origin!.height });
    await expect(page.locator(".bookmark-table")).toBeHidden();
  }
  await field.fill("example");
  await expect(page.locator(".search-row")).toHaveCount(13);
  await field.press("ArrowDown");
  await expect(page.locator(".search-row").first()).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(page.locator(".search-row").nth(1)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(field).toBeFocused();
  await expect(field).toHaveValue("example");
  await expect(page.locator(".search-results")).toHaveCount(0);
  await page.getByRole("button", { name: "Clear search" }).click();
  expect(await box.boundingBox()).toEqual(origin);
  await expect(page.locator(".bookmark-table")).toBeVisible();
  await page.screenshot({ path: info.outputPath("home.png") });
});

for (const virtual of [false, true]) {
  test(`keyboard navigation in ${virtual ? "virtual" : "ordinary"} grid and nested folders`, async ({ page }, info) => {
    const snapshot = library();
    if (virtual) snapshot.bookmarks.push(...Array.from({ length: 600 }, (_, i) => ({ title: `Bookmark ${i}`, url: `https://example.test/more/${i}` })));
    await connectOnline(page, snapshot);
    const cells = page.locator(".bookmark-cell");
    const folder = cells.first();
    await folder.focus();
    await page.keyboard.press("ArrowRight");
    await expect(cells.nth(1)).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(cells.nth(5)).toBeFocused();
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("ArrowLeft");
    await expect(folder).toBeFocused();
    await page.keyboard.press("Enter");
    await page.keyboard.press("ArrowDown");
    const nested = page.locator(".folder-row").first();
    await expect(nested).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowDown");
    await expect(page.getByRole("button", { name: "Color Hunt" })).toBeFocused();
    await page.screenshot({ path: info.outputPath("folder.png") });
    await page.keyboard.press("Escape");
    await expect(nested).toBeFocused();
    await expect(nested).toHaveAttribute("aria-expanded", "false");
    await page.keyboard.press("Escape");
    await expect(folder).toBeFocused();
    await expect(folder).toHaveAttribute("aria-expanded", "false");
  });
}

test("a single folder and the complete search prompt stay centered on a wide screen", async ({ page }) => {
  await connectOnline(page);
  const cell = (await page.locator(".bookmark-cell").boundingBox())!;
  expect(cell.x + cell.width / 2).toBeCloseTo(page.viewportSize()!.width / 2, 0);
  expect((await page.locator(".search-box").boundingBox())!.width).toBeGreaterThanOrEqual(268);
  await expect(page.locator(".cell-name")).toHaveCSS("font-size", "14px");
  await page.locator(".bookmark-cell").click();
  await expect(page.locator(".row-title")).toHaveCSS("font-size", "13px");
});

test.describe("touch", () => {
  test.use({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, contextOptions: { reducedMotion: "reduce" } });
  test("touch targets, adaptive columns and phone Notes navigation", async ({ page }, info) => {
    await connectOnline(page, library());
    for (const selector of [".settings-trigger", ".note-trigger", ".bookmark-cell"]) {
      const control = page.locator(selector).first();
      await expect(control).toHaveCSS("opacity", "1");
      const rect = (await control.boundingBox())!;
      expect(Math.min(rect.width, rect.height)).toBeGreaterThanOrEqual(44);
    }
    const cells = page.locator(".bookmark-cell");
    expect((await cells.first().boundingBox())!.y).toBe((await cells.nth(1).boundingBox())!.y);
    await page.screenshot({ path: info.outputPath("phone-home.png") });
    await cells.first().tap();
    await expect(page.locator(".folder-row").first()).toHaveCSS("height", "44px");
    await page.locator(".note-trigger").tap();
    await expect(page.locator(".notes-sidebar")).toBeVisible();
    await expect(page.locator(".notes-editor")).toHaveCount(0);
    await page.screenshot({ path: info.outputPath("phone-list.png") });
    await page.locator(".notes-item").first().tap();
    await expect(page.locator(".notes-content")).toHaveValue("Alpha");
    await expect(page.locator(".notes-sidebar")).toHaveCount(0);
    await page.screenshot({ path: info.outputPath("phone-reading.png") });
    await page.getByRole("button", { name: "Back to notes list" }).tap();
    await page.getByRole("button", { name: "Close notes" }).tap();
    await page.locator(".settings-trigger").tap();
    await page.getByLabel("Text size", { exact: true }).fill("24");
    await page.getByRole("button", { name: "Close settings" }).tap();
    expect((await cells.first().boundingBox())!.y).toBeLessThan((await cells.nth(1).boundingBox())!.y);
    for (const [width, height] of [
      [320, 568],
      [390, 844],
      [812, 375]
    ]) {
      await page.setViewportSize({ width, height });
      await expect.poll(() => page.locator(".app").evaluate((node) => node.scrollWidth - node.clientWidth)).toBe(0);
    }
  });
});

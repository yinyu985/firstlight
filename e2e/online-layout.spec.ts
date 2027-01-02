import { expect, test } from "@playwright/test";
import { connectOnline, sampleSnapshot } from "./fixtures";

test("fresh Online centers the clock above the connection action over a live, adjustable Aura", async ({ page }, testInfo) => {
  await page.goto("/");
  const canvas = page.locator(".aura canvas[width]");
  await expect(canvas).toBeVisible();
  const frame = () => canvas.evaluate((node: HTMLCanvasElement) => node.toDataURL());
  const still = await frame();
  await expect.poll(async () => (await frame()) !== still).toBe(true);
  for (const [width, height] of [
    [1280, 800],
    [390, 844]
  ]) {
    await page.setViewportSize({ width, height });
    await expect(page.locator(".search-shell, .bookmark-table")).toHaveCount(0);
    await expect(async () => {
      const clock = (await page.locator(".clock-center time").boundingBox())!;
      const connect = (await page.getByRole("button", { name: "Connect bookmarks" }).boundingBox())!;
      expect(Math.abs(clock.x + clock.width / 2 - width / 2)).toBeLessThan(1);
      expect(Math.abs(clock.y + clock.height / 2 - height / 2)).toBeLessThan(1);
      expect(Math.abs(connect.x + connect.width / 2 - width / 2)).toBeLessThan(1);
      expect(connect.y - clock.y - clock.height).toBeGreaterThan(90);
      expect(connect.y + connect.height).toBeLessThan(height);
    }).toPass({ timeout: 3000 });
    await page.screenshot({ path: testInfo.outputPath(`aura-${width}.png`) });
  }
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  const paused = await frame();
  await page.waitForTimeout(120);
  expect((await frame()) === paused).toBe(true);
  await page.getByRole("button", { name: "Open settings" }).click();
  await expect(page.getByRole("button", { name: "Dynamic background effect" })).toHaveText("AURA");
  await page.getByLabel("Third glow color").fill("#00ff00");
  expect((await frame()) === paused).toBe(false);
  await page.getByRole("slider", { name: "Flow speed" }).fill("0.5");
  await page.reload();
  await page.getByRole("button", { name: "Open settings" }).click();
  await expect(page.getByRole("slider", { name: "Flow speed" })).toHaveValue("0.5");
  await expect(page.getByLabel("Third glow color")).toHaveValue("#00ff00");
});

test("Online retains the four-color fallback if Aura fails to load", async ({ page }) => {
  await page.route("**/Aura-*.js", (route) => route.abort());
  await page.goto("/");
  const app = page.locator(".app");
  await expect(app).toHaveCSS("background-image", /radial-gradient/);
  await expect(page.locator(".aura canvas")).toHaveCount(0);
  await page.getByRole("button", { name: "Connect bookmarks" }).click();
  await expect(page.getByRole("textbox", { name: "GitHub token" })).toBeFocused();
});

for (const cold of [false, true]) {
  test(`Online never mounts the default clock or search before ${cold ? "a cold read" : "cached bookmarks"}`, async ({ page }) => {
    const snapshot = sampleSnapshot();
    snapshot.config.clockPosition = "center";
    snapshot.config.features.searchPosition = "hidden";
    snapshot.config.foreground.fontSize = 18;
    snapshot.bookmarks = Array.from({ length: 24 }, (_, i) => ({ title: `Saved ${i}`, url: `https://example.test/${i}` }));
    await connectOnline(page, snapshot);
    if (cold) await page.evaluate(() => sessionStorage.removeItem("firstlight.online.cache.v1"));

    // Inspect every commit, including ones too short to catch in a final screenshot.
    await page.addInitScript(() => {
      const violations = new Set<string>();
      const positions = new Set<string>();
      Object.assign(window, { layoutReport: () => ({ violations: [...violations], positions: [...positions] }) });
      const observe = () => {
        if (document.querySelector(".search-shell")) violations.add("search");
        const clock = document.querySelector(".topline");
        if (!clock) return;
        if (!clock.classList.contains("clock-center")) violations.add("wrong alignment");
        if (!document.querySelector(".bookmark-cell")) violations.add("empty grid");
      };
      new MutationObserver(observe).observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });
      const frame = () => {
        const time = document.querySelector(".topline time");
        if (time) {
          const rect = time.getBoundingClientRect();
          positions.add(`${Math.round(rect.x + rect.width / 2)},${Math.round(rect.y)}`);
        }
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    });
    let requests = 0;
    await page.route("https://api.github.com/**", async (route) => {
      requests++;
      await route.fallback();
    });
    await page.reload();
    await expect(page.locator(".bookmark-cell")).toHaveCount(24);
    await expect(page.locator(".clock-center time")).toBeVisible();
    const report = await page.evaluate(async () => {
      await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      return (window as typeof window & { layoutReport(): { violations: string[]; positions: string[] } }).layoutReport();
    });
    expect(requests).toBe(cold ? 2 : 0);
    expect(report.violations).toEqual([]);
    expect(report.positions).toHaveLength(1);
  });
}

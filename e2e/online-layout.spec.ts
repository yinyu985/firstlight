import { expect, test } from "@playwright/test";
import { connectOnline, sampleSnapshot } from "./fixtures";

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

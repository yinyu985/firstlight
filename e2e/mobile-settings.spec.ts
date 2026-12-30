import { expect, test } from "@playwright/test";
import { DEFAULT_SETTINGS } from "../src/shared/model";

test.use({ isMobile: true, hasTouch: true, viewport: { width: 393, height: 852 }, deviceScaleFactor: 3 });

for (const theme of ["dark", "light"] as const) {
  test(`mobile settings: transparent close and reachable Save in ${theme} mode`, async ({ page }) => {
    await page.addInitScript((settings) => localStorage.setItem("firstlight.online.settings", JSON.stringify(settings)), {
      ...DEFAULT_SETTINGS,
      features: { ...DEFAULT_SETTINGS.features, themeMode: theme }
    });
    await page.route("https://api.github.com/**", (route) => route.fulfill({ json: [] }));
    await page.goto("/");
    await page.getByRole("button", { name: "Open settings" }).tap();
    const close = page.getByRole("button", { name: "Close settings" });
    await expect(close).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await expect(close).toHaveCSS("appearance", "none");
    await expect(close).toHaveCSS("width", "44px");
    await expect(close).toHaveCSS("height", "44px");
    await expect(close.locator("svg")).toBeVisible();
    expect(
      await close.evaluate((button) => {
        const bounds = button.getBoundingClientRect();
        const header = button.closest("header")!;
        return bounds.left > header.querySelector(".brand-lockup")!.getBoundingClientRect().right && header.getBoundingClientRect().right - bounds.right < 24;
      })
    ).toBe(true);
    const token = page.getByRole("textbox", { name: "GitHub token" });
    const save = page.getByRole("button", { name: "SAVE", exact: true });
    await expect(token).toHaveCSS("font-size", "16px");
    await expect(save).toHaveCSS("height", "44px");
    await token.tap();
    // A desktop runner has no iOS keyboard. Simulate Safari's reduced visible
    // height and viewport pan without resizing the 393 × 852 layout viewport.
    await page.evaluate(() => {
      const viewport = window.visualViewport!;
      Object.defineProperties(viewport, { height: { value: 360, configurable: true }, offsetTop: { value: 72, configurable: true } });
      viewport.dispatchEvent(new Event("resize"));
      viewport.dispatchEvent(new Event("scroll"));
    });
    const text = "fixture-" + "x".repeat(200);
    await page.keyboard.insertText(text);
    await expect(token).toHaveValue(text);
    await expect(page.locator(".settings-drawer")).toHaveCSS("height", "360px");
    await expect
      .poll(() =>
        page.locator(".token-row").evaluate((row) => {
          const viewport = window.visualViewport!;
          const scroller = row.closest(".drawer-content")!;
          const input = row.querySelector("input")!.getBoundingClientRect();
          const button = row.querySelector("button")!.getBoundingClientRect();
          return (
            input.left >= 0 &&
            input.right <= button.left &&
            button.right <= viewport.width &&
            button.top >= scroller.getBoundingClientRect().top &&
            button.bottom <= viewport.offsetTop + viewport.height &&
            scroller.scrollWidth <= scroller.clientWidth
          );
        })
      )
      .toBe(true);
    await save.tap();
    await expect(page.locator(".sync-heading-status")).toHaveText("No Firstlight Gist found");
    await page.evaluate(() => {
      const viewport = window.visualViewport!;
      Object.defineProperties(viewport, { height: { value: 852 }, offsetTop: { value: 0 } });
      viewport.dispatchEvent(new Event("resize"));
    });
    await expect(page.locator(".settings-drawer")).toHaveCSS("height", "852px");
    await close.tap();
    await expect(page.locator(".settings-drawer")).toHaveCount(0);
  });
}

import { expect, test } from "@playwright/test";
import { DEFAULT_SETTINGS } from "../src/shared/model";
import { connectOnline, mockGitHub, sampleSnapshot } from "./fixtures";

test.use({ isMobile: true, hasTouch: true, viewport: { width: 393, height: 852 }, deviceScaleFactor: 3 });

test("mobile: rectangular color wells and an edge-to-edge background independent of the accent", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator('meta[name="viewport"]')).toHaveAttribute("content", /viewport-fit=cover/);
  await page.getByRole("button", { name: "Open settings" }).tap();
  const controls = page.locator('.settings-drawer input[type="color"]');
  const checkSwatches = async (count: number) => {
    await expect(controls).toHaveCount(count);
    for (const input of await controls.all()) {
      await input.scrollIntoViewIfNeeded();
      expect(
        await input.evaluate((node: HTMLInputElement) => {
          const chip = node.previousElementSibling!;
          const style = getComputedStyle(chip);
          const box = node.getBoundingClientRect();
          const visible = chip.getBoundingClientRect();
          const center = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
          return (
            center === node &&
            box.width >= 44 &&
            box.height >= 44 &&
            getComputedStyle(node).opacity === "0" &&
            visible.width > visible.height &&
            visible.height > 0 &&
            style.borderRadius === "0px" &&
            style.backgroundColor !== "rgba(0, 0, 0, 0)"
          );
        })
      ).toBe(true);
    }
  };
  await checkSwatches(6);
  await page.getByRole("button", { name: "GRADIENT", exact: true }).tap();
  await checkSwatches(4);
  await page.getByLabel("Gradient start color").fill("#55aa77");
  await expect(page.locator("html")).toHaveCSS("background-image", /linear-gradient/);
  await page.getByRole("button", { name: "SOLID", exact: true }).tap();
  await checkSwatches(3);
  await page.getByLabel("Background color").fill("#4488cc");
  await page.getByLabel("Theme color").fill("#ff3322");
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", "#4488cc");
  for (const selector of ["html", "body", ".app"]) await expect(page.locator(selector)).toHaveCSS("background-color", "rgb(68, 136, 204)");
  await expect(page.locator(".color-swatch > span").first()).toHaveCSS("background-color", "rgb(68, 136, 204)");
  await page.getByRole("button", { name: "DYNAMIC", exact: true }).tap();
  await checkSwatches(4);
  await page.getByRole("button", { name: "Close settings" }).tap();
  for (const height of [700, 852]) {
    await page.setViewportSize({ width: 393, height });
    await expect
      .poll(() =>
        page.locator(".dynamic-background").evaluate((canvas) => {
          const rect = canvas.getBoundingClientRect();
          return rect.top <= 0 && rect.bottom >= window.innerHeight && rect.left <= 0 && rect.right >= window.innerWidth;
        })
      )
      .toBe(true);
  }
});

test("Refresh Now replaces phone overrides with the latest PC layout, including after reload", async ({ page }) => {
  await connectOnline(page);
  await page.getByRole("button", { name: "Open settings" }).tap();
  await page.getByLabel("Text size", { exact: true }).fill("19");
  await expect.poll(() => page.evaluate(() => localStorage.getItem("firstlight.online.settings"))).toContain('"fontSize":19');
  const pc = sampleSnapshot();
  pc.config.clockPosition = "center";
  pc.config.features.searchPosition = "hidden";
  pc.config.foreground.fontSize = 16;
  pc.config.background = { type: "solid", color: "#25735f" };
  pc.config.layout.columns = 3;
  await mockGitHub(page, pc);
  await page.getByRole("button", { name: "REFRESH NOW" }).tap();
  await expect(page.getByLabel("Text size", { exact: true })).toHaveValue("16");
  await expect(page.getByLabel("Background color")).toHaveValue("#25735f");
  await expect(page.getByRole("button", { name: "Home grid columns" })).toHaveText(/3 COLS/);
  await page.getByRole("button", { name: "Close settings" }).tap();
  await expect(page.locator(".clock-center")).toBeVisible();
  await expect(page.locator(".search-shell")).toHaveCount(0);
  await page.reload();
  await expect(page.locator(".clock-center")).toBeVisible();
  await expect(page.locator(".search-shell")).toHaveCount(0);
  await expect(page.locator(".app")).toHaveCSS("background-color", "rgb(37, 115, 95)");
});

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

import { expect, test } from "@playwright/test";
import { connectOnline, sampleSnapshot } from "./fixtures";

for (const effect of ["galaxy", "silk", "flash"] as const) {
  test(`${effect} stops drawing at rest and resumes on interaction or settings changes`, async ({ page }) => {
    if (effect === "flash") await page.clock.install();
    await page.addInitScript(() => {
      const counters = { draws: 0 };
      Object.assign(window, { firstlightRenderCounters: counters });
      for (const prototype of [WebGLRenderingContext.prototype, WebGL2RenderingContext.prototype]) {
        const original = prototype.drawArrays;
        prototype.drawArrays = function (...args) {
          counters.draws++;
          return original.apply(this, args);
        };
        const originalElements = prototype.drawElements;
        prototype.drawElements = function (...args) {
          counters.draws++;
          return originalElements.apply(this, args);
        };
      }
    });
    const snapshot = sampleSnapshot();
    snapshot.config.background = {
      type: "dynamic",
      effect,
      from: "#123456",
      to: "#abcdef",
      angle: 0,
      speed: effect === "silk" ? 0 : effect === "flash" ? 25 : 1,
      parameters:
        effect === "galaxy"
          ? { disableAnimation: true }
          : effect === "flash"
            ? { simResolution: 32, dyeResolution: 512, densityDissipation: 10, velocityDissipation: 5 }
            : {}
    };
    await connectOnline(page, snapshot);
    await expect(page.locator("canvas.dynamic-background")).toBeVisible();
    const draws = () => page.evaluate(() => (window as typeof window & { firstlightRenderCounters: { draws: number } }).firstlightRenderCounters.draws);
    if (effect === "flash") {
      await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
      await page.mouse.move(100, 180);
      await page.mouse.move(500, 190, { steps: 3 });
      await page.clock.runFor(100);
    }
    await expect.poll(draws).toBeGreaterThan(0);
    if (effect === "flash") {
      // Flash settles in simulated time, with each step capped at 1/60 second.
      // Run every animation callback so slow CI GPUs cannot stretch that horizon
      // beyond a wall-clock poll timeout. fastForward would skip those callbacks.
      await page.clock.runFor(5000);
      const settled = await draws();
      await page.clock.runFor(1000);
      expect(await draws()).toBe(settled);
    } else {
      await expect
        .poll(
          async () => {
            const previous = await draws();
            await page.waitForTimeout(200);
            return (await draws()) - previous;
          },
          { timeout: 15_000 }
        )
        .toBe(0);
    }
    const before = await draws();
    if (effect === "silk") {
      await page.getByRole("button", { name: "Open settings" }).click();
      await page.getByRole("slider", { name: "Flow speed", exact: true }).fill("1");
    } else {
      await page.mouse.move(100, 200);
      await page.mouse.move(600, 240, { steps: 3 });
      if (effect === "flash") await page.clock.runFor(100);
    }
    await expect.poll(draws).toBeGreaterThan(before);
  });
}

test("DotGrid stops drawing after motion settles and restarts on pointer input", async ({ page }) => {
  await page.addInitScript(() => {
    const counters = { draws: 0 };
    Object.assign(window, { firstlightRenderCounters: counters });
    const original = CanvasRenderingContext2D.prototype.clearRect;
    CanvasRenderingContext2D.prototype.clearRect = function (...args) {
      counters.draws += 1;
      return original.apply(this, args);
    };
  });
  const snapshot = sampleSnapshot();
  snapshot.config.background = { type: "dynamic", effect: "dotGrid", from: "#102030", to: "#abcdef", angle: 0, speed: 10 };
  await connectOnline(page, snapshot);
  await expect(page.locator(".dynamic-background canvas")).toBeVisible();
  const draws = () => page.evaluate(() => (window as typeof window & { firstlightRenderCounters: { draws: number } }).firstlightRenderCounters.draws);
  await expect.poll(draws).toBeGreaterThan(0);
  await expect
    .poll(
      async () => {
        const before = await draws();
        await page.waitForTimeout(100);
        return (await draws()) - before;
      },
      { timeout: 10_000 }
    )
    .toBe(0);
  const settled = await draws();
  await page.mouse.move(200, 200);
  await page.mouse.move(500, 300, { steps: 5 });
  await expect.poll(draws).toBeGreaterThan(settled);
});

test("Flash applies live parameters without recreating WebGL programs", async ({ page }) => {
  await page.addInitScript(() => {
    const counters = { programs: 0 };
    Object.assign(window, { firstlightRenderCounters: counters });
    for (const prototype of [WebGLRenderingContext.prototype, WebGL2RenderingContext.prototype]) {
      const original = prototype.createProgram;
      prototype.createProgram = function () {
        counters.programs += 1;
        return original.call(this);
      };
    }
  });
  const snapshot = sampleSnapshot();
  snapshot.config.background = { type: "dynamic", effect: "flash", from: "#000000", to: "#000000", angle: 0, speed: 25, parameters: { autoMotion: true } };
  await connectOnline(page, snapshot);
  await expect(page.locator("canvas.dynamic-background")).toBeVisible();
  const programs = () => page.evaluate(() => (window as typeof window & { firstlightRenderCounters: { programs: number } }).firstlightRenderCounters.programs);
  await expect.poll(programs).toBeGreaterThan(0);
  const before = await programs();
  await page.getByRole("button", { name: "Open settings" }).click();
  await expect(page.getByRole("slider", { name: "Color resolution" })).not.toBeVisible();
  await page.getByText("More effect settings").click();
  await expect(page.getByRole("slider", { name: "Color resolution" })).toHaveValue("1440");
  const slider = page.getByRole("slider", { name: "Swirl strength" });
  await expect(slider).toHaveCount(1);
  await slider.fill("24");
  await expect(slider).toHaveValue("24");
  expect(await programs()).toBe(before);
});

test("texture overlay renders a saved texture and can be changed from settings", async ({ page }, testInfo) => {
  const snapshot = sampleSnapshot();
  snapshot.config.texture = { type: "topographic", color: "#ffdd66", size: 500, opacity: 0.4 };
  await connectOnline(page, snapshot);
  const overlay = page.locator(".texture-overlay");
  await expect(overlay).toHaveAttribute("data-texture", "topographic");
  await expect(overlay).toHaveCSS("background-color", "rgb(255, 221, 102)");
  await expect(overlay).toHaveCSS("opacity", "0.4");
  await expect(overlay).toHaveCSS("mask-size", /^500px(?: auto)?$/);
  await page.screenshot({ path: testInfo.outputPath("texture-topographic.png") });

  await page.getByRole("button", { name: "Open settings" }).click();
  const trigger = page.getByRole("button", { name: "Texture overlay" });
  await trigger.click();
  const menu = page.getByRole("listbox", { name: "Texture overlay" });
  await expect(trigger).toHaveCSS("width", "132px");
  await expect(menu).toHaveCSS("width", "132px");
  await expect(menu).toHaveCSS("scrollbar-width", "none");
  await expect(menu.getByRole("option")).toHaveCount(16);
  expect(await menu.evaluate((node) => node.scrollWidth === node.clientWidth && node.scrollHeight > node.clientHeight)).toBe(true);
  await page.keyboard.press("End");
  await expect(menu.getByRole("option", { name: "Honeycomb" })).toBeInViewport();
  await page.getByRole("option", { name: "Grid", exact: true }).click();
  await expect(overlay).toHaveAttribute("data-texture", "grid");
  await expect(overlay).toHaveCSS("--texture-size", "30px");
  await expect(overlay).toHaveCSS("--texture-opacity", "0.4");
  await page.getByRole("slider", { name: "Texture opacity" }).fill("0.8");
  await page.getByRole("slider", { name: "Texture density" }).fill("55");
  await page.getByLabel("Texture color").fill("#123456");
  await trigger.click();
  await menu.getByRole("option", { name: "Grid", exact: true }).click();
  await expect(overlay).toHaveCSS("opacity", "0.8");
  await expect(overlay).toHaveCSS("--texture-size", "55px");
  await expect(overlay).toHaveCSS("--texture-color", "#123456");
});

test("Chinese texture menu fits two columns and density changes the isometric tile", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 420 });
  await page.goto("/");
  await page.getByRole("button", { name: "Open settings" }).click();
  await page.getByRole("button", { name: "中文", exact: true }).click();
  const trigger = page.getByRole("button", { name: "纹理叠加" });
  await trigger.click();
  const menu = page.getByRole("listbox", { name: "纹理叠加" });
  await expect(menu).toHaveCSS("width", "132px");
  await expect(menu).toHaveCSS("scrollbar-width", "none");
  await expect(menu.getByRole("option")).toHaveCount(16);
  expect(await menu.evaluate((node) => node.scrollWidth === node.clientWidth && node.scrollHeight === node.clientHeight)).toBe(true);
  await expect(menu.getByRole("option", { name: "蜂巢" })).toBeInViewport({ ratio: 1 });
  await menu.getByRole("option", { name: "等轴测" }).click();
  const overlay = page.locator(".texture-overlay");
  await expect(overlay).toHaveCSS("background-size", /^44px 77px/);
  await page.getByRole("slider", { name: "纹理密度" }).fill("60");
  await expect(overlay).toHaveCSS("background-size", /^88px 154px/);
  await trigger.click();
  await menu.getByRole("option", { name: "颗粒", exact: true }).click();
  await expect(page.getByLabel("纹理颜色")).toHaveCount(0);
  await expect(page.getByRole("slider", { name: "纹理密度" })).toHaveValue("220");
});

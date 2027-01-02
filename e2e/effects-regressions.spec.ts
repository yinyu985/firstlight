import { expect, test, type Page } from "@playwright/test";
import { EFFECT_COLORS } from "../src/shared/dynamicEffects";
import { connectOnline, sampleSnapshot } from "./fixtures";

async function selectEffect(page: Page, name: string) {
  await page.getByRole("button", { name: "Dynamic background effect" }).click();
  await page.getByRole("option", { name, exact: true }).click();
}

// Read the live program rather than a screenshot after WebGL discards the frame.
async function uniform(page: Page, name: string) {
  return page.locator("canvas.dynamic-background").evaluate((canvas: HTMLCanvasElement, name) => {
    const gl = canvas.getContext("webgl2") ?? canvas.getContext("webgl");
    const program = gl?.getParameter(gl.CURRENT_PROGRAM);
    if (!gl || !program) return [];
    const location = gl.getUniformLocation(program, name);
    if (!location) return [];
    const value = gl.getUniform(program, location);
    return typeof value === "number" ? [value] : Array.from(value as Float32Array);
  }, name);
}

for (const ratio of [1, 2]) {
  test.describe(`NEURO at DPR ${ratio}`, () => {
    test.use({ deviceScaleFactor: ratio, viewport: { width: 1280, height: 800 } });
    test("fills the initial drawing buffer without waiting for a resize", async ({ page }) => {
      const snapshot = sampleSnapshot();
      snapshot.config.background = { type: "dynamic", effect: "neuroNoise", speed: 0 };
      await connectOnline(page, snapshot);
      const sizes = () =>
        page.locator(".dynamic-background canvas").evaluate((node: HTMLCanvasElement) => {
          const gl = node.getContext("webgl2")!;
          const viewport = Array.from(gl.getParameter(gl.VIEWPORT) as Int32Array);
          return viewport[2] === gl.drawingBufferWidth && viewport[3] === gl.drawingBufferHeight && viewport[0] === 0 && viewport[1] === 0 && viewport[2] > 300;
        });
      await expect.poll(sizes).toBe(true);
      await page.setViewportSize({ width: 800, height: 900 });
      await expect(page.locator(".dynamic-background canvas")).toHaveCSS("width", "800px");
      await expect.poll(sizes).toBe(true);
    });
  });
}

test("first-use palettes do not leak across effects and saved colors win", async ({ page }) => {
  const snapshot = sampleSnapshot();
  snapshot.config.background = { type: "dynamic", effect: "flash", angle: 0, from: "#000000", to: "#000000", speed: 25 };
  await connectOnline(page, snapshot);
  await page.getByRole("button", { name: "Open settings" }).click();
  const first = page.getByLabel("First effect color");
  const second = page.getByLabel("Second effect color");
  for (const [name, key] of [
    ["DOT", "dotGrid"],
    ["FLOW I", "flow"],
    ["CELLS", "cells"]
  ] as const) {
    await selectEffect(page, name);
    await expect(first).toHaveValue(EFFECT_COLORS[key].from);
    await expect(second).toHaveValue(EFFECT_COLORS[key].to);
    expect(await first.inputValue()).not.toBe(await second.inputValue());
    await first.fill("#824ac7");
    await second.fill("#f1bad1");
    await selectEffect(page, "FLOW II");
  }
  for (const name of ["DOT", "FLOW I", "CELLS"]) {
    await selectEffect(page, name);
    await expect(first).toHaveValue("#824ac7");
    await expect(second).toHaveValue("#f1bad1");
  }
});

test("FLOW II edits both dyes independently, including paused frames and the cached preview", async ({ page }) => {
  const snapshot = sampleSnapshot();
  snapshot.config.background = { type: "dynamic", effect: "silk", angle: 0, from: "#48b676", to: "#48b676", speed: 0 };
  await connectOnline(page, snapshot);
  await page.getByRole("button", { name: "Open settings" }).click();
  const first = page.getByLabel("First effect color");
  const second = page.getByLabel("Second effect color");
  await expect(first).toHaveValue("#48b676");
  await expect(second).toHaveValue("#48b676");
  await second.fill("#0000ff");
  await expect(first).toHaveValue("#48b676");
  await first.fill("#ff0000");
  await expect(second).toHaveValue("#0000ff");
  await expect.poll(() => uniform(page, "uFrom")).toEqual([1, 0, 0]);
  await expect.poll(() => uniform(page, "uTo")).toEqual([0, 0, 1]);
  const poster = () => page.evaluate(() => JSON.parse(sessionStorage.getItem("firstlight.online.silk-poster.v1") ?? "{}").signature as string | undefined);
  await expect.poll(poster).toContain("#0000ff");
  await second.fill("#00ff00");
  await expect.poll(poster).toContain("#00ff00");
  await selectEffect(page, "FLOW I");
  await selectEffect(page, "FLOW II");
  await expect(first).toHaveValue("#ff0000");
  await expect(second).toHaveValue("#00ff00");
  await page.getByRole("button", { name: "Dynamic background effect" }).click();
  await expect(page.getByRole("option")).toHaveText(["FLOW I", "FLOW II", "AURA", "CELLS", "FLASH", "DOT", "PILLAR", "GALAXY", "SNOW", "NEURO"]);
});

test("GALAXY always renders a unit direction, including a saved zero vector", async ({ page }) => {
  const snapshot = sampleSnapshot();
  snapshot.config.background = {
    type: "dynamic",
    effect: "galaxy",
    angle: 145,
    ...EFFECT_COLORS.galaxy,
    speed: 1,
    parameters: { rotationX: 0, rotationY: 0, disableAnimation: true }
  };
  await connectOnline(page, snapshot);
  await expect.poll(() => uniform(page, "uRotation")).toEqual([1, 0]);
  await page.getByRole("button", { name: "Open settings" }).click();
  const slider = page.getByRole("slider", { name: "Galaxy angle" });
  await expect(slider).toHaveValue("0");
  for (const angle of [90, 180, 270, 360, 0]) {
    await slider.fill(String(angle));
    await expect(slider).toHaveValue(String(angle));
    const radians = (angle * Math.PI) / 180;
    await expect.poll(() => uniform(page, "uRotation")).toEqual([expect.closeTo(Math.cos(radians), 5), expect.closeTo(Math.sin(radians), 5)]);
  }
});

test("PILLAR renders the first color above the second with dark margins", async ({ page }) => {
  const snapshot = sampleSnapshot();
  snapshot.config.background = { type: "dynamic", effect: "lightPillar", from: "#ff0000", to: "#0000ff", angle: 0, speed: 0.3 };
  await connectOnline(page, snapshot);
  const channels = await page.locator("canvas.dynamic-background").evaluate((canvas: HTMLCanvasElement) => {
    const gl = canvas.getContext("webgl")!;
    return new Promise<number[][]>((resolve) => {
      const draw = gl.drawArrays;
      gl.drawArrays = function (...args) {
        draw.apply(this, args);
        gl.drawArrays = draw;
        const sample = (x: number, y: number) => {
          const pixels = new Uint8Array(32 * 4);
          gl.readPixels(Math.floor(canvas.width * x) - 16, Math.floor(canvas.height * y), 32, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
          return [0, 2].map((channel) => pixels.filter((_, i) => i % 4 === channel).reduce((a, b) => a + b, 0) / 32);
        };
        resolve([sample(0.5, 0.85), sample(0.5, 0.15), sample(0.07, 0.5)]);
      };
    });
  });
  const [top, bottom, side] = channels;
  expect(top[0]).toBeGreaterThan(top[1]);
  expect(bottom[1]).toBeGreaterThan(bottom[0]);
  expect(Math.max(...side)).toBeLessThan(Math.min(top[0], bottom[1]) * 0.25);
});

test("SNOW keeps the selected tint on bright and dim flakes of every shape", async ({ page }) => {
  const snapshot = sampleSnapshot();
  snapshot.config.background = { type: "dynamic", effect: "snow", angle: 0, ...EFFECT_COLORS.snow, speed: 1.35 };
  await connectOnline(page, snapshot);
  await page.getByRole("button", { name: "Open settings" }).click();
  const color = page.getByLabel("Snowflake color", { exact: true });
  for (const [shape, hex] of [
    ["Snowflake", "#ff99cc"],
    ["Dot", "#80c0ff"],
    ["Square", "#80ffb0"]
  ] as const) {
    await page.getByRole("group", { name: "Flake shape" }).getByRole("button", { name: shape, exact: true }).click();
    await color.fill(hex);
    const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    await expect.poll(() => uniform(page, "uColor")).toEqual(rgb.map((v) => expect.closeTo(v / 255, 5)));
    // Read only snow fragments before WebGL discards the drawing buffer. Depth
    // changes the brightness, but must preserve the ratios between channels.
    const result = await page.locator("canvas.dynamic-background").evaluate((canvas: HTMLCanvasElement, tint) => {
      const gl = canvas.getContext("webgl2")!;
      return new Promise<{ bright: number; dim: number; wrongTint: number }>((resolve) => {
        const draw = gl.drawArrays;
        gl.drawArrays = function (...args) {
          draw.apply(this, args);
          gl.drawArrays = draw;
          const pixels = new Uint8Array(canvas.width * canvas.height * 4);
          gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
          let bright = 0,
            dim = 0,
            wrongTint = 0;
          const peak = tint.indexOf(255);
          for (let i = 0; i < pixels.length; i += 4) {
            if (!pixels[i + 3]) continue;
            const factor = pixels[i + peak] / 255;
            if (factor === 1) bright++;
            else if (factor > 0) dim++;
            if (tint.some((v, c) => Math.abs(pixels[i + c] - v * factor) > 2)) wrongTint++;
          }
          resolve({ bright, dim, wrongTint });
        };
      });
    }, rgb);
    expect(result.bright).toBeGreaterThan(0);
    expect(result.dim).toBeGreaterThan(0);
    expect(result, shape).toMatchObject({ wrongTint: 0 });
  }
});

for (const [effect, slider, phase, slow] of [
  ["silk", "Flow speed", "uTime", "0"],
  ["snow", "Fall speed", "uProgress", "0.1"],
  ["galaxy", "Animation speed", "uTime", "0.1"]
] as const) {
  test(`${effect} does not rewind when slowing down`, async ({ page }) => {
    const snapshot = sampleSnapshot();
    snapshot.config.background = { type: "dynamic", effect, angle: 0, ...EFFECT_COLORS[effect], speed: effect === "silk" ? 9 : 1.35 };
    await connectOnline(page, snapshot);
    await page.getByRole("button", { name: "Open settings" }).click();
    const progress = async () => (await uniform(page, phase))[0];
    await expect.poll(progress).toBeGreaterThan(0.2);
    const before = await progress();
    const travel = effect === "galaxy" ? (await uniform(page, "uTravel"))[0] : 0;
    await page.getByRole("slider", { name: slider, exact: true }).fill(slow);
    await page.waitForTimeout(150);
    const after = await progress();
    expect(after).toBeGreaterThanOrEqual(before);
    if (slow === "0") {
      await page.waitForTimeout(150);
      expect(await progress()).toBe(after);
    } else await expect.poll(progress).toBeGreaterThan(after);
    if (effect === "galaxy") {
      expect((await uniform(page, "uTravel"))[0]).toBeGreaterThanOrEqual(travel);
      await page.locator("summary").click();
      await page.getByRole("slider", { name: "Star speed", exact: true }).fill("0");
      await page.waitForTimeout(100);
      expect((await uniform(page, "uTravel"))[0]).toBeGreaterThanOrEqual(travel);
    }
    if (effect === "snow") {
      const [, vertical] = await uniform(page, "uWindOffset");
      await page.locator("summary").click();
      await page.getByRole("slider", { name: "Wind direction", exact: true }).fill("0");
      await expect.poll(async () => (await uniform(page, "uWindOffset"))[0]).toBeGreaterThan(0.001);
      expect((await uniform(page, "uWindOffset"))[1]).toBeGreaterThanOrEqual(vertical);
    }
  });
}

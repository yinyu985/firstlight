import { expect, test } from "@playwright/test";
import { connectOnline, sampleSnapshot } from "./fixtures";

test("Silk shows a textured first paint even when the live WebGL chunk is delayed", async ({ page }) => {
  const snapshot = sampleSnapshot();
  snapshot.config.background = { type: "dynamic", effect: "silk", from: "#fff755", to: "#ffffff", angle: 0, speed: 9 };
  await connectOnline(page, snapshot);
  await expect(page.locator("canvas.dynamic-background")).toBeVisible();
  await expect.poll(() => page.evaluate(() => !!sessionStorage.getItem("firstlight.online.silk-poster.v1"))).toBe(true);
  expect(await page.evaluate(() => localStorage.getItem("firstlight.online.silk-poster.v1"))).toBeNull();

  let release!: () => void;
  const wait = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/SilkFlow-*.js", async (route) => {
    await wait;
    await route.continue();
  });
  try {
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.locator(".bookmark-cell").first()).toContainText("Work");
    await expect(page.locator("canvas.dynamic-background")).toHaveCount(0);
    const pixels = await page.evaluate(async () => {
      const app = getComputedStyle(document.querySelector(".app")!);
      const poster = getComputedStyle(document.documentElement).backgroundImage;
      const src = poster.match(/data:image\/jpeg;base64,[A-Za-z0-9+/=]+/)?.[0];
      if (!src) throw new Error("The page has no startup texture");
      const img = new Image();
      img.src = src;
      await img.decode();
      const ctx = document.createElement("canvas").getContext("2d")!;
      ctx.drawImage(img, 0, 0, 128, 80);
      const data = ctx.getImageData(0, 0, 128, 80).data;
      const red = data.filter((_, i) => i % 4 === 0);
      return { dark: Math.min(...red), light: Math.max(...red), color: app.backgroundColor, image: app.backgroundImage };
    });
    expect(pixels.color).toBe("rgba(0, 0, 0, 0)");
    expect(pixels.image).toBe("none");
    expect(pixels.light - pixels.dark).toBeGreaterThan(100);
  } finally {
    release();
  }
  await expect(page.locator("canvas.dynamic-background")).toBeVisible();
  await page.getByRole("button", { name: "Open settings" }).click();
  await page.getByRole("textbox", { name: "GitHub token" }).fill("");
  await page.getByRole("button", { name: "CLEAR", exact: true }).click();
  await expect(page.locator("html")).not.toHaveAttribute("data-silk-poster");
  expect(await page.evaluate(() => sessionStorage.getItem("firstlight.online.silk-poster.v1"))).toBeNull();
});

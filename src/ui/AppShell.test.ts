import { expect, it } from "vitest";
import { backgroundColorCss, backgroundImageCss, dynamicBackgroundHasColorControls } from "./AppShell";

const base = { type: "dynamic", from: "#123456", to: "#abcdef", angle: 145, speed: 1 } as const;

it("uses a solid fallback rather than leaking shader colors into a gradient", () => {
  for (const effect of ["lightPillar", "snow", "flash"] as const) {
    expect(backgroundColorCss({ ...base, effect }), effect).toBe("#000000");
    expect(backgroundImageCss({ ...base, effect }), effect).toBe("none");
  }
  expect(backgroundColorCss({ ...base, effect: "silk" })).toBe(base.from);
  expect(backgroundColorCss({ type: "dynamic", effect: "neuroNoise", speed: 1, parameters: { colorBack: "#010409" } })).toBe("#070b12");
});

it("hides generic color controls for Flash", () => {
  expect(dynamicBackgroundHasColorControls({ ...base, effect: "flash" })).toBe(false);
  expect(dynamicBackgroundHasColorControls({ ...base, effect: "flow" })).toBe(true);
});

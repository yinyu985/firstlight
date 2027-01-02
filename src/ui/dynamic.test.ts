import { expect, it } from "vitest";
import { galaxyAngle, galaxyDirection, getDynamicEffectDefinition } from "../shared/dynamicEffects";
import { dynamicTimeScale, hexToOklab, resolveCellWallThickness } from "./DynamicBackground";
import { dotGridInertiaStep, dotGridProximityMix, dotGridReturnProgress, dotGridShockImpulse, resolveDotGridSettings } from "./backgrounds/DotGrid";
import { resolveGalaxySettings } from "./backgrounds/Galaxy";
import { lightPillarColor, resolveLightPillarSettings } from "./backgrounds/LightPillar";
import { resolveSnowSettings, snowColor } from "./backgrounds/Snow";
import { resolveSilkFlowSettings, silkFlowColor } from "./backgrounds/SilkFlow";
import { flashAutoPointerStep, resolveFlashSettings, type FlashAutoPointerState } from "./backgrounds/Flash";

it("maps the Flow speed slider monotonically with a distinct fast end", () => {
  const scales = Array.from({ length: 11 }, (_, index) => dynamicTimeScale(index + 10));
  for (let i = 1; i < scales.length; i++) expect(scales[i]).toBeGreaterThan(scales[i - 1]);
  expect(scales[10] / scales[0]).toBeGreaterThan(4);
});

it("preserves contrast and channel order when converting shader colors", () => {
  expect(hexToOklab("#ffffff")[0] - hexToOklab("#000000")[0]).toBeGreaterThan(0.99);
  expect(lightPillarColor("invalid", "#000000")).toEqual([0, 0, 0]);
  expect(snowColor("#ff8040")).toEqual([1, 128 / 255, 64 / 255]);
  expect(silkFlowColor("#48b676")).toEqual([72 / 255, 182 / 255, 118 / 255]);
});

it("normalizes saved galaxy vectors without changing the snapshot or collapsing the starfield", () => {
  for (const degrees of [0, 1, 45, 90, 180, 270, 359, 360]) {
    const { rotationX, rotationY } = galaxyDirection(degrees);
    expect(galaxyAngle(rotationX, rotationY)).toBeCloseTo(degrees);
  }
  const saved = { rotationX: 0.2, rotationY: -0.2 };
  const { rotationX, rotationY } = resolveGalaxySettings(saved);
  expect(Math.hypot(rotationX, rotationY)).toBeCloseTo(1);
  expect(galaxyAngle(rotationX, rotationY)).toBeCloseTo(315);
  expect(saved).toEqual({ rotationX: 0.2, rotationY: -0.2 });
  expect(resolveGalaxySettings({ rotationX: 0, rotationY: 0 })).toMatchObject({ rotationX: 1, rotationY: 0 });
});

it("keeps renderer defaults in sync with the settings shown to users", () => {
  const renderers = {
    cells: { wallThickness: resolveCellWallThickness(undefined) },
    silk: resolveSilkFlowSettings(),
    flash: resolveFlashSettings(),
    dotGrid: resolveDotGridSettings(10),
    lightPillar: resolveLightPillarSettings(),
    galaxy: resolveGalaxySettings(),
    snow: resolveSnowSettings()
  };
  for (const id of Object.keys(renderers) as (keyof typeof renderers)[]) {
    const definition = getDynamicEffectDefinition(id);
    const settings = renderers[id];
    expect(settings, id).toMatchObject(definition.defaultParameters);
    if ("speed" in settings) expect(settings.speed, id).toBe(definition.speed.defaultValue);
  }
});

it("bounds direct renderer inputs and maps the Flash speed to color updates", () => {
  expect(resolveCellWallThickness({ wallThickness: 0.1 })).toBe(0.3);
  expect(resolveLightPillarSettings({ rotation: 500 })).toMatchObject({ rotation: 180 });
  expect(resolveGalaxySettings({ hueShift: 900 })).toMatchObject({ hueShift: 360 });
  expect(resolveSnowSettings(99, { direction: -20 })).toMatchObject({ speed: 5, direction: 0 });
  expect(resolveSilkFlowSettings(99, { scale: 0 })).toMatchObject({ speed: 20, scale: 0.1 });
  expect(resolveFlashSettings({ speed: 31, parameters: { dyeResolution: 9999, simResolution: 1, autoMotion: true } })).toMatchObject({
    colorUpdateSpeed: 31,
    dyeResolution: 2048,
    simResolution: 32,
    autoMotion: true
  });
});

it("starts Flash moving right, then sweeps the viewport smoothly without leaving it", () => {
  let state: FlashAutoPointerState = { x: 0.5, y: 0.5, velocityX: 0, velocityY: 0, phase: 0 };
  const first = flashAutoPointerStep(state, 1 / 60);
  expect(first.x).toBeGreaterThan(0.5);
  expect(first.y).toBeCloseTo(0.5, 3);
  const xs: number[] = [];
  const ys: number[] = [];
  let maxStep = 0;
  let distance = 0;
  for (let frame = 0; frame < 1800; frame++) {
    const next = flashAutoPointerStep(state, 1 / 60);
    const step = Math.hypot(next.x - state.x, next.y - state.y);
    distance += step;
    maxStep = Math.max(maxStep, step);
    xs.push(next.x);
    ys.push(next.y);
    state = next;
  }
  expect(maxStep).toBeLessThan(0.01);
  expect(distance).toBeGreaterThan(2.8);
  for (const axis of [xs, ys]) {
    expect(Math.min(...axis)).toBeGreaterThanOrEqual(0.08);
    expect(Math.max(...axis)).toBeLessThanOrEqual(0.92);
    expect(Math.max(...axis) - Math.min(...axis)).toBeGreaterThan(axis === xs ? 0.7 : 0.4);
  }
});

it("applies Dot Grid proximity, shock radius, resistance and return duration independently", () => {
  const settings = resolveDotGridSettings(10, { proximity: 420, shockRadius: 300, shockStrength: 8, resistance: 1800, returnDuration: 3.25 });
  expect(dotGridProximityMix(210, settings.proximity)).toBe(0.5);
  const impulse = dotGridShockImpulse(100, 0, 100, settings);
  expect(impulse?.x).toBeCloseTo(100 * 8 * (2 / 3));
  expect(impulse).toMatchObject({ y: 0, resistance: 1800, returnDuration: 3.25 });
  expect(dotGridShockImpulse(300, 0, 300, settings)).toBeNull();
  expect(dotGridInertiaStep(1000, 150, 0.05).distance).toBeGreaterThan(dotGridInertiaStep(1000, 4000, 0.05).distance);
  expect(dotGridReturnProgress(0.5, 1)).toBe(0.5);
  expect(dotGridReturnProgress(0.5, 2)).toBe(0.25);
});

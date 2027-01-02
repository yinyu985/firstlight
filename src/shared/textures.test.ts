import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, normalizeSettings, snapshotFrom } from "./model";
import { parseSnapshot, parseSnapshotWithDiagnostics } from "./snapshot";
import { DEFAULT_TEXTURE, TEXTURE_DEFINITIONS, TEXTURE_TYPES, getTextureDefinition, normalizeTexture, textureCssVariables, textureDefaults } from "./textures";

describe("texture overlay", () => {
  it("defines a default and valid ranges for every texture type", () => {
    expect(TEXTURE_DEFINITIONS.map((definition) => definition.type)).toEqual([...TEXTURE_TYPES]);
    for (const definition of TEXTURE_DEFINITIONS) {
      expect(definition.opacity.max).toBeGreaterThanOrEqual(definition.opacity.min);
      expect(definition.size.max).toBeGreaterThanOrEqual(definition.size.min);
      expect(definition.opacity.defaultValue).toBeGreaterThanOrEqual(definition.opacity.min);
      expect(definition.opacity.defaultValue).toBeLessThanOrEqual(definition.opacity.max);
      expect(definition.size.defaultValue).toBeGreaterThanOrEqual(definition.size.min);
      expect(definition.size.defaultValue).toBeLessThanOrEqual(definition.size.max);
    }
    expect(DEFAULT_TEXTURE).toEqual({ type: "none", color: "#ffffff", size: 30, opacity: 0.3 });
  });

  it("uses each texture's own defaults when switching textures", () => {
    expect(textureDefaults("topographic")).toEqual({ type: "topographic", color: "#ffffff", size: 500, opacity: 0.4 });
    expect(textureDefaults("grain")).toEqual({ type: "grain", color: "#ffffff", size: 220, opacity: 0.1 });
    expect(textureDefaults("circuitBoard")).toEqual({ type: "circuitBoard", color: "#ffffff", size: 250, opacity: 0.2 });
    expect(getTextureDefinition("grain").color).toBeUndefined();
  });

  it("repairs unknown or out-of-range fields back to the selected texture defaults", () => {
    expect(normalizeTexture(undefined)).toEqual(DEFAULT_TEXTURE);
    expect(normalizeTexture({ type: "removedTexture" })).toEqual(DEFAULT_TEXTURE);
    expect(normalizeTexture({ type: "topographic", color: "red", size: 9999, opacity: 0, extra: true })).toEqual(textureDefaults("topographic"));
    expect(normalizeTexture({ type: "grid", color: "#abc123", size: 42, opacity: 0.55 })).toEqual({
      type: "grid",
      color: "#abc123",
      size: 42,
      opacity: 0.55
    });
  });

  it.each(["verticalLines", "horizontalLines", "verticalStripes", "horizontalStripes", "diagonalLines"])(
    "disables retired texture %s without discarding other settings",
    (type) => {
      const saved = snapshotFrom([], { ...DEFAULT_SETTINGS, background: { type: "solid", color: "#123456" } });
      const config = { ...saved.config, texture: { type, color: "#abcdef", size: 60, opacity: 0.5 } };
      const expected = { ...config, texture: { ...config.texture, type: "none" } };
      expect(normalizeSettings(config)).toEqual(expected);
      const { snapshot, settingsRepairFields } = parseSnapshotWithDiagnostics(JSON.stringify({ ...saved, config }));
      expect(snapshot.config).toEqual(expected);
      expect(settingsRepairFields).toEqual(["texture.type"]);
    }
  );

  it("produces the CSS variables used by the overlay rules", () => {
    expect(textureCssVariables({ type: "topographic", color: "#123456", size: 500, opacity: 0.4 })).toEqual({
      "--texture-color": "#123456",
      "--texture-color-transparent": "#12345677",
      "--texture-opacity": "0.4",
      "--texture-size": "500px"
    });
  });

  it("enters snapshots, canonical settings and local settings normalization", () => {
    const settings = {
      ...DEFAULT_SETTINGS,
      texture: { type: "checkerboard" as const, color: "#ffcc00", size: 64, opacity: 0.7 }
    };
    expect(normalizeSettings(settings).texture).toEqual(settings.texture);
    const snapshot = snapshotFrom([], settings);
    expect(parseSnapshot(JSON.stringify(snapshot)).config.texture).toEqual(settings.texture);
    expect(snapshot.config.texture).toEqual(settings.texture);
    expect(parseSnapshot(JSON.stringify(snapshotFrom([], { ...DEFAULT_SETTINGS }))).config.texture).toEqual(DEFAULT_TEXTURE);
  });
});

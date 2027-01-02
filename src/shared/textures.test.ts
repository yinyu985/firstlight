import { expect, it } from "vitest";
import { DEFAULT_SETTINGS, snapshotFrom } from "./model";
import { parseSnapshotWithDiagnostics } from "./snapshot";
import { normalizeTexture } from "./textures";

it("repairs invalid values using the selected texture's defaults", () => {
  expect(normalizeTexture(undefined)).toEqual(DEFAULT_SETTINGS.texture);
  expect(normalizeTexture({ type: "topographic", color: "red", size: 9999, opacity: 0, extra: true })).toEqual({
    type: "topographic",
    color: "#ffffff",
    size: 500,
    opacity: 0.4
  });
});

it("disables a retired texture without losing its valid fields or changing the background", () => {
  const saved = snapshotFrom([], { ...DEFAULT_SETTINGS, background: { type: "solid", color: "#123456" } });
  const texture = { type: "verticalLines", color: "#abcdef", size: 60, opacity: 0.5 };
  const config = { ...saved.config, texture };
  const { snapshot, settingsRepairFields } = parseSnapshotWithDiagnostics(JSON.stringify({ ...saved, config }));
  expect(snapshot.config).toEqual({ ...config, texture: { ...texture, type: "none" } });
  expect(settingsRepairFields).toEqual(["texture.type"]);
});

import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, MAX_SNAPSHOT_BYTES, eastEightTimestamp, snapshotFrom, type Snapshot } from "./model";
import { parseSnapshot, prettySnapshot, serializeSnapshot, snapshotBytes, snapshotHash, stableStringify, validateSnapshot } from "./snapshot";

const timestamp = "2026-08-12T10:00:00.000+08:00";
const note = { id: "n1", name: "A", content: "Keep me", createtime: timestamp, updatetime: timestamp };
const sample = snapshotFrom(
  [
    { title: "A", url: "https://example.com/a" },
    { title: "B", url: "https://example.com/b" }
  ],
  DEFAULT_SETTINGS,
  [note],
  timestamp
);
const readConfig = (config: unknown) => parseSnapshot(JSON.stringify({ ...sample, config })).config;

describe("snapshot identity", () => {
  it("ignores timestamps and key order, but not bookmark order", async () => {
    expect(stableStringify({ z: 1, a: [{ b: 2, a: 1 }] })).toBe('{"a":[{"a":1,"b":2}],"z":1}');
    const later = { ...sample, updatedAt: "2030-01-01T08:00:00.000+08:00" };
    const hash = await snapshotHash(sample);
    expect(await snapshotHash(later)).toBe(hash);
    expect(await snapshotHash({ ...later, bookmarks: [...later.bookmarks].reverse() })).not.toBe(hash);
  });

  it("writes identical JSON for reordered settings and bookmark fields", () => {
    const config = Object.fromEntries(Object.entries(sample.config).reverse());
    config.layout = { bookmarkAlignment: "center", columns: 4, rows: 3 };
    const bookmarks = sample.bookmarks.map(({ title, url }) => ({ url, title }));
    const parsed = parseSnapshot(JSON.stringify({ ...sample, config, bookmarks }));
    expect(serializeSnapshot(parsed)).toBe(JSON.stringify(sample, null, 2));
  });

  it("keeps duplicate links, same-name folders and opaque URLs intact", () => {
    const bookmarks = [
      sample.bookmarks[0],
      sample.bookmarks[0],
      { title: "Folder", children: [] },
      { title: "Folder", children: [] },
      ...["javascript:alert(1)", "data:text/plain,hello", "file:///tmp/a", "custom:value"].map((url) => ({ title: url, url }))
    ];
    expect(parseSnapshot(JSON.stringify({ ...sample, bookmarks })).bookmarks).toEqual(bookmarks);
  });

  it("keeps empty URLs as links and shows the prefix of long URLs in the diff", async () => {
    const url = `first-eight-${"x".repeat(4200)}`;
    const bookmarks = [
      { title: "Empty", url: "" },
      { title: "Long", url }
    ];
    const projected: Snapshot = JSON.parse(await prettySnapshot({ ...sample, bookmarks }));
    expect(projected.bookmarks[0]).toEqual(bookmarks[0]);
    expect(projected.bookmarks[1].url).toContain(`unknown:${url.slice(0, 256)}`);
  });
});

describe("repairable settings", () => {
  it("rebuilds a missing config without dropping bookmarks or notes", () => {
    expect(parseSnapshot(JSON.stringify({ ...sample, config: undefined }))).toEqual(sample);
  });

  it("preserves valid preferences while repairing missing, invalid and unknown fields", () => {
    const features = { searchIcon: false, searchText: false, hoverStyle: "glow", futureToggle: true };
    const foreground = { color: "#112233", fontSize: 8 };
    expect(readConfig({ features, foreground })).toEqual({
      ...sample.config,
      features: { ...sample.config.features, searchIcon: false },
      foreground: { ...sample.config.foreground, color: foreground.color }
    });
    const background = { type: "gradient", from: "#112233", to: "#445566", angle: NaN };
    expect(validateSnapshot({ ...sample, config: { background } }).config.background).toEqual({ ...background, angle: 145 });
  });

  it("restores the active profile, preserves other effects and drops unknown fields", () => {
    const colors = { from: "#112233", to: "#445566", angle: 44 };
    const flash = { ...colors, speed: 25, parameters: { dyeResolution: 1024, pressure: 0.7, autoMotion: true } };
    const pillar = { ...colors, speed: 0.3, parameters: { rotation: -35, pillarWidth: 8.5, pillarHeight: 0.65 } };
    const config = readConfig({
      background: { type: "dynamic", effect: "flash", ...flash },
      dynamicEffectProfiles: {
        flash: { ...flash, speed: 12 },
        lightPillar: pillar,
        neuroNoise: { ...colors, speed: 99, parameters: { colorBack: "#fedcba", contrast: 0.75 } },
        unknownEffect: flash
      }
    });
    expect(config.background).toMatchObject({ effect: "flash", ...flash });
    expect(config.dynamicEffectProfiles).toMatchObject({ flash, lightPillar: pillar });
    expect(config.dynamicEffectProfiles).not.toHaveProperty("unknownEffect");
    const neuro = config.dynamicEffectProfiles?.neuroNoise;
    expect(neuro).toEqual({ speed: 1, parameters: expect.objectContaining({ colorBack: "#fedcba" }) });
    expect(neuro?.parameters).not.toHaveProperty("contrast");
    expect(readConfig(config)).toEqual(config);
  });

  it("strips generic colors and angle from Neuro even when it is active", () => {
    const background = { type: "dynamic", effect: "neuroNoise", from: "#ff0000", to: "#00ff00", angle: 211, speed: 1 };
    const config = readConfig({ background });
    expect(config.background).toEqual({ type: "dynamic", effect: "neuroNoise", speed: 1, parameters: expect.any(Object) });
    expect(config.dynamicEffectProfiles?.neuroNoise).toEqual({ speed: 1, parameters: expect.any(Object) });
  });

  it("falls back to Flow for missing, unknown or inherited effect names", () => {
    const background = { type: "dynamic", from: "#102030", to: "#304050", angle: 145, speed: 10 };
    for (const effect of [undefined, "futureEffect", "constructor", "__proto__", "toString"]) {
      expect(readConfig({ background: { ...background, effect } }).background).toEqual({ ...background, effect: "flow", parameters: {} });
    }
  });
});

describe("strict snapshot boundaries", () => {
  it("refuses incompatible schemas and settings versions", () => {
    expect(() => validateSnapshot({ ...sample, schemaVersion: sample.schemaVersion - 1 })).toThrow("Unsupported snapshot version");
    expect(() => validateSnapshot({ ...sample, settingsVersion: sample.settingsVersion - 1 })).toThrow("Unsupported settings version");
    expect(() => validateSnapshot({ ...sample, settingsVersion: sample.settingsVersion + 1 })).toThrow("newer Firstlight version");
  });

  it("writes and requires an explicit +08:00 offset", () => {
    const updatedAt = "2026-08-11T11:07:34.852Z";
    expect(eastEightTimestamp(new Date(updatedAt))).toBe("2026-08-11T19:07:34.852+08:00");
    expect(() => validateSnapshot({ ...sample, updatedAt })).toThrow("+08:00");
  });

  it("rejects a bookmark that is also a folder", () => {
    expect(() => validateSnapshot({ ...sample, bookmarks: [{ ...sample.bookmarks[0], children: [] }] })).toThrow("must be a link or a folder");
  });

  it("rejects duplicate note ids, unknown note fields and missing or malformed lists", () => {
    expect(() => validateSnapshot({ ...sample, notes: [note, { ...note, name: "B" }] })).toThrow("Duplicate note id");
    expect(() => validateSnapshot({ ...sample, notes: [{ ...note, futureField: true }] })).toThrow("unsupported fields");
    for (const notes of [undefined, null, {}, "invalid"]) {
      expect(() => parseSnapshot(JSON.stringify({ ...sample, notes }))).toThrow("Invalid notes list");
    }
  });

  it("enforces the 10 MiB limit on serialized UTF-8 bytes", () => {
    const withContent = (content: string) => ({ ...sample, notes: [{ ...note, content }] });
    const content = "书" + "x".repeat(MAX_SNAPSHOT_BYTES - snapshotBytes(withContent("书")));
    const exact = withContent(content);
    expect(new TextEncoder().encode(serializeSnapshot(exact)).byteLength).toBe(MAX_SNAPSHOT_BYTES);
    expect(() => validateSnapshot(exact)).not.toThrow();
    expect(() => validateSnapshot(withContent(`${content}x`))).toThrow("10 MiB");
  });
});

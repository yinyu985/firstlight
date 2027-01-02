import { afterEach, describe, expect, it, vi } from "vitest";
import { GistClient } from "./gist";
import { DEFAULT_SETTINGS, GIST_DESCRIPTION, snapshotFrom } from "./model";
import { decodeGistSnapshot, encodeGistSnapshot } from "./notesEnvelope";
import { parseExtensionRequest } from "./requestValidation";
import { inspectSettings, parseSnapshotWithDiagnostics, semanticSnapshot, sha256, snapshotHash, stableStringify } from "./snapshot";

const token = "synthetic-language-fixture";
const snapshot = snapshotFrom([{ title: "Keep me", url: "https://example.test" }], DEFAULT_SETTINGS);
const gist = { id: "fixture", description: GIST_DESCRIPTION, public: false, html_url: "https://gist.github.com/fixture", updated_at: "2026-10-01T10:00:00Z" };

afterEach(() => vi.restoreAllMocks());

describe("language in firstlight.json", () => {
  it.each(["auto", "zh", "en"] as const)("round-trips config.language=%s in the normal encrypted snapshot", async (language) => {
    const settings = { ...DEFAULT_SETTINGS, language };
    const text = await encodeGistSnapshot({ ...snapshot, config: settings }, token);
    expect(JSON.parse(text).config.language).toBe(language);
    const result = await decodeGistSnapshot(text, token);
    expect(result.settingsRepair).toBe("none");
    expect(result.snapshot.config.language).toBe(language);
  });

  it("defaults missing language to System without invalidating old baselines or raising a repair", async () => {
    const { language: _language, ...oldConfig } = snapshot.config;
    const legacy = parseSnapshotWithDiagnostics(JSON.stringify({ ...snapshot, config: oldConfig }));
    expect(legacy.settingsRepair).toBe("none");
    expect(legacy.snapshot.config.language).toBe("auto");
    const oldHash = await sha256(stableStringify({ ...semanticSnapshot(snapshot), config: oldConfig }));
    expect(await snapshotHash(legacy.snapshot)).toBe(oldHash);
    const hashes = await Promise.all(
      (["auto", "zh", "en"] as const).map((language) => snapshotHash({ ...snapshot, config: { ...snapshot.config, language } }))
    );
    expect(new Set(hashes).size).toBe(3);
  });

  it("repairs unsupported preferences without changing the other settings", () => {
    expect(inspectSettings({ ...snapshot.config, language: "ja" })).toEqual({ settings: snapshot.config, repair: "fields", fields: ["language"] });
    expect(() => parseExtensionRequest({ type: "SAVE_LANGUAGE", setting: { preference: "en", updatedAt: 1 } })).toThrow();
  });

  it("creates and updates only the main file, ignoring any obsolete language file", async () => {
    let content = "";
    const writes: string[][] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
      if (init?.body) {
        const files = JSON.parse(String(init.body)).files;
        writes.push(Object.keys(files));
        content = files["firstlight.json"].content;
      }
      return Response.json({
        ...gist,
        files: { "firstlight.json": { content }, "firstlight.language.json": { content: JSON.stringify({ preference: "en", updatedAt: 9999999999999 }) } }
      });
    });
    const client = new GistClient(token);
    const created = await client.create(snapshot);
    expect(created.snapshot.config.language).toBe("auto");
    const updated = await client.update(gist.id, { ...snapshot, config: { ...snapshot.config, language: "zh" } }, created);
    expect(updated.snapshot.config.language).toBe("zh");
    expect(writes).toEqual([["firstlight.json"], ["firstlight.json"]]);
  });
});

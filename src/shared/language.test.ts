import { afterEach, describe, expect, it, vi } from "vitest";
import { GistClient } from "./gist";
import { LANGUAGE_FILE } from "./language";
import { DEFAULT_SETTINGS, GIST_DESCRIPTION, snapshotFrom } from "./model";
import { encodeGistSnapshot } from "./notesEnvelope";
import { parseExtensionRequest } from "./requestValidation";

const token = "synthetic-language-fixture";
const snapshot = snapshotFrom([{ title: "Keep me", url: "https://example.test" }], DEFAULT_SETTINGS);
const content = await encodeGistSnapshot(snapshot, token);
const language = { preference: "zh" as const, updatedAt: 123 };
const files = { "firstlight.json": { content } };
const gist = {
  id: "fixture",
  description: GIST_DESCRIPTION,
  public: false,
  html_url: "https://gist.github.com/fixture",
  updated_at: "2026-10-01T10:00:00Z",
  files
};
afterEach(() => vi.restoreAllMocks());

describe("isolated Gist language preference", () => {
  it("patches only the preference and verifies it on an independent read", async () => {
    const next = { ...gist, files: { ...files, [LANGUAGE_FILE]: { content: JSON.stringify(language) } } };
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(Response.json(gist))
      .mockResolvedValueOnce(Response.json(next))
      .mockImplementation(async () => Response.json(next));
    const client = new GistClient(token);
    await client.saveLanguage(gist.id, language);
    expect(fetchMock.mock.calls.map(([, init]) => init?.method ?? "GET")).toEqual(["GET", "PATCH", "GET"]);
    expect(JSON.parse(String(fetchMock.mock.calls[1][1]?.body))).toEqual({ files: { [LANGUAGE_FILE]: { content: JSON.stringify(language) } } });
    expect(await client.read(gist.id)).toMatchObject({ language, snapshot });
  });
  it.each([
    { public: true },
    { description: "not our gist" },
    { id: "other" },
    { files: {} },
    { files: { ...files, [LANGUAGE_FILE]: { content: "unrecognized" } } },
    { files: { "firstlight.json": { content: "{}" } } }
  ])("refuses to change unrelated or invalid files %#", async (invalid) => {
    const mock = vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({ ...gist, ...invalid }));
    await expect(new GistClient(token).saveLanguage(gist.id, language)).rejects.toThrow();
    expect(mock).toHaveBeenCalledTimes(1);
    expect(mock.mock.calls[0][1]?.body).toBeUndefined();
  });
  it("does not claim success if the readback lacks the new preference", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json(gist));
    await expect(new GistClient(token).saveLanguage(gist.id, language)).rejects.toThrow(/not confirmed/);
  });
  it("rejects unsupported languages at the message boundary", () => {
    for (const preference of ["ko", "ja", "", null])
      expect(() => parseExtensionRequest({ type: "SAVE_LANGUAGE", setting: { ...language, preference } })).toThrow();
    expect(parseExtensionRequest({ type: "SAVE_LANGUAGE", setting: language })).toMatchObject({ setting: language });
  });
});

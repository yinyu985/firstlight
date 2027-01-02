import {
  MAX_SNAPSHOT_BYTES,
  SETTINGS_VERSION,
  SNAPSHOT_SCHEMA_VERSION,
  canonicalSnapshot,
  normalizeSettings,
  type SyncNote,
  type BookmarkItem,
  type Snapshot
} from "./model";
import { isEastEightTimestamp } from "./timestamp";

const encoder = new TextEncoder();

function stableValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([key, child]) => [key, stableValue(child)])
    );
  }
  return value;
}

export function stableStringify(value: unknown): string {
  return JSON.stringify(stableValue(value));
}

export function semanticSnapshot(snapshot: Snapshot): Omit<Snapshot, "updatedAt"> {
  const { updatedAt: _updatedAt, ...semantic } = canonicalSnapshot(snapshot);
  return semantic;
}

export async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function snapshotHash(snapshot: Snapshot): Promise<string> {
  const semantic = semanticSnapshot(snapshot);
  // Snapshots without config.language follow the system. Preserve their sync
  // baselines and recovery hashes while still serializing config.language.
  const { language, ...rest } = semantic.config;
  return sha256(stableStringify(language === "auto" ? { ...semantic, config: rest } : semantic));
}

export function serializeSnapshot(snapshot: Snapshot): string {
  return JSON.stringify(canonicalSnapshot(snapshot), null, 2);
}

export function snapshotBytes(snapshot: Snapshot): number {
  return encoder.encode(serializeSnapshot(snapshot)).byteLength;
}

export async function prettySnapshot(snapshot: Snapshot): Promise<string> {
  return serializeSnapshot(await projectSnapshotForDiff(snapshot));
}

export async function projectSnapshotForDiff(snapshot: Snapshot): Promise<Snapshot> {
  const projectText = async (text: string) =>
    text.length <= 4096 ? text : `${text.slice(0, 256)}… [${encoder.encode(text).byteLength} bytes; SHA-256 ${await sha256(text)}]`;
  const project = async (nodes: BookmarkItem[]): Promise<BookmarkItem[]> =>
    Promise.all(
      nodes.map(async (node) => {
        if (node.url === undefined) return { title: node.title, children: await project(node.children ?? []) };
        const bytes = encoder.encode(node.url).byteLength;
        if (bytes <= 4096) return { title: node.title, url: node.url };
        const protocolMatch = node.url.match(/^([a-z][a-z0-9+.-]*:)/i)?.[1];
        const protocol = protocolMatch ?? "unknown:";
        const contentStart = protocolMatch?.length ?? 0;
        const hash = await sha256(node.url);
        return {
          title: node.title,
          url: `${protocol}${node.url.slice(contentStart, contentStart + 256)}… [${bytes} bytes; SHA-256 ${hash}]`
        };
      })
    );
  const notes = await Promise.all(
    snapshot.notes.map(async (note) => ({ ...note, name: await projectText(note.name), content: await projectText(note.content) }))
  );
  return canonicalSnapshot({ ...snapshot, notes, bookmarks: await project(snapshot.bookmarks) });
}

export class SnapshotValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SnapshotValidationError";
  }
}

export function validateNotes(value: unknown): SyncNote[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new SnapshotValidationError("Invalid notes list");
  const ids = new Set<string>();
  const supportedKeys = new Set(["id", "name", "content", "createtime", "updatetime"]);
  return value.map((item, index) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      throw new SnapshotValidationError(`Invalid note item at index ${index}`);
    }
    const note = item as Record<string, unknown>;
    if (Object.keys(note).some((key) => !supportedKeys.has(key))) {
      throw new SnapshotValidationError(`Note contains unsupported fields at index ${index}`);
    }
    if (typeof note.id !== "string" || note.id.length === 0) {
      throw new SnapshotValidationError(`Note id is invalid at index ${index}`);
    }
    if (ids.has(note.id)) throw new SnapshotValidationError(`Duplicate note id at index ${index}`);
    ids.add(note.id);
    if (typeof note.name !== "string") {
      throw new SnapshotValidationError(`Note name is invalid at index ${index}`);
    }
    if (typeof note.content !== "string") {
      throw new SnapshotValidationError(`Note content is invalid at index ${index}`);
    }
    if (!isEastEightTimestamp(note.createtime)) {
      throw new SnapshotValidationError(`Note createtime is invalid at index ${index}`);
    }
    if (!isEastEightTimestamp(note.updatetime)) {
      throw new SnapshotValidationError(`Note updatetime is invalid at index ${index}`);
    }
    return {
      id: note.id,
      name: note.name,
      content: note.content,
      createtime: note.createtime,
      updatetime: note.updatetime
    };
  });
}

function validateBookmarks(nodes: unknown[]): BookmarkItem[] {
  let folders = 0;
  let bookmarks = 0;
  const validateNodes = (nodes: unknown[], depth: number): BookmarkItem[] => {
    if (depth > 64) throw new SnapshotValidationError("Bookmark nesting exceeds 64 levels");
    return nodes.map((raw) => {
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new SnapshotValidationError("Invalid bookmark node");
      const node = raw as Record<string, unknown>;
      if (typeof node.title !== "string" || encoder.encode(node.title).byteLength > 65_536) {
        throw new SnapshotValidationError("Bookmark title is invalid or too long");
      }
      const hasUrl = typeof node.url === "string";
      const hasChildren = Array.isArray(node.children);
      if (hasUrl === hasChildren) throw new SnapshotValidationError("A bookmark node must be a link or a folder");
      if (hasUrl) {
        bookmarks += 1;
        if (bookmarks > 100_000) throw new SnapshotValidationError("Bookmark count exceeds 100000");
        if (encoder.encode(node.url as string).byteLength > MAX_SNAPSHOT_BYTES) {
          throw new SnapshotValidationError("A bookmark URL exceeds the platform transfer limit");
        }
        return { title: node.title, url: node.url as string };
      }
      folders += 1;
      if (folders > 100_000) throw new SnapshotValidationError("Folder count exceeds 100000");
      return { title: node.title, children: validateNodes(node.children as unknown[], depth + 1) };
    });
  };
  return validateNodes(nodes, 0);
}

export function validateSnapshot(input: unknown): Snapshot {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new SnapshotValidationError("The remote snapshot is not a JSON object");
  }
  const value = input as Record<string, unknown>;
  if (value.schemaVersion !== SNAPSHOT_SCHEMA_VERSION) throw new SnapshotValidationError("Unsupported snapshot version");
  if (typeof value.settingsVersion === "number" && Number.isInteger(value.settingsVersion) && value.settingsVersion > SETTINGS_VERSION) {
    throw new SnapshotValidationError("Settings were created by a newer Firstlight version");
  }
  if (value.settingsVersion !== SETTINGS_VERSION) throw new SnapshotValidationError("Unsupported settings version");
  if (!isEastEightTimestamp(value.updatedAt)) throw new SnapshotValidationError("Snapshot timestamp must use the +08:00 offset");
  if (!Array.isArray(value.bookmarks)) throw new SnapshotValidationError("Invalid bookmark tree");
  if (value.notes === undefined) throw new SnapshotValidationError("Invalid notes list");

  // Settings are repairable. Bookmarks and notes must pass strict validation before restore.
  const snapshot: Snapshot = {
    schemaVersion: SNAPSHOT_SCHEMA_VERSION,
    settingsVersion: SETTINGS_VERSION,
    updatedAt: value.updatedAt,
    config: normalizeSettings(value.config),
    bookmarks: validateBookmarks(value.bookmarks),
    notes: validateNotes(value.notes)
  };
  if (snapshotBytes(snapshot) > MAX_SNAPSHOT_BYTES) {
    throw new SnapshotValidationError("Business snapshot exceeds the 10 MiB limit before Notes compression");
  }
  return snapshot;
}

export type SettingsRepair = "none" | "fields" | "reset";

function diagnoseSettings(raw: unknown, settings: Snapshot["config"]): { repair: SettingsRepair; fields: string[] } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { repair: "reset", fields: [] };
  // A missing language is an older valid configuration, not a repair.
  const original = Object.hasOwn(raw, "language") ? raw : { ...raw, language: "auto" };
  if (stableStringify(original) === stableStringify(settings)) return { repair: "none", fields: [] };
  const fields: string[] = [];
  const inspect = (before: unknown, after: unknown, path: string) => {
    if (fields.length >= 8 || before === after) return;
    if (before && after && typeof before === "object" && typeof after === "object" && !Array.isArray(before) && !Array.isArray(after)) {
      for (const key of Object.keys(after))
        inspect((before as Record<string, unknown>)[key], (after as Record<string, unknown>)[key], path ? `${path}.${key}` : key);
    } else fields.push(path || "config");
  };
  inspect(original, settings, "");
  return { repair: "fields", fields };
}

export function inspectSettings(raw: unknown) {
  const settings = normalizeSettings(raw);
  return { settings, ...diagnoseSettings(raw, settings) };
}

export function settingsRepairMessage(repair: SettingsRepair, fields: string[] = []): string | undefined {
  return repair === "reset"
    ? "Settings were reset to safe defaults."
    : repair === "fields"
      ? `Unsupported settings fields were repaired; valid settings were kept.${fields.length ? ` (${fields.join(", ")})` : ""}`
      : undefined;
}

function readSnapshot(text: string): unknown {
  if (encoder.encode(text).byteLength > MAX_SNAPSHOT_BYTES) {
    throw new SnapshotValidationError("firstlight.json exceeds the 10 MiB GitHub Gist limit");
  }
  try {
    return JSON.parse(text);
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    throw new SnapshotValidationError("firstlight.json is not valid JSON");
  }
}

export function parseSnapshotWithDiagnostics(text: string): { snapshot: Snapshot; settingsRepair: SettingsRepair; settingsRepairFields: string[] } {
  const input = readSnapshot(text);
  const snapshot = validateSnapshot(input);
  const { repair, fields } = diagnoseSettings((input as Record<string, unknown>).config, snapshot.config);
  return { snapshot, settingsRepair: repair, settingsRepairFields: fields };
}

export function parseSnapshot(text: string): Snapshot {
  return validateSnapshot(readSnapshot(text));
}

import type { SyncNote } from "../../shared/model";
import { draftBase, noteDraft } from "../../shared/noteEdits";
import { validateNotes } from "../../shared/snapshot";

const KEY = "firstlight.extension.pending-notes";

export function readPendingNotes() {
  const raw = localStorage.getItem(KEY);
  if (raw === null) return;
  const value = JSON.parse(raw);
  // Older backups have no base. They cannot authorize deleting newer notes.
  if (Array.isArray(value)) return { notes: validateNotes(value), base: [], id: undefined };
  if (!Array.isArray(value?.notes) || !Array.isArray(value.base) || typeof value.id !== "string") throw new Error("Invalid Notes draft");
  const notes = validateNotes(value.notes);
  return { notes, base: draftBase({ notes, base: value.base }), id: value.id as string };
}

export function keepPendingNotes(notes: SyncNote[], base: SyncNote[], id: string): void {
  localStorage.setItem(KEY, JSON.stringify({ id, ...noteDraft(base, notes) }));
}

export function clearPendingNotes(id?: string): void {
  if (id) {
    const raw = localStorage.getItem(KEY);
    if (!raw || JSON.parse(raw).id !== id) return;
  }
  localStorage.removeItem(KEY);
}

import type { SyncNote } from "./model";
import { validateNotes } from "./snapshot";

// Unchanged notes are referenced by ID so a save doesn't send their bodies twice.
export interface NoteDraft {
  notes: SyncNote[];
  base: (string | SyncNote)[];
}

export function sameNote(a: SyncNote | undefined, b: SyncNote | undefined): boolean {
  return (
    a === b ||
    Boolean(a && b && a.id === b.id && a.name === b.name && a.content === b.content && a.createtime === b.createtime && a.updatetime === b.updatetime)
  );
}

export function sameNotes(a: SyncNote[] | undefined, b: SyncNote[]): boolean {
  return Boolean(a && a.length === b.length && a.every((note, i) => sameNote(note, b[i])));
}

function byId(notes: SyncNote[]) {
  return new Map(notes.map((note) => [note.id, note]));
}

export function noteDraft(base: SyncNote[], notes: SyncNote[]): NoteDraft {
  const incoming = byId(notes);
  return { notes, base: base.map((note) => (sameNote(note, incoming.get(note.id)) ? note.id : note)) };
}

export function draftBase({ base, notes }: NoteDraft): SyncNote[] {
  const incoming = byId(notes);
  return validateNotes(base.map((note) => (typeof note === "string" ? incoming.get(note) : note)));
}

/** Apply edits by ID against the worker's current list, even after a delayed retry. */
export function applyNoteEdits(current: SyncNote[], draft: NoteDraft) {
  const original = byId(draftBase(draft));
  const latest = byId(current);
  const incoming = byId(draft.notes);
  let conflict = false;
  const additions: SyncNote[] = [];
  for (const note of draft.notes) {
    const before = original.get(note.id);
    const saved = latest.get(note.id);
    if (sameNote(before, note) || sameNote(saved, note)) continue;
    if (sameNote(before, saved)) {
      if (saved) latest.set(note.id, note);
      else additions.push(note);
    } else {
      // Never overwrite a concurrent edit or resurrect a deleted ID. Keep
      // divergent text separately, including when a tab retries a lost reply.
      conflict = true;
      if (!current.some((other) => sameNote({ ...note, id: other.id }, other))) additions.push({ ...note, id: crypto.randomUUID() });
    }
  }
  for (const [id, before] of original) {
    if (incoming.has(id) || !latest.has(id)) continue;
    if (sameNote(before, latest.get(id))) latest.delete(id);
    else conflict = true;
  }
  return { notes: [...additions, ...latest.values()], conflict };
}

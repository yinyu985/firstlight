import { describe, expect, it } from "vitest";
import { applyNoteEdits, draftBase, noteDraft } from "./noteEdits";

const time = "2026-09-07T10:00:00.000+08:00";
const a = { id: "a", name: "Alpha", content: "Original", createtime: time, updatetime: time };
const b = { ...a, id: "b", name: "Beta" };
const edit = { ...a, content: "Changed in another tab" };

describe("local Notes saves", () => {
  it("keeps unrelated edits, additions and deletions even with the same timestamp", () => {
    const c = { ...a, id: "c" };
    const draft = noteDraft([a, b], [c, a, b]);
    expect(draft.base).toEqual(["a", "b"]);
    expect(applyNoteEdits([edit], draft)).toEqual({ notes: [c, edit], conflict: false });
  });

  it("deletes only the reviewed version, never a newer edit", () => {
    const draft = noteDraft([a], []);
    expect(applyNoteEdits([a, b], draft)).toEqual({ notes: [b], conflict: false });
    expect(applyNoteEdits([edit, b], draft)).toEqual({ notes: [edit, b], conflict: true });
    expect(applyNoteEdits([b], draft)).toEqual({ notes: [b], conflict: false });
  });

  it("preserves both texts for a conflicting edit and does not duplicate on retry", () => {
    const local = { ...a, content: "Local draft" };
    const draft = noteDraft([a], [local]);
    const saved = applyNoteEdits([edit], draft);
    expect(saved.conflict).toBe(true);
    expect(saved.notes).toEqual([{ ...local, id: expect.any(String) }, edit]);
    expect(saved.notes[0].id).not.toBe(a.id);
    expect(applyNoteEdits(saved.notes, draft).notes).toEqual(saved.notes);
  });

  it("keeps a pending edit to a deleted note separately", () => {
    const saved = applyNoteEdits([], noteDraft([a], [edit]));
    expect(saved.notes[0].content).toBe(edit.content);
    expect(saved.notes[0].id).not.toBe(edit.id);
  });

  it("rejects missing or duplicate references in the saved base", () => {
    expect(() => draftBase({ notes: [a], base: ["b"] })).toThrow();
    expect(() => draftBase({ notes: [a], base: ["a", a] })).toThrow();
  });
});

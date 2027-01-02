// @vitest-environment jsdom
import { act, type ComponentProps } from "react";
import { afterEach, expect, it, vi } from "vitest";
import type { Language } from "../../shared/language";
import type { SyncNote } from "../../shared/model";
import { I18nContext } from "../i18n";
import { click, control, input, key, mountUi } from "../testing";
import { NotesApp } from "./NotesApp";

let mounted: Awaited<ReturnType<typeof mountUi>> | undefined;
afterEach(async () => {
  await mounted?.unmount();
  mounted = undefined;
  localStorage.clear();
});

function languageContext(language: Language) {
  return {
    language,
    t: (en: string, zh: string) => (language === "zh" ? zh : en),
    message: (text: string) => text,
    effect: (text: string) => text
  };
}

function renderNotes(language: Language, notes: SyncNote[], props: Partial<ComponentProps<typeof NotesApp>> = {}) {
  return (
    <I18nContext.Provider value={languageContext(language)}>
      <NotesApp initialNotes={notes} {...props} />
    </I18nContext.Provider>
  );
}

const twoNotes: SyncNote[] = [
  { id: "a", name: "Alpha", content: "", createtime: "2026-08-12T03:00:00Z", updatetime: "2026-08-12T05:00:00Z" },
  { id: "b", name: "Beta", content: "Beta body", createtime: "2026-08-12T02:00:00Z", updatetime: "2026-08-12T04:00:00Z" }
];

it.each(["Delete", "Backspace"])("requires a second deliberate %s on the focused note", async (pressed) => {
  const onDraft = vi.fn();
  mounted = await mountUi(renderNotes("en", twoNotes, { onDraft }));
  const beta = mounted.host.querySelector<HTMLButtonElement>(".notes-item-wrap:not(.is-active) .notes-item")!;
  beta.focus();
  await key(beta, pressed);
  expect(control("Confirm delete Beta")).toBeDefined();
  await act(async () => {
    beta.dispatchEvent(new KeyboardEvent("keydown", { key: pressed, repeat: true, bubbles: true }));
  });
  expect(onDraft).not.toHaveBeenCalled();
  await key(beta, pressed);
  expect(onDraft).toHaveBeenCalledExactlyOnceWith([twoNotes[0]]);
});

it("requires fresh confirmation after another tab edits the deletion target, even with an unchanged timestamp", async () => {
  const onDraft = vi.fn();
  mounted = await mountUi(renderNotes("en", twoNotes, { onDraft }));
  await click(control("Delete Beta"));
  const alpha = { ...twoNotes[0], content: "Unrelated change" };
  await mounted.render(renderNotes("en", [alpha, twoNotes[1]], { onDraft }));
  expect(control("Confirm delete Beta")).toBeDefined();
  const beta = { ...twoNotes[1], content: "Newer text" };
  await mounted.render(renderNotes("en", [alpha, beta], { onDraft }));
  expect(mounted.host.querySelector(".notes-delete-confirm")).toBeNull();
  const row = mounted.host.querySelector<HTMLButtonElement>(".notes-item-wrap:not(.is-active) .notes-item")!;
  await key(row, "Delete");
  expect(onDraft).not.toHaveBeenCalled();
  await click(control("Confirm delete Beta"));
  expect(onDraft).toHaveBeenCalledExactlyOnceWith([alpha]);
});

it("ignores deletion shortcuts in the editor and on unrelated controls", async () => {
  mounted = await mountUi(renderNotes("en", twoNotes));
  await key(control("Note content"), "Backspace");
  await key(control("Create new note"), "Delete");
  expect(document.querySelector(".notes-delete-confirm")).toBeNull();
});

it("switches note controls and statistics without changing a draft or dismissing delete confirmation", async () => {
  const notes = [{ id: "a", name: "New note", content: "Notes", createtime: "2026-08-12T03:00:00Z", updatetime: "2026-08-12T04:00:00Z" }];
  const onDraft = vi.fn();
  const panel = (language: Language) => (
    <I18nContext.Provider value={languageContext(language)}>
      <NotesApp initialNotes={notes} onDraft={onDraft} />
    </I18nContext.Provider>
  );
  mounted = await mountUi(panel("en"));
  const editor = control<HTMLTextAreaElement>("Note content");
  await input(editor, "Notes 笔记");
  await click(control("Delete New note"));
  await mounted.render(panel("zh"));
  expect(control("笔记内容")).toBe(editor);
  expect(editor.value).toBe("Notes 笔记");
  expect(control<HTMLInputElement>("笔记标题").value).toBe("New note");
  expect(mounted.host.querySelector(".notes-stats")?.textContent).toContain("字符数：8");
  expect(control("确认删除New note")).toBeDefined();
  expect(onDraft).toHaveBeenCalledOnce();
  await click(control("取消删除New note"));
  await input(control<HTMLInputElement>("搜索笔记"), "missing");
  expect(mounted.host.textContent).toContain("没有匹配的笔记");
  await mounted.render(panel("en"));
  expect(control<HTMLInputElement>("Search notes").value).toBe("missing");
  expect(mounted.host.textContent).toContain("No matching notes");
  expect(mounted.host.querySelector(".notes-stats")?.textContent).toContain("Characters: 8");
});

it("closes through onClose from Escape, the overlay and the explicit button without closing from inside clicks", async () => {
  const onClose = vi.fn();
  mounted = await mountUi(renderNotes("en", twoNotes, { onClose }));

  await click(mounted.host.querySelector<HTMLElement>(".notes-window")!);
  expect(onClose).not.toHaveBeenCalled();

  await key(control("Note content"), "Escape");
  expect(onClose).toHaveBeenCalledTimes(1);

  await click(mounted.host.querySelector<HTMLElement>(".notes-overlay")!);
  expect(onClose).toHaveBeenCalledTimes(2);

  await click(mounted.host.querySelector<HTMLButtonElement>(".notes-close-btn")!);
  expect(onClose).toHaveBeenCalledTimes(3);
});

it("shows a localized read-only marker without writing prompts and keeps read-only switching from focusing the title", async () => {
  mounted = await mountUi(renderNotes("en", twoNotes, { readonly: true }));

  const title = control<HTMLInputElement>("Note title");
  const content = control<HTMLTextAreaElement>("Note content");
  expect(title.readOnly).toBe(true);
  expect(content.readOnly).toBe(true);
  expect(content.hasAttribute("placeholder")).toBe(false);
  expect(mounted.host.querySelectorAll(".notes-readonly-badge")).toHaveLength(1);
  const badge = mounted.host.querySelector(".notes-readonly-badge")?.textContent ?? "";
  expect(badge).toBe("Read only");
  await click(control("Monospaced text"));
  expect(content.classList.contains("is-mono")).toBe(true);
  expect(content.readOnly).toBe(true);
  expect(mounted.host.querySelector(".notes-new-btn")).toBeNull();
  expect(mounted.host.querySelector(".notes-delete-btn")).toBeNull();
  expect(document.activeElement).not.toBe(title);

  const otherNote = mounted.host.querySelector<HTMLButtonElement>(".notes-item-wrap:not(.is-active) .notes-item")!;
  otherNote.focus();
  await click(otherNote);
  expect(control<HTMLInputElement>("Note title").value).toBe("Beta");
  expect(control<HTMLTextAreaElement>("Note content").value).toBe("Beta body");
  expect(document.activeElement).not.toBe(control("Note title"));
});

it("uses a single-page list and editor flow with back and close controls on narrow portrait screens", async () => {
  const onClose = vi.fn();
  mounted = await mountUi(renderNotes("en", twoNotes, { onClose }), { mobile: true });

  expect(mounted.host.querySelector(".notes-window")?.classList.contains("is-mobile-list")).toBe(true);
  expect(mounted.host.querySelector(".notes-sidebar")).not.toBeNull();
  expect(control("Search notes")).toBeDefined();
  expect(mounted.host.querySelectorAll(".notes-sort-row button")).toHaveLength(2);
  expect(mounted.host.querySelector(".notes-editor-column")).toBeNull();
  expect(mounted.host.querySelector(".notes-mobile-bar")).toBeNull();

  await click(mounted.host.querySelector<HTMLButtonElement>(".notes-item")!);
  expect(mounted.host.querySelector(".notes-window")?.classList.contains("is-mobile-editor")).toBe(true);
  expect(mounted.host.querySelector(".notes-sidebar")).toBeNull();
  expect(control("Note content")).toBeDefined();
  expect(control("Back to notes list")).toBeDefined();
  expect(mounted.host.querySelectorAll(".notes-close-btn")).toHaveLength(1);

  await click(control("Back to notes list"));
  expect(mounted.host.querySelector(".notes-window")?.classList.contains("is-mobile-list")).toBe(true);
  expect(mounted.host.querySelector(".notes-sidebar")).not.toBeNull();
  expect(mounted.host.querySelector(".notes-content")).toBeNull();

  await click(control("Create new note"));
  expect(mounted.host.querySelector(".notes-window")?.classList.contains("is-mobile-editor")).toBe(true);
  expect(document.activeElement).toBe(control("Note title"));
  expect(control<HTMLTextAreaElement>("Note content").placeholder).toBe("Start writing…");

  await click(mounted.host.querySelector<HTMLButtonElement>(".notes-mobile-bar .notes-close-btn")!);
  expect(onClose).toHaveBeenCalledOnce();
});

it("keeps the read-only marker visible and focus off the title on the phone editor page", async () => {
  mounted = await mountUi(renderNotes("en", twoNotes, { readonly: true }), { mobile: true });

  expect(mounted.host.querySelectorAll(".notes-readonly-badge")).toHaveLength(1);
  await click(mounted.host.querySelector<HTMLButtonElement>(".notes-item")!);

  expect(mounted.host.querySelector(".notes-sidebar")).toBeNull();
  expect(mounted.host.querySelector(".notes-mobile-bar .notes-readonly-badge")?.textContent).toBe("Read only");
  expect(mounted.host.querySelectorAll(".notes-readonly-badge")).toHaveLength(1);
  expect(control<HTMLInputElement>("Note title").readOnly).toBe(true);
  expect(control<HTMLTextAreaElement>("Note content").readOnly).toBe(true);
  expect(document.activeElement).toBe(control("Back to notes list"));
  expect(document.activeElement).not.toBe(control("Note title"));
  expect(mounted.host.querySelector(".notes-new-btn")).toBeNull();
});

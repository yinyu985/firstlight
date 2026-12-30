// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import type { Language } from "../../shared/language";
import { I18nContext } from "../i18n";
import { click, control, input, mountUi } from "../testing";
import { NotesApp } from "./NotesApp";

let mounted: Awaited<ReturnType<typeof mountUi>> | undefined;
afterEach(async () => {
  await mounted?.unmount();
});

it("switches note controls and statistics without changing a draft or dismissing delete confirmation", async () => {
  const notes = [{ id: "a", name: "New note", content: "Notes", createtime: "2026-08-12T03:00:00Z", updatetime: "2026-08-12T04:00:00Z" }];
  const onDraft = vi.fn();
  const panel = (language: Language) => (
    <I18nContext.Provider value={{ language, t: (en, zh) => (language === "zh" ? zh : en), message: (text) => text, effect: (text) => text }}>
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

import { describe, expect, it } from "vitest";
import { NotesDecryptionError } from "../shared/notesEnvelope";
import { settingsRepairMessage } from "../shared/snapshot";
import { localizeMessage } from "./messageTranslations";

describe("localizeMessage", () => {
  it.each([
    ["Synced", "已同步"],
    ["Saved locally. Waiting to upload", "已保存到本地，等待上传"],
    ["Sync paused. Open Diff to resume.", "同步已暂停，点击「对比」继续"],
    ["Failed to read the complete snapshot (502)", "无法读取完整快照（502）"],
    ["Note updatetime is invalid at index 123", "笔记修改时间无效（索引 123）"],
    ["Notes could not be displayed. Unsaved edits may not have been saved.", "无法显示笔记。最近的更改可能未保存。"]
  ])("translates %s only for Chinese", (text, translated) => {
    expect(localizeMessage("zh", text)).toBe(translated);
    expect(localizeMessage("en", text)).toBe(text);
  });

  it("keeps settings paths intact in repair notices and translates a second notification failure", () => {
    const fields = "foreground.color, dynamicEffectProfiles.silk.speed";
    const repair = settingsRepairMessage("fields", fields.split(", "));
    expect(localizeMessage("zh", `${repair}. Unable to save the notification: Unknown error`)).toBe(
      `已修复不支持的设置项，保留了有效设置（${fields}）。无法保存通知：未知错误`
    );
    expect(localizeMessage("zh", `Some stored settings were invalid and were repaired (${fields})`)).toBe(`已修复部分无效的本地设置（${fields}）`);
    expect(localizeMessage("zh", `${settingsRepairMessage("reset")}. Unable to save the notification: QuotaExceededError`)).toBe(
      "设置已重置为安全的默认值。无法保存通知：QuotaExceededError"
    );
  });

  it("translates nested restore errors while leaving external details untouched", () => {
    const details = "QuotaExceededError: Local only; $&\nhttps://example.test/Synced";
    const failure = `Restore failed: Stored Notes are invalid and were left unchanged: Note content is invalid at index 7. Rollback also failed: ${details}`;
    expect(localizeMessage("en", failure)).toBe(failure);
    expect(localizeMessage("zh", failure)).toBe(`恢复失败：已保存的笔记无效，已原样保留：笔记内容无效（索引 7）。回滚也失败：${details}`);
    expect(localizeMessage("zh", "Interrupted restore rollback failed: Restored bookmarks failed verification. Automatic sync was disabled.")).toBe(
      "中断的恢复操作回滚失败：恢复后的书签未通过校验。已停用自动同步。"
    );
    expect(localizeMessage("zh", "Restore failed and was rolled back: GitHub request failed (429)")).toBe("恢复失败，已回滚：GitHub 请求失败（429）");
    expect(localizeMessage("zh", "Restore did not start: Invalid bookmark tree")).toBe("恢复未开始：书签树无效");
  });

  it("recognizes the migration suffix and combined extension and Online errors", () => {
    const warning = `${new NotesDecryptionError().message} Token migration is incomplete; save the replacement token again to resume.`;
    expect(localizeMessage("zh", warning)).toBe(
      "无法解密笔记。请使用加密时的同一个 Gist Token；文件也可能已损坏。Token 迁移尚未完成，请再次保存新 Token 以继续。"
    );
    expect(localizeMessage("zh", "Unable to save notes; Unknown error")).toBe("无法保存笔记；未知错误");
    expect(localizeMessage("zh", "GitHub request timed out\nUnable to save settings in this browser")).toBe("GitHub 请求超时\n无法在此浏览器中保存设置");
  });

  it("treats request types, parameter kinds and unknown component names as data, not nested messages", () => {
    const value = "Synced; Unknown error\n$&🚀";
    expect(localizeMessage("zh", `Invalid extension request: ${value}`)).toBe(`扩展请求无效：${value}`);
    expect(localizeMessage("zh", `Unsupported parameter kind: ${JSON.stringify(value)}`)).toBe(`不支持的参数类型：${JSON.stringify(value)}`);
    expect(localizeMessage("zh", "Synced could not be displayed. Unsaved edits may not have been saved.")).toBe("无法显示 Synced。最近的更改可能未保存。");
  });

  it.each(["__proto__", "My note: Local only\nSynced", "GitHub request failed (custom)"])("leaves unknown text intact: %s", (text) => {
    expect(localizeMessage("zh", text)).toBe(text);
  });

  it("bounds recursive translation of untrusted nested errors", () => {
    const detail = "Bookmark change was not saved: ".repeat(10000) + "external error";
    expect(localizeMessage("zh", detail)).toMatch(/^书签更改未保存：.*external error$/u);
  });
});

import {
  forwardRef,
  useDeferredValue,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent
} from "react";
import { ArrowLeft, Check, CodeXml, Plus, Search, Trash2, X } from "lucide-react";
import { formatNoteDate, toSyncNote, useNotes } from "./useNotes";
import { sameNote } from "../../shared/noteEdits";
import type { SyncNote } from "../../shared/model";
import { getNoteContentStats } from "./metrics";
import { scrollbarMetrics, type ScrollbarMetrics } from "../scrollbar";
import type { NoteSortMode } from "./types";
import { VirtualItems } from "../VirtualItems";
import { focusableElements } from "../focus";
import { useI18n } from "../i18n";
import "./notes.css";

const MONO_PREFERENCE = "firstlight.notes.monospace";

function useMonospace() {
  const [enabled, setEnabled] = useState(() => {
    try {
      return localStorage.getItem(MONO_PREFERENCE) === "true";
    } catch {
      return false;
    }
  });
  function toggle() {
    setEnabled(!enabled);
    try {
      localStorage.setItem(MONO_PREFERENCE, String(!enabled));
    } catch {
      /* Session-only when storage is unavailable. */
    }
  }
  return { enabled, toggle };
}

const MOBILE_PORTRAIT_QUERY = "(max-width: 600px) and (orientation: portrait)";

function useMobilePortrait(): boolean {
  const [matches, setMatches] = useState(() =>
    typeof window !== "undefined" && typeof window.matchMedia === "function" ? window.matchMedia(MOBILE_PORTRAIT_QUERY).matches : false
  );

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const media = window.matchMedia(MOBILE_PORTRAIT_QUERY);
    const update = () => setMatches(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  return matches;
}

function ReadonlyBadge() {
  const { t } = useI18n();
  return <span className="notes-readonly-badge">{t("Read only", "只读")}</span>;
}

interface NotesSidebarProps {
  notes: {
    id: string;
    title: string;
    timestamp: string;
  }[];
  selectedId: string | null;
  query: string;
  sortMode: NoteSortMode;
  onSortChange: (mode: NoteSortMode) => void;
  activeDeleteNoteId: string | null;
  onQueryChange: (value: string) => void;
  onSelect: (noteId: string) => void;
  onCreate: () => string;
  onStartDelete: (noteId: string) => void;
  onConfirmDelete: (noteId: string) => void;
  onCancelDelete: () => void;
  onClose?: () => void;
  readonly?: boolean;
}

function NotesSidebar({
  notes,
  selectedId,
  query,
  sortMode,
  onSortChange,
  activeDeleteNoteId,
  onQueryChange,
  onSelect,
  onCreate,
  onStartDelete,
  onConfirmDelete,
  onCancelDelete,
  onClose,
  readonly = false
}: NotesSidebarProps) {
  const { t } = useI18n();
  return (
    <aside className="notes-sidebar">
      <header className="notes-sidebar-header">
        <div className="notes-sidebar-title">
          <h2>{t("Notes", "笔记")}</h2>
          {readonly && <ReadonlyBadge />}
          {onClose && (
            <button type="button" className="notes-close-btn" aria-label={t("Close notes", "关闭笔记")} onClick={onClose}>
              <X size={18} strokeWidth={1.7} aria-hidden="true" />
            </button>
          )}
        </div>
        <div className="setting-line notes-sort-row">
          <label>{t("SORT BY", "排序方式")}</label>
          <div className="segmented" role="group" aria-label={t("Sort notes", "笔记排序")}>
            <button
              type="button"
              aria-pressed={sortMode === "updated-desc"}
              className={sortMode === "updated-desc" ? "selected" : ""}
              onClick={() => onSortChange("updated-desc")}
            >
              {t("MODIFIED", "修改时间")}
            </button>
            <button
              type="button"
              aria-pressed={sortMode === "created-desc"}
              className={sortMode === "created-desc" ? "selected" : ""}
              onClick={() => onSortChange("created-desc")}
            >
              {t("CREATED", "创建时间")}
            </button>
          </div>
        </div>
      </header>

      <div className="notes-search-wrap">
        <Search className="notes-search-icon" size={17} strokeWidth={1.7} aria-hidden="true" />
        <input
          className="notes-search"
          aria-label={t("Search notes", "搜索笔记")}
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          placeholder={t("SEARCH NOTES", "搜索笔记")}
          autoComplete="off"
        />
      </div>

      <div className="notes-list" role="list">
        <VirtualItems
          className="notes-list-content"
          items={notes}
          rowHeight={46}
          renderItem={(note) => (
            <div key={note.id} role="listitem" className={`notes-item-wrap ${selectedId === note.id ? "is-active" : ""}`}>
              <button
                type="button"
                className="notes-item"
                aria-current={selectedId === note.id ? true : undefined}
                onClick={() => onSelect(note.id)}
                onKeyDown={(event) => {
                  if (readonly || event.nativeEvent.isComposing || event.defaultPrevented || (event.key !== "Delete" && event.key !== "Backspace")) return;
                  event.preventDefault();
                  if (event.repeat || event.currentTarget.closest("[inert]")) return;
                  if (activeDeleteNoteId === note.id) onConfirmDelete(note.id);
                  else onStartDelete(note.id);
                }}
                onContextMenu={(event) => {
                  event.preventDefault();
                  if (!readonly) onStartDelete(note.id);
                }}
              >
                <span className="notes-item-title">{note.title || t("New note", "新笔记")}</span>
                <span className="notes-item-time">{formatNoteDate(note.timestamp).slice(0, 16)}</span>
              </button>
              {!readonly &&
                (activeDeleteNoteId === note.id ? (
                  <span className="notes-delete-confirm" onClick={(event) => event.stopPropagation()}>
                    <button
                      type="button"
                      className="notes-delete-btn notes-delete-confirm-btn notes-delete-confirm-yes"
                      aria-label={`${t("Confirm delete ", "确认删除")}${note.title || t("new note", "新笔记")}`}
                      onClick={() => onConfirmDelete(note.id)}
                    >
                      <Check size={15} strokeWidth={1.7} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="notes-delete-btn notes-delete-confirm-btn notes-delete-confirm-no"
                      aria-label={`${t("Cancel deleting ", "取消删除")}${note.title || t("new note", "新笔记")}`}
                      onClick={onCancelDelete}
                    >
                      <X size={15} strokeWidth={1.7} aria-hidden="true" />
                    </button>
                  </span>
                ) : (
                  <button
                    type="button"
                    className="notes-delete-btn"
                    aria-label={`${t("Delete ", "删除")}${note.title || t("new note", "新笔记")}`}
                    onClick={(event) => {
                      event.stopPropagation();
                      onStartDelete(note.id);
                    }}
                  >
                    <Trash2 size={15} strokeWidth={1.7} aria-hidden="true" />
                  </button>
                ))}
            </div>
          )}
          empty={
            query.trim() && (
              <div className="notes-list-empty" role="status">
                {t("No matching notes", "没有匹配的笔记")}
              </div>
            )
          }
        />
      </div>

      {!readonly && (
        <button type="button" className="notes-new-btn" onClick={onCreate} aria-label={t("Create new note", "新建笔记")}>
          <Plus size={22} strokeWidth={1.8} aria-hidden="true" />
        </button>
      )}
    </aside>
  );
}

function NotesEmptyState({ hasNotes = false }: { hasNotes?: boolean }) {
  const { t } = useI18n();
  return (
    <section className="notes-editor notes-editor-empty">
      <div className="notes-editor-empty-inner" role="status">
        {hasNotes ? t("Select a note", "请选择笔记") : t("No notes yet", "暂无笔记")}
      </div>
    </section>
  );
}

const NOTES_SCROLLBAR_INSET = 2;
const NOTES_SCROLLBAR_MAX_LENGTH = 20;

interface NotesEditorProps {
  monospace: ReturnType<typeof useMonospace>;
  selectedId: string | null;
  title: string;
  content: string;
  onTitleChange: (value: string) => void;
  onContentChange: (value: string) => void;
  createdAt: string;
  updatedAt: string;
  showMobileBar: boolean;
  onBackToList: () => void;
  onClose?: () => void;
  readonly?: boolean;
}

function NotesEditor({
  monospace,
  selectedId,
  title,
  content,
  onTitleChange,
  onContentChange,
  createdAt,
  updatedAt,
  showMobileBar,
  onBackToList,
  onClose,
  readonly = false
}: NotesEditorProps) {
  const { t } = useI18n();
  const titleInputRef = useRef<HTMLInputElement>(null);
  const backButtonRef = useRef<HTMLButtonElement>(null);
  const contentRef = useRef<HTMLTextAreaElement>(null);
  const scrollbarDragRef = useRef<{ pointerId: number; startY: number; startScrollTop: number } | null>(null);
  const [scrollbar, setScrollbar] = useState<ScrollbarMetrics>({ visible: false, offset: 0, length: NOTES_SCROLLBAR_MAX_LENGTH });
  const measuredContent = useDeferredValue(content);
  const contentStats = useMemo(() => getNoteContentStats(measuredContent), [measuredContent]);

  useEffect(() => {
    if (!selectedId) return;
    if (readonly) {
      if (showMobileBar) backButtonRef.current?.focus();
      return;
    }
    titleInputRef.current?.focus();
  }, [readonly, selectedId, showMobileBar]);

  useLayoutEffect(() => {
    const area = contentRef.current;
    if (!area) return;
    const update = () => setScrollbar(scrollbarMetrics(area, { inset: NOTES_SCROLLBAR_INSET, maxLength: NOTES_SCROLLBAR_MAX_LENGTH }));
    update();
    const observer = new ResizeObserver(update);
    observer.observe(area);
    return () => observer.disconnect();
  }, [selectedId, content, monospace.enabled]);

  const dragScrollbar = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = scrollbarDragRef.current;
    const area = contentRef.current;
    if (!drag || !area || drag.pointerId !== event.pointerId) return;
    const scrollRange = area.scrollHeight - area.clientHeight;
    const trackLength = Math.max(0, area.clientHeight - NOTES_SCROLLBAR_INSET * 2);
    const travel = trackLength - scrollbar.length;
    if (travel > 0) area.scrollTop = drag.startScrollTop + ((event.clientY - drag.startY) / travel) * scrollRange;
  };

  return (
    <div className="notes-editor-column">
      {showMobileBar && (
        <div className="notes-mobile-bar">
          <button ref={backButtonRef} type="button" className="notes-mobile-back" aria-label={t("Back to notes list", "返回笔记列表")} onClick={onBackToList}>
            <ArrowLeft size={18} strokeWidth={1.7} aria-hidden="true" />
          </button>
          <span className="notes-mobile-bar-title">{t("Notes", "笔记")}</span>
          {readonly && <ReadonlyBadge />}
          {onClose && (
            <button type="button" className="notes-close-btn" aria-label={t("Close notes", "关闭笔记")} onClick={onClose}>
              <X size={18} strokeWidth={1.7} aria-hidden="true" />
            </button>
          )}
        </div>
      )}
      {selectedId ? (
        <>
          <section className="notes-editor">
            <div className="notes-title-row">
              <input
                ref={titleInputRef}
                className="notes-title"
                value={title}
                placeholder={t("Untitled", "无标题")}
                onChange={(event) => onTitleChange(event.target.value)}
                aria-label={t("Note title", "笔记标题")}
                readOnly={readonly}
              />
              <button
                type="button"
                className="notes-font"
                aria-pressed={monospace.enabled}
                aria-label={t("Monospaced text", "等宽正文")}
                title={t("Monospaced text", "等宽正文")}
                onClick={monospace.toggle}
              >
                <CodeXml size={17} aria-hidden="true" />
              </button>
            </div>
            <div className="notes-divider" />
            <div className="notes-content-wrap">
              <textarea
                ref={contentRef}
                className={`notes-content${monospace.enabled ? " is-mono" : ""}`}
                value={content}
                placeholder={readonly ? undefined : t("Start writing…", "开始写作…")}
                onChange={(event) => onContentChange(event.target.value)}
                onScroll={(event) =>
                  setScrollbar(scrollbarMetrics(event.currentTarget, { inset: NOTES_SCROLLBAR_INSET, maxLength: NOTES_SCROLLBAR_MAX_LENGTH }))
                }
                aria-label={t("Note content", "笔记内容")}
                readOnly={readonly}
              />
              {scrollbar.visible && (
                <div className="notes-scrollbar" aria-hidden="true">
                  <div
                    className="notes-scrollbar-thumb"
                    style={{ height: scrollbar.length, transform: `translateY(${scrollbar.offset}px)` }}
                    onPointerDown={(event) => {
                      event.preventDefault();
                      event.currentTarget.setPointerCapture(event.pointerId);
                      scrollbarDragRef.current = { pointerId: event.pointerId, startY: event.clientY, startScrollTop: contentRef.current?.scrollTop ?? 0 };
                    }}
                    onPointerMove={dragScrollbar}
                    onPointerUp={(event) => {
                      if (scrollbarDragRef.current?.pointerId === event.pointerId) scrollbarDragRef.current = null;
                      event.currentTarget.releasePointerCapture(event.pointerId);
                    }}
                    onPointerCancel={() => {
                      scrollbarDragRef.current = null;
                    }}
                  />
                </div>
              )}
            </div>
          </section>
          <footer className="notes-statusbar">
            <span className="notes-stats">
              <span>
                {t("Lines: ", "行数：")}
                {contentStats.lines}
              </span>
              <span>
                {t("Characters: ", "字符数：")}
                {contentStats.characters}
              </span>
              <span>
                {t("Size: ", "大小：")}
                {contentStats.size}
              </span>
            </span>
            <span className="notes-meta">
              <span>
                {t("Last edited: ", "上次编辑：")}
                {formatNoteDate(updatedAt)}
              </span>
              <span>
                {t("Created: ", "创建时间：")}
                {formatNoteDate(createdAt)}
              </span>
            </span>
          </footer>
        </>
      ) : (
        <NotesEmptyState hasNotes />
      )}
    </div>
  );
}

interface NotesAppProps {
  initialNotes?: SyncNote[];
  onSave?: (notes: SyncNote[]) => void | Promise<void>;
  onDraft?: (notes: SyncNote[]) => void;
  onClose?: () => void;
  readonly?: boolean;
  externalResetKey?: number;
}

export interface NotesAppHandle {
  pausePersistence: () => void;
  resumePersistence: () => void;
}

export const NotesApp = forwardRef<NotesAppHandle, NotesAppProps>(function NotesApp(
  { initialNotes, onSave, onDraft, onClose, readonly = false, externalResetKey },
  ref
) {
  const { t } = useI18n();
  const {
    notes,
    filteredNotes,
    selectedNote,
    selectedNoteId,
    searchQuery,
    sortMode,
    setSortMode,
    draftTitle,
    draftContent,
    setSearchQuery,
    setDraftTitle,
    setDraftContent,
    createNote,
    selectNote,
    deleteNote,
    pausePersistence,
    resumePersistence,
    isReady,
    hasNotes
  } = useNotes({ initialNotes, onSave, onDraft, externalResetKey });

  useImperativeHandle(ref, () => ({ pausePersistence, resumePersistence }), [pausePersistence, resumePersistence]);

  const windowRef = useRef<HTMLDivElement>(null);
  const [deleteTarget, setDeleteTarget] = useState<SyncNote>();
  const activeDeleteNoteId = deleteTarget?.id ?? null;
  const [mobilePane, setMobilePane] = useState<"list" | "editor">("list");
  const isMobilePortrait = useMobilePortrait();
  const monospace = useMonospace();
  const listScroll = useRef(0);
  const mobileEditor = isMobilePortrait && mobilePane === "editor" && hasNotes;
  const showSidebar = !isMobilePortrait || !mobileEditor;
  const showEditor = !isMobilePortrait || mobileEditor;

  useLayoutEffect(() => {
    const panel = windowRef.current;
    const editor = panel?.querySelector<HTMLElement>(".notes-editor");
    if (!panel || !editor || readonly) return;
    const alignNewButton = () => {
      const borderBottom = Number.parseFloat(getComputedStyle(panel).borderBottomWidth) || 0;
      const inset = `${Math.max(0, panel.getBoundingClientRect().bottom - borderBottom - editor.getBoundingClientRect().bottom)}px`;
      if (panel.style.getPropertyValue("--notes-editor-bottom-inset") !== inset) panel.style.setProperty("--notes-editor-bottom-inset", inset);
    };
    alignNewButton();
    const observer = new ResizeObserver(alignNewButton);
    observer.observe(panel);
    observer.observe(editor);
    return () => observer.disconnect();
  }, [hasNotes, selectedNoteId, readonly, showEditor]);

  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const frame = window.requestAnimationFrame(() => {
      if (windowRef.current && !windowRef.current.contains(document.activeElement)) windowRef.current.focus();
    });
    return () => {
      window.cancelAnimationFrame(frame);
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus();
    };
  }, []);

  const startDeleteNote = (noteId: string) => {
    const displayed = filteredNotes.find((note) => note.id === noteId);
    if (displayed) setDeleteTarget(toSyncNote(displayed));
  };

  const cancelDeleteNote = () => {
    setDeleteTarget(undefined);
  };

  const confirmDeleteNote = (noteId: string) => {
    if (deleteTarget?.id === noteId) deleteNote(deleteTarget);
    cancelDeleteNote();
  };

  const listItems = useMemo(
    () => filteredNotes.map((note) => ({ id: note.id, title: note.title, timestamp: sortMode === "created-desc" ? note.createdAt : note.updatedAt })),
    [filteredNotes, sortMode]
  );

  useLayoutEffect(() => {
    const list = windowRef.current?.querySelector<HTMLElement>(".notes-list");
    if (list && showSidebar) list.scrollTop = listScroll.current;
  }, [showSidebar]);

  const backToMobileList = () => {
    setMobilePane("list");
    window.requestAnimationFrame(() => {
      const panel = windowRef.current;
      if (!panel || panel.querySelector(".notes-editor-column")) return;
      const target =
        panel.querySelector<HTMLElement>(".notes-item-wrap.is-active .notes-item") ??
        panel.querySelector<HTMLElement>(".notes-item") ??
        panel.querySelector<HTMLElement>(".notes-search") ??
        panel;
      target.focus();
    });
  };

  useLayoutEffect(() => {
    if (!deleteTarget) return;
    const live = notes.find((note) => note.id === deleteTarget.id);
    if (!live || !sameNote(deleteTarget, toSyncNote(live)) || !filteredNotes.some((note) => note.id === deleteTarget.id)) {
      setDeleteTarget(undefined);
    }
  }, [deleteTarget, filteredNotes, notes]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || windowRef.current?.closest("[inert]")) return;
      if (event.key === "Escape") {
        if (onClose) {
          event.preventDefault();
          event.stopPropagation();
          onClose();
        }
        return;
      }

      const target = event.target instanceof HTMLElement ? event.target : null;
      const inNotesPanel = Boolean(target && windowRef.current?.contains(target));
      if (!inNotesPanel) return;

      if (event.key === "Tab" && windowRef.current) {
        const focusable = focusableElements(windowRef.current);
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (first && last && event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (first && last && !event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
        return;
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <div
      className="notes-overlay"
      onClick={(event) => {
        event.stopPropagation();
        onClose?.();
      }}
    >
      <div
        id="notes-app"
        className={`notes-window ${mobileEditor ? "is-mobile-editor" : "is-mobile-list"} ${readonly ? "is-readonly" : ""}`}
        ref={windowRef}
        role="dialog"
        aria-modal="true"
        aria-label={t("Notes", "笔记")}
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
        onMouseDown={(event) => {
          if (!activeDeleteNoteId) return;
          const target = event.target as HTMLElement | null;
          if (!target) return;
          if (target.closest(".notes-delete-confirm") || target.closest(".notes-delete-btn")) return;
          cancelDeleteNote();
        }}
      >
        {showSidebar && (
          <NotesSidebar
            notes={listItems}
            selectedId={selectedNoteId}
            query={searchQuery}
            sortMode={sortMode}
            onSortChange={setSortMode}
            onQueryChange={setSearchQuery}
            onSelect={(noteId) => {
              if (activeDeleteNoteId !== null) cancelDeleteNote();
              listScroll.current = windowRef.current?.querySelector(".notes-list")?.scrollTop ?? 0;
              selectNote(noteId);
              setMobilePane("editor");
            }}
            activeDeleteNoteId={activeDeleteNoteId}
            onStartDelete={startDeleteNote}
            onConfirmDelete={confirmDeleteNote}
            onCancelDelete={cancelDeleteNote}
            onCreate={() => {
              if (activeDeleteNoteId !== null) cancelDeleteNote();
              listScroll.current = 0;
              const noteId = createNote();
              setMobilePane("editor");
              return noteId;
            }}
            onClose={onClose}
            readonly={readonly}
          />
        )}

        {showEditor &&
          (hasNotes ? (
            <NotesEditor
              monospace={monospace}
              selectedId={selectedNoteId}
              title={draftTitle}
              content={draftContent}
              onTitleChange={setDraftTitle}
              onContentChange={setDraftContent}
              createdAt={selectedNote?.createdAt ?? ""}
              updatedAt={selectedNote?.updatedAt ?? ""}
              showMobileBar={mobileEditor}
              onBackToList={backToMobileList}
              onClose={onClose}
              readonly={readonly}
            />
          ) : (
            isReady && <NotesEmptyState />
          ))}
      </div>
    </div>
  );
});

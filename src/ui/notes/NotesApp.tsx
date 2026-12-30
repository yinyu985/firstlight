import {
  forwardRef,
  useCallback,
  useDeferredValue,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent
} from "react";
import { Check, Plus, Search, Trash2, X } from "lucide-react";
import { formatNoteDate, useNotes } from "./useNotes";
import type { SyncNote } from "../../shared/model";
import { getNoteContentStats } from "./metrics";
import { scrollbarMetrics, type ScrollbarMetrics } from "../scrollbar";
import type { NoteSortMode } from "./types";
import { VirtualItems } from "../VirtualItems";
import { focusableElements } from "../focus";
import { useI18n } from "../i18n";

interface NotesSidebarProps {
  notes: {
    id: string;
    title: string;
    updatedAt: string;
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
  readonly = false
}: NotesSidebarProps) {
  const { t } = useI18n();
  return (
    <aside className="notes-sidebar">
      <header className="notes-sidebar-header">
        <div className="notes-sidebar-title">
          <h2>{t("Notes", "笔记")}</h2>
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
          rowHeight={39}
          renderItem={(note) => (
            <div key={note.id} role="listitem" className={`notes-item-wrap ${selectedId === note.id ? "is-active" : ""}`}>
              <button
                type="button"
                className="notes-item"
                onClick={() => onSelect(note.id)}
                onContextMenu={(event) => {
                  event.preventDefault();
                  if (!readonly) onStartDelete(note.id);
                }}
              >
                <span className="notes-item-title">{note.title || t("New note", "新笔记")}</span>
                <span className="notes-item-time">{formatNoteDate(note.updatedAt)}</span>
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
  selectedId: string | null;
  title: string;
  content: string;
  onTitleChange: (value: string) => void;
  onContentChange: (value: string) => void;
  createdAt: string;
  updatedAt: string;
  readonly?: boolean;
}

function NotesEditor({ selectedId, title, content, onTitleChange, onContentChange, createdAt, updatedAt, readonly = false }: NotesEditorProps) {
  const { t } = useI18n();
  const titleInputRef = useRef<HTMLInputElement>(null);
  const contentRef = useRef<HTMLTextAreaElement>(null);
  const scrollbarDragRef = useRef<{ pointerId: number; startY: number; startScrollTop: number } | null>(null);
  const [scrollbar, setScrollbar] = useState<ScrollbarMetrics>({ visible: false, offset: 0, length: NOTES_SCROLLBAR_MAX_LENGTH });
  const measuredContent = useDeferredValue(content);
  const contentStats = useMemo(() => getNoteContentStats(measuredContent), [measuredContent]);

  useEffect(() => {
    if (!selectedId) return;
    titleInputRef.current?.focus();
  }, [selectedId]);

  useLayoutEffect(() => {
    const area = contentRef.current;
    if (!area) return;
    const update = () => setScrollbar(scrollbarMetrics(area, { inset: NOTES_SCROLLBAR_INSET, maxLength: NOTES_SCROLLBAR_MAX_LENGTH }));
    update();
    const observer = new ResizeObserver(update);
    observer.observe(area);
    return () => observer.disconnect();
  }, [selectedId, content]);

  const dragScrollbar = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = scrollbarDragRef.current;
    const area = contentRef.current;
    if (!drag || !area || drag.pointerId !== event.pointerId) return;
    const scrollRange = area.scrollHeight - area.clientHeight;
    const trackLength = Math.max(0, area.clientHeight - NOTES_SCROLLBAR_INSET * 2);
    const travel = trackLength - scrollbar.length;
    if (travel > 0) area.scrollTop = drag.startScrollTop + ((event.clientY - drag.startY) / travel) * scrollRange;
  };

  if (!selectedId) return <NotesEmptyState hasNotes />;

  return (
    <div className="notes-editor-column">
      <section className="notes-editor">
        <input
          ref={titleInputRef}
          className="notes-title"
          value={title}
          placeholder={t("Untitled", "无标题")}
          onChange={(event) => onTitleChange(event.target.value)}
          aria-label={t("Note title", "笔记标题")}
          readOnly={readonly}
        />
        <div className="notes-divider" />
        <div className="notes-content-wrap">
          <textarea
            ref={contentRef}
            className="notes-content"
            value={content}
            placeholder={t("Start writing...", "开始写作…")}
            onChange={(event) => onContentChange(event.target.value)}
            onScroll={(event) => setScrollbar(scrollbarMetrics(event.currentTarget, { inset: NOTES_SCROLLBAR_INSET, maxLength: NOTES_SCROLLBAR_MAX_LENGTH }))}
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
    </div>
  );
}

interface NotesAppProps {
  initialNotes?: SyncNote[];
  onSave?: (notes: SyncNote[]) => void | Promise<void>;
  onDraft?: (notes: SyncNote[]) => void;
  readonly?: boolean;
  externalResetKey?: number;
}

export interface NotesAppHandle {
  pausePersistence: () => void;
  resumePersistence: () => void;
}

export const NotesApp = forwardRef<NotesAppHandle, NotesAppProps>(function NotesApp(
  { initialNotes, onSave, onDraft, readonly = false, externalResetKey },
  ref
) {
  const { t } = useI18n();
  const {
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
  const [activeDeleteNoteId, setActiveDeleteNoteId] = useState<string | null>(null);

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
  }, [hasNotes, selectedNoteId, readonly]);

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

  const startDeleteNote = useCallback((noteId: string) => {
    setActiveDeleteNoteId(noteId);
  }, []);

  const cancelDeleteNote = () => {
    setActiveDeleteNoteId(null);
  };

  const confirmDeleteNote = useCallback(
    (noteId: string) => {
      deleteNote(noteId);
      setActiveDeleteNoteId(null);
    },
    [deleteNote]
  );

  const listItems = useMemo(() => filteredNotes.map((note) => ({ id: note.id, title: note.title, updatedAt: note.updatedAt })), [filteredNotes]);

  useEffect(() => {
    if (!activeDeleteNoteId) return;
    if (!filteredNotes.some((note) => note.id === activeDeleteNoteId)) {
      setActiveDeleteNoteId(null);
    }
  }, [activeDeleteNoteId, filteredNotes]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      const isEditable = target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable;
      const inNotesPanel = windowRef.current?.contains(event.target as Node) ?? false;
      if (!inNotesPanel || event.defaultPrevented) return;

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

      if (isEditable) return;

      if (!readonly && (event.key === "Delete" || event.key === "Backspace")) {
        if (!selectedNoteId) return;
        if (activeDeleteNoteId === selectedNoteId) {
          event.preventDefault();
          confirmDeleteNote(selectedNoteId);
          return;
        }
        event.preventDefault();
        startDeleteNote(selectedNoteId);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeDeleteNoteId, confirmDeleteNote, deleteNote, readonly, selectedNoteId, startDeleteNote]);

  return (
    <div className="notes-overlay">
      <div
        id="notes-app"
        className="notes-window"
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
        <NotesSidebar
          notes={listItems}
          selectedId={selectedNoteId}
          query={searchQuery}
          sortMode={sortMode}
          onSortChange={setSortMode}
          onQueryChange={setSearchQuery}
          onSelect={(noteId) => {
            if (activeDeleteNoteId !== null) cancelDeleteNote();
            selectNote(noteId);
          }}
          activeDeleteNoteId={activeDeleteNoteId}
          onStartDelete={startDeleteNote}
          onConfirmDelete={confirmDeleteNote}
          onCancelDelete={cancelDeleteNote}
          onCreate={() => {
            if (activeDeleteNoteId !== null) cancelDeleteNote();
            return createNote();
          }}
          readonly={readonly}
        />

        {hasNotes ? (
          <NotesEditor
            selectedId={selectedNoteId}
            title={draftTitle}
            content={draftContent}
            onTitleChange={setDraftTitle}
            onContentChange={setDraftContent}
            createdAt={selectedNote?.createdAt ?? ""}
            updatedAt={selectedNote?.updatedAt ?? ""}
            readonly={readonly}
          />
        ) : (
          isReady && <NotesEmptyState />
        )}
      </div>
    </div>
  );
});

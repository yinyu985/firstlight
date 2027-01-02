import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { json } from "@codemirror/lang-json";
import { MergeView } from "@codemirror/merge";
import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { X } from "lucide-react";
import type { DiffPayload, ThemeMode } from "../shared/model";
import { downloadSnapshot, prepareDiffDocuments } from "./diffDocuments";
import { scrollbarMetrics, type ScrollbarMetrics } from "./scrollbar";
import { useI18n } from "./i18n";
import { focusableElements } from "./focus";

interface Props {
  diff: DiffPayload;
  themeMode?: ThemeMode;
  busy?: boolean;
  onClose: () => void;
  onUseLeft: () => void;
  onUseRight: () => void;
}

const DIFF_SCROLLBAR_INSET = 2;
const DIFF_SCROLLBAR_MAX_LENGTH = 20;

const diffColors = {
  dark: { text: "#dce7e3", background: "#080d10", muted: "#65746f", gutter: "#0b1216", accent: "#74d8c1", selection: "rgba(116,216,193,.18)" },
  light: { text: "#242825", background: "#f7f8f5", muted: "#626763", gutter: "#eef0ed", accent: "#176854", selection: "rgba(23,104,84,.16)" }
};

function diffTheme(mode: ThemeMode) {
  const colors = diffColors[mode];
  return EditorView.theme(
    {
      "&": { height: "100%", color: colors.text, backgroundColor: colors.background },
      ".cm-scroller": { backgroundColor: colors.background },
      ".cm-content": { caretColor: colors.accent },
      ".cm-line": { padding: "0 9px" },
      ".cm-cursor, .cm-dropCursor": { borderLeftColor: colors.accent },
      ".cm-gutters": { color: colors.muted, backgroundColor: colors.gutter, border: "none" },
      ".cm-activeLine, .cm-activeLineGutter": { backgroundColor: colors.gutter },
      "&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection": { backgroundColor: colors.selection }
    },
    { dark: mode === "dark" }
  );
}

export function DiffView({ diff, themeMode = "dark", busy = false, onClose, onUseLeft, onUseRight }: Props) {
  const { language, t, message } = useI18n();
  const host = useRef<HTMLDivElement>(null);
  const scrollerRef = useRef<HTMLElement | null>(null);
  const dialog = useRef<HTMLElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const [documents, setDocuments] = useState<{ left: string; right: string; summarized: boolean; language: typeof language }>();
  const [generationError, setGenerationError] = useState<Error>();
  const [closing, setClosing] = useState(false);
  const [scrollbar, setScrollbar] = useState<ScrollbarMetrics>({ visible: false, offset: 0, length: DIFF_SCROLLBAR_MAX_LENGTH });
  const scrollbarDragRef = useRef<{ pointerId: number; startY: number; startScrollTop: number } | null>(null);

  useEffect(() => {
    let active = true;
    setDocuments(undefined);
    setGenerationError(undefined);
    prepareDiffDocuments(diff, language)
      .then((next) => {
        if (active) setDocuments({ ...next, language });
      })
      .catch((error: unknown) => {
        if (active) setGenerationError(error instanceof Error ? error : new Error("Unable to prepare comparison"));
      });
    return () => {
      active = false;
    };
  }, [diff, language]);

  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (event.defaultPrevented) return;
        event.preventDefault();
        setClosing(true);
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab" || !dialog.current) return;
      const focusable = focusableElements(dialog.current);
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      previousFocus?.focus();
    };
  }, []);

  useEffect(() => {
    if (!host.current || !documents) return;
    const zh = documents.language === "zh";
    const theme = diffTheme(themeMode);
    const editor = (doc: string, label: string) => ({
      doc,
      extensions: [
        json(),
        EditorView.editable.of(false),
        EditorView.lineWrapping,
        theme,
        EditorView.contentAttributes.of({ "aria-label": label }),
        EditorState.phrases.of(zh ? { "$ unchanged lines": "$ 行未更改" } : {})
      ]
    });
    const view = new MergeView({
      a: editor(documents.left, zh ? "本地快照" : "Local snapshot"),
      b: editor(documents.right, zh ? "远程快照" : "Remote snapshot"),
      parent: host.current,
      collapseUnchanged: { margin: 3, minSize: 8 }
    });
    const scroller = host.current.querySelector<HTMLElement>(".cm-mergeView");
    scrollerRef.current = scroller;
    let observer: ResizeObserver | undefined;
    if (scroller) {
      const update = () => setScrollbar(scrollbarMetrics(scroller, { inset: DIFF_SCROLLBAR_INSET, maxLength: DIFF_SCROLLBAR_MAX_LENGTH }));
      update();
      scroller.addEventListener("scroll", update, { passive: true });
      observer = new ResizeObserver(update);
      observer.observe(scroller);
      observer.observe(scroller.firstElementChild ?? scroller);
    }
    return () => {
      observer?.disconnect();
      view.destroy();
      scrollerRef.current = null;
    };
  }, [documents, themeMode]);

  const dragScrollbar = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = scrollbarDragRef.current;
    const area = scrollerRef.current;
    if (!drag || !area || drag.pointerId !== event.pointerId) return;
    const scrollRange = area.scrollHeight - area.clientHeight;
    const trackLength = Math.max(0, area.clientHeight - DIFF_SCROLLBAR_INSET * 2);
    const travel = trackLength - scrollbar.length;
    if (travel > 0) area.scrollTop = drag.startScrollTop + ((event.clientY - drag.startY) / travel) * scrollRange;
  };

  const dismiss = (action: () => void) => {
    setClosing(true);
    action();
  };

  if (generationError) throw generationError;
  if (closing) return null;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label={t("Snapshot comparison", "快照对比")}>
      <section className="diff-dialog" ref={dialog}>
        <header className="diff-header">
          <h2>{t("SNAPSHOT DIFF", "快照对比")}</h2>
          <a className="diff-gist-link" href={`https://gist.github.com/${encodeURIComponent(diff.gistId)}`} target="_blank" rel="noopener noreferrer">
            {t("OPEN GIST ↗", "打开 Gist ↗")}
          </a>
          <button ref={closeRef} className="icon-button" onClick={() => dismiss(onClose)} aria-label={t("Close", "关闭")}>
            <X size={20} />
          </button>
        </header>
        <div className="diff-labels">
          <span>{t("LOCAL CURRENT", "本地当前版本")}</span>
          <span>{t("GIST REMOTE", "Gist 远程版本")}</span>
        </div>
        {documents?.summarized && (
          <p className="diff-summary-notice" role="status">
            {message("Large snapshot — summary preview. Download originals to review the full changes.")}
          </p>
        )}
        <div className="merge-frame">
          <div className="merge-host" ref={host}>
            {!documents && (
              <div className="loading" role="status">
                {message("GENERATING LOCAL DIFF…")}
              </div>
            )}
          </div>
          {scrollbar.visible && (
            <div className="diff-scrollbar" aria-hidden="true">
              <div
                className="diff-scrollbar-thumb"
                style={{ height: scrollbar.length, transform: `translateY(${scrollbar.offset}px)` }}
                onPointerDown={(event) => {
                  event.preventDefault();
                  event.currentTarget.setPointerCapture(event.pointerId);
                  scrollbarDragRef.current = { pointerId: event.pointerId, startY: event.clientY, startScrollTop: scrollerRef.current?.scrollTop ?? 0 };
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
        <footer className="diff-actions">
          {documents?.summarized && (
            <>
              <button className="button secondary" onClick={() => downloadSnapshot(diff.left, "firstlight-local.json")}>
                {t("DOWNLOAD LOCAL", "下载本地版本")}
              </button>
              <button className="button secondary" onClick={() => downloadSnapshot(diff.right, "firstlight-remote.json")}>
                {t("DOWNLOAD REMOTE", "下载远程版本")}
              </button>
            </>
          )}
          <button className="button secondary" disabled={busy} onClick={() => dismiss(onUseLeft)}>
            {t("Replace remote with local", "用本机覆盖远端")}
          </button>
          <button className="button secondary" disabled={busy} onClick={() => dismiss(onUseRight)}>
            {t("Replace local with remote", "用远端覆盖本机")}
          </button>
        </footer>
      </section>
    </div>
  );
}

export default DiffView;

import { useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import type { BookmarkItem, Background } from "../shared/model";
import { canOpenBookmark } from "../shared/url";
import { countBookmarkUrls as countUrls, getBookmarkTitle } from "./bookmarks";
import { localThemeVariables, useLocalPanelTheme } from "./panelTheme";
import { useI18n } from "./i18n";
import { VirtualItems } from "./VirtualItems";

interface FolderListProps {
  nodes: BookmarkItem[];
  onOpen: (item: BookmarkItem) => void;
  showDetails: boolean;
  rowHeight: number;
}

function FolderList({ nodes, onOpen, showDetails, rowHeight }: FolderListProps) {
  const { language, t } = useI18n();
  const [expanded, setExpanded] = useState<Set<BookmarkItem>>(() => new Set());
  const hostRef = useRef<HTMLDivElement>(null);
  const visible = useMemo(() => {
    const rows: Array<{ item: BookmarkItem; depth: number; parent: number }> = [];
    const walk = (items: BookmarkItem[], depth: number, parent = -1) => {
      for (const item of items) {
        const index = rows.push({ item, depth, parent }) - 1;
        if (expanded.has(item)) walk(item.children ?? [], depth + 1, index);
      }
    };
    walk(nodes, 0);
    return rows;
  }, [nodes, expanded]);
  return (
    <VirtualItems
      className="folder-list"
      hostRef={hostRef}
      items={visible}
      isFocusable={({ item }) => item.children !== undefined || (item.url !== undefined && canOpenBookmark(item.url))}
      rowHeight={rowHeight}
      empty={<div className="folder-empty">{t("EMPTY", "空文件夹")}</div>}
      renderItem={({ item, depth, parent }, index) => {
        const isFolder = item.children !== undefined;
        const isExpanded = expanded.has(item);
        return (
          <div
            className={`folder-entry ${isExpanded ? "is-expanded" : ""}`}
            key={`${item.title}-${index}`}
            style={depth ? { marginLeft: `min(${Math.min(depth, 12) * 9}px, 30%)`, borderLeft: "1px solid var(--folder-border)" } : undefined}
          >
            <button
              className={`folder-row ${isFolder ? "is-folder" : ""}`}
              data-item-index={index}
              title={getBookmarkTitle(item, language)}
              onKeyDown={(event) => {
                if (event.key === "ArrowRight" && isFolder && !isExpanded) {
                  event.preventDefault();
                  event.currentTarget.click();
                }
                if (event.key !== "ArrowLeft" && event.key !== "Escape") return;
                const ancestor = isExpanded ? index : parent;
                if (ancestor < 0 && event.key === "Escape") return;
                event.preventDefault();
                if (ancestor < 0) {
                  const root = event.currentTarget.closest(".bookmark-cell-wrap")?.querySelector<HTMLButtonElement>(".bookmark-cell");
                  root?.focus();
                  root?.click();
                  return;
                }
                setExpanded((current) => {
                  const next = new Set(current);
                  next.delete(visible[ancestor].item);
                  return next;
                });
                hostRef.current?.querySelector<HTMLButtonElement>(`[data-item-index="${ancestor}"]`)?.focus();
              }}
              disabled={!isFolder && item.url !== undefined && !canOpenBookmark(item.url)}
              aria-expanded={isFolder ? isExpanded : undefined}
              onClick={() => {
                if (isFolder) {
                  setExpanded((current) => {
                    const next = new Set(current);
                    if (next.has(item)) next.delete(item);
                    else next.add(item);
                    return next;
                  });
                } else onOpen(item);
              }}
            >
              <span className="folder-row-content">
                {isFolder && (
                  <span className="row-mark" aria-hidden="true">
                    {isExpanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                  </span>
                )}
                <span className="row-title">{getBookmarkTitle(item, language)}</span>
                {isFolder && showDetails && <span className="row-count">{countUrls(item.children ?? [])}</span>}
              </span>
            </button>
          </div>
        );
      }}
    />
  );
}

const FOLDER_SCROLLBAR_INSET = 2;
const FOLDER_SCROLLBAR_MAX_LENGTH = 20;

interface FolderScrollbarState {
  visible: boolean;
  offset: number;
  length: number;
}

function folderScrollbarState(element: HTMLDivElement): FolderScrollbarState {
  const scrollRange = element.scrollHeight - element.clientHeight;
  const trackLength = Math.max(0, element.clientHeight - FOLDER_SCROLLBAR_INSET * 2);
  const length = Math.min(FOLDER_SCROLLBAR_MAX_LENGTH, trackLength);
  const travel = Math.max(0, trackLength - length);
  return {
    visible: scrollRange > 1 && length > 0,
    offset: scrollRange > 0 ? (element.scrollTop / scrollRange) * travel : 0,
    length
  };
}

export function FolderPopover({
  nodes,
  onOpen,
  background,
  foreground,
  showDetails,
  rowHeight
}: FolderListProps & { background: Background; foreground: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const scrollbarDragRef = useRef<{ pointerId: number; startY: number; startScrollTop: number } | null>(null);
  const [maxHeight, setMaxHeight] = useState(240);
  const [above, setAbove] = useState(false);
  const [shiftX, setShiftX] = useState(0);
  const [scrollbar, setScrollbar] = useState<FolderScrollbarState>({ visible: false, offset: 0, length: FOLDER_SCROLLBAR_MAX_LENGTH });
  const theme = useLocalPanelTheme(ref, background, foreground);
  useLayoutEffect(() => {
    const fit = () => {
      if (!ref.current) return;
      const anchor = ref.current.parentElement?.getBoundingClientRect();
      if (!anchor) return;
      const belowSpace = Math.max(1, window.innerHeight - anchor.bottom - 14);
      const aboveSpace = Math.max(1, anchor.top - 14);
      const upwards = belowSpace < 160 && aboveSpace > belowSpace;
      setAbove(upwards);
      setMaxHeight(Math.max(1, Math.min(window.innerHeight - 28, upwards ? aboveSpace : belowSpace)));
      setShiftX(Math.min(0, window.innerWidth - anchor.right - 14) + Math.max(0, 14 - anchor.left));
    };
    fit();
    const observer = new ResizeObserver(fit);
    const anchor = ref.current?.parentElement;
    if (anchor) observer.observe(anchor);
    window.addEventListener("resize", fit);
    document.addEventListener("scroll", fit, true);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", fit);
      document.removeEventListener("scroll", fit, true);
    };
  }, []);
  useLayoutEffect(() => {
    const scrollArea = scrollRef.current;
    if (!scrollArea) return;
    const update = () => setScrollbar(folderScrollbarState(scrollArea));
    update();
    const observer = new ResizeObserver(update);
    observer.observe(scrollArea);
    if (scrollArea.firstElementChild) observer.observe(scrollArea.firstElementChild);
    return () => observer.disconnect();
  }, [maxHeight, nodes]);

  const dragScrollbar = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = scrollbarDragRef.current;
    const scrollArea = scrollRef.current;
    if (!drag || !scrollArea || drag.pointerId !== event.pointerId) return;
    const scrollRange = scrollArea.scrollHeight - scrollArea.clientHeight;
    const trackLength = Math.max(0, scrollArea.clientHeight - FOLDER_SCROLLBAR_INSET * 2);
    const travel = trackLength - scrollbar.length;
    if (travel > 0) scrollArea.scrollTop = drag.startScrollTop + ((event.clientY - drag.startY) / travel) * scrollRange;
  };

  return (
    <div
      className="folder-popover"
      data-placement={above ? "top" : "bottom"}
      ref={ref}
      style={{
        maxHeight,
        left: shiftX,
        ...localThemeVariables(theme)
      }}
    >
      <div className="folder-scroll-area" ref={scrollRef} onScroll={(event) => setScrollbar(folderScrollbarState(event.currentTarget))}>
        <div className="folder-scroll-content">
          <FolderList nodes={nodes} rowHeight={rowHeight} onOpen={onOpen} showDetails={showDetails} />
        </div>
      </div>
      {scrollbar.visible && (
        <div className="folder-scrollbar" aria-hidden="true">
          <div
            className="folder-scrollbar-thumb"
            style={{ height: scrollbar.length, transform: `translateY(${scrollbar.offset}px)` }}
            onPointerDown={(event) => {
              event.preventDefault();
              event.currentTarget.setPointerCapture(event.pointerId);
              scrollbarDragRef.current = { pointerId: event.pointerId, startY: event.clientY, startScrollTop: scrollRef.current?.scrollTop ?? 0 };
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
  );
}

import { useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Search, X } from "lucide-react";
import type { BookmarkItem, SyncedSettings } from "../shared/model";
import { canOpenBookmark } from "../shared/url";
import { type BookmarkIndexEntry, getBookmarkTitle, searchBookmarkIndex } from "./bookmarks";
import { searchFrame, type ContentFrame } from "./homeLayout";
import { useI18n } from "./i18n";
import { localThemeVariables, useLocalPanelTheme } from "./panelTheme";

interface Props {
  index: BookmarkIndexEntry[];
  settings: SyncedSettings;
  gridWidth: number;
  viewport: number;
  bounds?: ContentFrame;
  blocked: boolean;
  onStart: () => void;
  onOpen: (item: BookmarkItem) => void;
}

export function BookmarkSearch({ index, settings, gridWidth, viewport, bounds, blocked, onStart, onOpen }: Props) {
  const { t, language } = useI18n();
  const { searchPosition, searchIcon, searchText } = settings.features;
  const align = searchText === "hidden" ? searchPosition : searchText;
  const shell = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const visible = open && !blocked && Boolean(query.trim());
  const deferred = useDeferredValue(query);
  const { results, truncated } = useMemo(() => searchBookmarkIndex(index, deferred), [index, deferred]);
  const theme = useLocalPanelTheme(panel, settings.background, settings.foreground.color, visible);
  const frame = searchFrame(gridWidth, viewport, settings.foreground.fontSize, searchPosition, bounds);

  // Enter opens the first match. Reset when the new results actually replace the old ones.
  useLayoutEffect(() => {
    if (panel.current) panel.current.scrollTop = 0;
  }, [deferred]);

  useEffect(() => {
    if (blocked) return;
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !shell.current?.contains(event.target)) setOpen(false);
    };
    const shortcut = (event: globalThis.KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.key !== "/" || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.target instanceof HTMLElement && (event.target.isContentEditable || event.target.closest("input, textarea, select, [role=dialog]"))) return;
      event.preventDefault();
      input.current?.focus();
      input.current?.select();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", shortcut);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", shortcut);
    };
  }, [blocked]);

  // Results never participate in centering. Limit them to the space below the
  // field, including when a phone keyboard reduces the visible viewport.
  useLayoutEffect(() => {
    const node = panel.current;
    if (!visible || !node) return;
    const visual = window.visualViewport;
    const fit = () => {
      const bottom = visual ? visual.height + visual.offsetTop : window.innerHeight;
      const room = bottom - node.getBoundingClientRect().top;
      const height = Math.max(44, Math.min(390, room - (room > 160 ? 64 : 12)));
      if (node.style.maxHeight !== `${height}px`) node.style.maxHeight = `${height}px`;
    };
    fit();
    window.addEventListener("resize", fit);
    visual?.addEventListener("resize", fit);
    visual?.addEventListener("scroll", fit);
    document.addEventListener("scroll", fit, true);
    return () => {
      window.removeEventListener("resize", fit);
      visual?.removeEventListener("resize", fit);
      visual?.removeEventListener("scroll", fit);
      document.removeEventListener("scroll", fit, true);
    };
  }, [visible, frame.width]);

  function navigate(event: KeyboardEvent<HTMLDivElement>) {
    if (event.nativeEvent.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === "Escape" && visible) {
      event.preventDefault();
      input.current?.focus();
      setOpen(false);
      return;
    }
    if (!query.trim() || !["ArrowDown", "ArrowUp", "Enter"].includes(event.key)) return;
    if (!visible) {
      setOpen(true);
      return;
    }
    if (query !== deferred) return;
    const rows = Array.from(panel.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? []);
    if (event.key === "Enter") {
      if (event.target === input.current) rows[0]?.click();
      return;
    }
    event.preventDefault();
    const current = rows.indexOf(document.activeElement as HTMLButtonElement);
    const next = event.key === "ArrowDown" ? current + 1 : current < 0 ? rows.length - 1 : current - 1;
    (rows[next] ?? input.current)?.focus();
  }

  return (
    <div
      className="search-shell"
      ref={shell}
      style={frame}
      onKeyDown={navigate}
      onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <div className={`search-box search-text-${align}`}>
        {searchIcon && (
          <label className="search-prefix" htmlFor="bookmark-query">
            <Search size={19} strokeWidth={1.8} aria-hidden="true" />
          </label>
        )}
        <input
          id="bookmark-query"
          ref={input}
          value={query}
          aria-keyshortcuts="/"
          aria-controls={visible ? "bookmark-results" : undefined}
          onFocus={() => {
            onStart();
            setOpen(true);
          }}
          onClick={() => setOpen(true)}
          onChange={(event) => {
            setQuery(event.target.value);
            setOpen(true);
            onStart();
          }}
          placeholder={searchText === "hidden" ? "" : t("SEARCH BOOKMARKS", "搜索书签")}
          aria-label={t("Search bookmarks", "搜索书签")}
          autoComplete="off"
          spellCheck={false}
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery("");
              input.current?.focus();
            }}
            aria-label={t("Clear search", "清空搜索")}
          >
            <X size={16} aria-hidden="true" />
          </button>
        )}
      </div>
      {visible && (
        <div
          id="bookmark-results"
          ref={panel}
          className={`search-results search-text-${align}`}
          aria-busy={query !== deferred}
          style={localThemeVariables(theme)}
        >
          {results.length ? (
            results.map((result, i) => {
              const title = getBookmarkTitle(result.item, language);
              return (
                <button
                  key={i}
                  className="search-row"
                  title={`${result.path} / ${title}`}
                  aria-label={`${title} — ${result.path}`}
                  disabled={query !== deferred || !canOpenBookmark(result.item.url)}
                  onClick={() => onOpen(result.item)}
                >
                  <span>{title}</span>
                </button>
              );
            })
          ) : (
            <div className="empty" role="status">
              {t("NO RESULTS", "没有匹配的书签")}
            </div>
          )}
          {truncated && (
            <div className="empty" role="status">
              {t("FIRST 80 MATCHES — REFINE YOUR SEARCH", "仅显示前 80 条结果，请缩小搜索范围")}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

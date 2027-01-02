import type { BookmarkItem, ClockPosition } from "../shared/model";

// Keep the first screen readable without scanning the whole library on resize.
function prefersSingleColumn(items: BookmarkItem[], width: number, fontSize: number) {
  const sample = items.slice(0, 12);
  const long = sample.filter(({ title }) => {
    let units = 0;
    for (const char of title) {
      units += char.charCodeAt(0) < 128 ? 0.62 : 1;
      if (units * fontSize > width - 36) return true;
    }
    return false;
  });
  return long.length > sample.length / 2;
}

export function fitGrid(requested: number, viewport: number, items: BookmarkItem[], fontSize: number) {
  const mobile = viewport <= 600;
  const available = mobile ? viewport - 32 : viewport * 0.8;
  const gap = 1;
  const capacity = mobile ? 2 : Math.floor((available + gap) / (170 + gap));
  let columns = Math.max(1, Math.min(requested, capacity, items.length || requested));
  const half = (available - gap) / 2;
  if (mobile && columns === 2 && (half < Math.max(142, fontSize * 9) || prefersSingleColumn(items, half, fontSize))) columns = 1;
  const columnWidth = Math.min(mobile && columns === 1 ? 360 : 210, (available + gap) / columns - gap);
  return { columns, columnWidth, gap, width: columns * (columnWidth + gap) - gap };
}

export interface ContentFrame {
  left: number;
  width: number;
}

/** Clamp the whole search control, not the input and results separately. */
export function searchFrame(gridWidth: number, viewport: number, fontSize: number, position: ClockPosition, content?: ContentFrame) {
  const bounds = content ?? { left: 0, width: gridWidth };
  const limit = viewport - 32;
  const width = Math.min(limit, Math.max(268, fontSize * 11 + 76, bounds.width / 2));
  const anchor = position === "right" ? 1 : position === "center" ? 0.5 : 0;
  const left = bounds.left + (bounds.width - width) * anchor;
  const inset = (gridWidth - Math.max(width, gridWidth)) / 2;
  return { width, marginLeft: Math.max(inset, Math.min(left, gridWidth - width - inset)) };
}

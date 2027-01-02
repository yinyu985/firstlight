import { expect, it } from "vitest";
import { fitGrid, searchFrame } from "./homeLayout";

const short = Array.from({ length: 12 }, (_, i) => ({ title: `Link ${i}` }));

it("centers only occupied columns and still caps desktop grids at 80%", () => {
  expect(fitGrid(8, 1280, short.slice(0, 2), 14)).toMatchObject({ columns: 2, width: 421 });
  const dense = fitGrid(8, 1280, short, 14);
  expect(dense.columns).toBe(5);
  expect(dense.width).toBeLessThanOrEqual(1024);
  expect(dense.columnWidth).toBeGreaterThanOrEqual(170);
});

it("gives long labels or large type a full phone row without making outliers dominate", () => {
  const long = { title: "一个比普通书签长很多的中文标题" };
  expect(fitGrid(4, 390, short, 14).columns).toBe(2);
  expect(fitGrid(4, 390, [long, ...short], 14).columns).toBe(2);
  expect(fitGrid(4, 390, [long, long, short[0]], 14).columns).toBe(1);
  expect(fitGrid(4, 390, short, 24).columns).toBe(1);
});

it("keeps a minimum-size field centered over a single column and within the viewport", () => {
  for (const position of ["left", "center", "right"] as const) {
    const frame = searchFrame(210, 1280, 14, position);
    expect(frame.width).toBeGreaterThan(210);
    expect(frame.width / 2 + frame.marginLeft).toBe(105);
    expect(searchFrame(288, 320, 24, position)).toEqual({ width: 288, marginLeft: 0 });
  }
  expect(searchFrame(843, 1280, 14, "right", { left: 22, width: 760 })).toEqual({ width: 380, marginLeft: 402 });
});

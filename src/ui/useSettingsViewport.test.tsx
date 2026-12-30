// @vitest-environment jsdom
import { act, useRef } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { mountUi } from "./testing";
import { useSettingsViewport } from "./useSettingsViewport";

function Drawer({ open }: { open: boolean }) {
  const ref = useRef<HTMLElement>(null);
  useSettingsViewport(ref, open);
  return (
    <aside ref={ref}>
      <div className="drawer-content">
        <div className="token-row">
          <input />
          <button>Save</button>
        </div>
      </div>
    </aside>
  );
}

let mounted: Awaited<ReturnType<typeof mountUi>> | undefined;
afterEach(async () => {
  await mounted?.unmount();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it("tracks a panned keyboard, scrolls the focused row only, and leaves manual zoom alone", async () => {
  vi.useFakeTimers();
  mounted = await mountUi(<Drawer open={false} />);
  const viewport = Object.assign(new EventTarget(), { height: 852, offsetTop: 0, scale: 1 });
  const mobile = Object.assign(new EventTarget(), { matches: true });
  vi.stubGlobal("visualViewport", viewport);
  vi.stubGlobal("matchMedia", () => mobile);
  const drawer = mounted.host.querySelector("aside")!;
  const scroller = drawer.querySelector<HTMLElement>(".drawer-content")!;
  const row = drawer.querySelector<HTMLElement>(".token-row")!;
  vi.spyOn(scroller, "getBoundingClientRect").mockImplementation(() => new DOMRect(33, viewport.offsetTop + 58, 360, viewport.height - 58));
  vi.spyOn(row, "getBoundingClientRect").mockImplementation(() => new DOMRect(50, viewport.offsetTop + 650 - scroller.scrollTop, 326, 44));
  await mounted.render(<Drawer open />);
  const frame = async () => act(async () => vi.advanceTimersToNextFrame());
  viewport.height = 360;
  viewport.offsetTop = 72;
  viewport.dispatchEvent(new Event("resize"));
  viewport.dispatchEvent(new Event("scroll"));
  await frame();
  expect(drawer.style.getPropertyValue("--drawer-top")).toBe("72px");
  expect(drawer.style.getPropertyValue("--drawer-height")).toBe("360px");
  expect(scroller.scrollTop).toBe(0);
  const input = drawer.querySelector("input")!;
  input.focus();
  await frame();
  expect(row.getBoundingClientRect().bottom).toBe(72 + 360 - 12);
  scroller.scrollTop = 648;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  await frame();
  expect(row.getBoundingClientRect().top).toBe(72 + 58 + 12);
  viewport.scale = 1.5;
  viewport.dispatchEvent(new Event("resize"));
  await frame();
  expect(drawer.style.getPropertyValue("--drawer-height")).toBe("");
  viewport.scale = 1;
  viewport.dispatchEvent(new Event("resize"));
  await mounted.render(<Drawer open={false} />);
  await frame();
  expect(drawer.style.getPropertyValue("--drawer-top")).toBe("");
});

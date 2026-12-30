import { useLayoutEffect, type RefObject } from "react";

/** iOS shrinks and pans the visual viewport, not the layout viewport, for the keyboard. */
export function useSettingsViewport(ref: RefObject<HTMLElement | null>, open: boolean) {
  useLayoutEffect(() => {
    const drawer = ref.current;
    const viewport = window.visualViewport;
    if (!open || !drawer || !viewport) return;
    const mobile = window.matchMedia("(max-width: 600px), (pointer: coarse)");
    const content = drawer.querySelector<HTMLElement>(".drawer-content");
    const row = drawer.querySelector<HTMLElement>(".token-row");
    let frame: number | undefined;
    const reset = () => {
      drawer.style.removeProperty("--drawer-top");
      drawer.style.removeProperty("--drawer-height");
    };
    const update = () => {
      frame = undefined;
      if (!mobile.matches || Math.abs(viewport.scale - 1) > 0.01 || viewport.height <= 0) {
        reset();
        return;
      }
      drawer.style.setProperty("--drawer-top", `${Math.max(0, viewport.offsetTop)}px`);
      drawer.style.setProperty("--drawer-height", `${viewport.height}px`);
      if (!content || !row || !row.contains(document.activeElement)) return;
      // Scroll only the drawer, never the page or the input's horizontal caret.
      const bounds = content.getBoundingClientRect();
      const controls = row.getBoundingClientRect();
      const gap = Math.min(12, Math.max(0, (bounds.height - controls.height) / 2));
      if (controls.bottom > bounds.bottom - gap) content.scrollTop += controls.bottom - bounds.bottom + gap;
      else if (controls.top < bounds.top + gap) content.scrollTop += controls.top - bounds.top - gap;
    };
    const schedule = () => {
      frame ??= window.requestAnimationFrame(update);
    };
    update();
    viewport.addEventListener("resize", schedule);
    viewport.addEventListener("scroll", schedule);
    mobile.addEventListener("change", schedule);
    row?.addEventListener("focusin", schedule);
    row?.addEventListener("input", schedule);
    return () => {
      if (frame !== undefined) window.cancelAnimationFrame(frame);
      viewport.removeEventListener("resize", schedule);
      viewport.removeEventListener("scroll", schedule);
      mobile.removeEventListener("change", schedule);
      row?.removeEventListener("focusin", schedule);
      row?.removeEventListener("input", schedule);
      reset();
    };
  }, [open, ref]);
}

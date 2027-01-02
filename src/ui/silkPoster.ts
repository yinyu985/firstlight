const KEY = "firstlight.online.silk-poster.v1";

export function clearSilkPoster() {
  const root = document.documentElement;
  if (root.hasAttribute("data-silk-poster")) {
    delete root.dataset.silkPoster;
    root.style.removeProperty("background-image");
    root.style.removeProperty("background-size");
    root.style.removeProperty("background-position");
  }
  for (const scope of ["localStorage", "sessionStorage"] as const) {
    try {
      window[scope].removeItem(KEY);
    } catch {
      // Storage may be disabled in a private window.
    }
  }
}

/** Copy only the shader's first draw, before WebGL discards its drawing buffer.
 * No DOM, bookmark labels, clock or other page pixels are part of this canvas. */
export function saveSilkPoster(canvas: HTMLCanvasElement, signature: string, remember: boolean) {
  try {
    const storage = remember ? localStorage : sessionStorage;
    const current = storage.getItem(KEY);
    if (document.documentElement.dataset.silkPoster === signature && current && JSON.parse(current).signature === signature) return;
    const preview = document.createElement("canvas");
    // Preserve the weave's proportions, including portrait phone previews.
    const ratio = 400 / Math.max(canvas.width, canvas.height);
    preview.width = Math.max(1, Math.round(canvas.width * ratio));
    preview.height = Math.max(1, Math.round(canvas.height * ratio));
    const context = preview.getContext("2d", { alpha: false });
    if (!context) return;
    context.drawImage(canvas, 0, 0, preview.width, preview.height);
    const image = preview.toDataURL("image/jpeg", 0.7);
    if (!image.startsWith("data:image/jpeg;") || image.length > 127000) return;
    storage.setItem(KEY, JSON.stringify({ signature, image }));
  } catch {
    // A failed preview must not interrupt the live renderer or displace bookmarks.
  }
}

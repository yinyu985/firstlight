// Parser-blocking on purpose: the saved texture must precede the first CSS paint.
// This runs before React and never opens the Gist cache or reads credentials.
(() => {
  try {
    const root = globalThis.document.documentElement;
    const tintKey = "firstlight.online.edge-color.v1";
    const tint = globalThis.sessionStorage.getItem(tintKey) ?? globalThis.localStorage.getItem(tintKey);
    if (tint && /^#[0-9a-f]{6}$/i.test(tint)) {
      root.style.setProperty("--page-color", tint);
      globalThis.document.querySelector('meta[name="theme-color"]')?.setAttribute("content", tint);
    }
    if (globalThis.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const key = "firstlight.online.silk-poster.v1";
    const raw = globalThis.sessionStorage.getItem(key) ?? globalThis.localStorage.getItem(key);
    if (!raw || raw.length > 128000) return;
    const { image, signature } = JSON.parse(raw);
    if (
      typeof signature !== "string" ||
      !signature.startsWith("satin2:") ||
      typeof image !== "string" ||
      !/^data:image\/jpeg;base64,[a-zA-Z0-9+/]+={0,2}$/.test(image)
    )
      return;
    root.style.backgroundImage = `url("${image}")`;
    root.style.backgroundSize = "cover";
    root.style.backgroundPosition = "center";
    root.dataset.silkPoster = signature;
  } catch {
    // Blocked storage or a corrupt preview must never block the homepage.
  }
})();

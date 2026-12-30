// Parser-blocking on purpose: the saved texture must precede the first CSS paint.
// This runs before React and never opens the Gist cache or reads credentials.
(() => {
  try {
    if (globalThis.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const key = "firstlight.online.silk-poster.v1";
    const raw = globalThis.sessionStorage.getItem(key) ?? globalThis.localStorage.getItem(key);
    if (!raw || raw.length > 128000) return;
    const { image, signature } = JSON.parse(raw);
    if (typeof signature !== "string" || typeof image !== "string" || !/^data:image\/jpeg;base64,[a-zA-Z0-9+/]+={0,2}$/.test(image)) return;
    const root = globalThis.document.documentElement;
    root.style.backgroundImage = `url("${image}")`;
    root.style.backgroundSize = "100% 100%";
    root.dataset.silkPoster = signature;
  } catch {
    // Blocked storage or a corrupt preview must never block the homepage.
  }
})();

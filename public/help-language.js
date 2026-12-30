// Select the article before the body is parsed. These pages never read or write app settings.
(() => {
  const { document, history, location, navigator, URL } = globalThis;
  const root = document.documentElement;
  const url = new URL(location.href);
  const requested = url.searchParams.get("lang");
  const chinese = requested === "zh" || (requested !== "en" && /^zh(?:-|$)/i.test(navigator.language));
  root.lang = chinese ? "zh-CN" : "en";

  document.addEventListener("DOMContentLoaded", () => {
    const buttons = document.querySelectorAll(".language button");
    function updatePage() {
      document.title = document.querySelector(`article[lang="${root.lang}"] h1`).textContent;
      for (const button of buttons) button.setAttribute("aria-pressed", String(button.lang === root.lang));
    }
    updatePage();
    for (const button of buttons) {
      button.addEventListener("click", () => {
        root.lang = button.lang;
        updatePage();
        url.searchParams.set("lang", root.lang === "zh-CN" ? "zh" : "en");
        try {
          history.replaceState(history.state, "", url);
        } catch (error) {
          // Some non-HTTP pages forbid rewriting the query. The visible article and its links still switch.
          if (error.name !== "SecurityError") throw error;
        }
      });
    }
  });
})();

import React from "react";
import { createRoot } from "react-dom/client";
import { ExtensionApp } from "./ui/ExtensionApp";
import { OnlineApp } from "./ui/OnlineApp";
import { ErrorBoundary } from "./ui/ErrorBoundary";
import { startupLanguage } from "./ui/i18n";
import "./ui/styles.css";
import "./ui/textures.css";

const chinese = startupLanguage() === "zh";
document.documentElement.lang = chinese ? "zh-CN" : "en";

createRoot(document.getElementById("root")!).render(
  window.self !== window.top ? (
    <p>{chinese ? "请在独立标签页中打开 Firstlight。" : "Open Firstlight directly in its own tab."}</p>
  ) : (
    <React.StrictMode>
      <ErrorBoundary name="Firstlight">{__FIRSTLIGHT_TARGET__ === "extension" ? <ExtensionApp /> : <OnlineApp />}</ErrorBoundary>
    </React.StrictMode>
  )
);

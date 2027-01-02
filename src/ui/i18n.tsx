import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useState } from "react";
import { normalizeLanguage, resolveLanguage, type Language, type LanguagePreference } from "../shared/language";
import { localizeMessage } from "./messageTranslations";
import { effectText } from "./effectTranslations";

export const ONLINE_SETTINGS_KEY = "firstlight.online.settings";
export const EXTENSION_SETTINGS_KEY = "firstlight.extension.settings-cache";

/** Boot/error text uses the same settings cache as the rest of the page. */
export function startupLanguage(): Language {
  try {
    const extension = typeof __FIRSTLIGHT_TARGET__ !== "undefined" && __FIRSTLIGHT_TARGET__ === "extension";
    const raw = localStorage.getItem(extension ? EXTENSION_SETTINGS_KEY : ONLINE_SETTINGS_KEY);
    if (raw) return resolveLanguage(normalizeLanguage(JSON.parse(raw)?.language));
  } catch {
    // A blocked store or invalid settings must not prevent startup.
  }
  return resolveLanguage();
}

function translations(language: Language) {
  return {
    language,
    t: (en: string, zh: string) => (language === "zh" ? zh : en),
    message: (text: string) => localizeMessage(language, text),
    effect: (text: string) => effectText(language, text)
  };
}
export const I18nContext = createContext(translations(startupLanguage()));
export const useI18n = () => useContext(I18nContext);

export function useInterfaceLanguage(preference: LanguagePreference) {
  const [browser, setBrowser] = useState(() => navigator.language);
  const language = resolveLanguage(preference, browser);
  useLayoutEffect(() => {
    document.documentElement.lang = language === "zh" ? "zh-CN" : "en";
  }, [language]);
  useEffect(() => {
    const changed = () => setBrowser(navigator.language);
    window.addEventListener("languagechange", changed);
    return () => window.removeEventListener("languagechange", changed);
  }, []);
  return useMemo(() => translations(language), [language]);
}

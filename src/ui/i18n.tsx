import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { isLanguageSetting, resolveLanguage, type Language, type LanguageSetting, type LanguagePreference } from "../shared/language";
import { localizeMessage } from "./messageTranslations";
import { effectText } from "./effectTranslations";

const KEY = "firstlight.language.v1";
interface LocalLanguage extends LanguageSetting {
  gistId?: string;
}

function readLocal(): LocalLanguage | undefined {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (isLanguageSetting(stored)) return stored;
  } catch {
    // Fall back to browser language when persistence is unavailable.
  }
}

export function startupLanguage() {
  return resolveLanguage(readLocal()?.preference);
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

export type SaveLanguage = (setting: LanguageSetting, gistId?: string) => Promise<void>;

/** Read synchronously on first render. A local choice newer than the cached Gist
 * wins until the next verified remote change. No writes on startup or refresh. */
export function useInterfaceLanguage(remote: LanguageSetting | undefined, gistId: string | undefined, save?: SaveLanguage) {
  const [local, setLocal] = useState(readLocal);
  const [browser, setBrowser] = useState(() => navigator.language);
  const [status, setStatus] = useState<"saving" | "failed" | "storage" | undefined>();
  const queue = useRef(Promise.resolve());
  const generation = useRef(0);
  const latest = remote && (!local || local.gistId !== gistId || remote.updatedAt > local.updatedAt) ? remote : local;
  const preference = latest?.preference ?? "auto";
  const language = resolveLanguage(preference, browser);
  const context = useMemo(() => translations(language), [language]);
  useLayoutEffect(() => {
    document.documentElement.lang = language === "zh" ? "zh-CN" : "en";
  }, [language]);
  useEffect(() => {
    const changed = () => setBrowser(navigator.language);
    const stored = (event: StorageEvent) => {
      if (event.key !== KEY && event.key !== null) return;
      const next = readLocal();
      // Session-only connections in different tabs may belong to different Gists.
      if (!gistId || !next?.gistId || next.gistId === gistId) setLocal(next);
    };
    window.addEventListener("languagechange", changed);
    window.addEventListener("storage", stored);
    return () => {
      window.removeEventListener("languagechange", changed);
      window.removeEventListener("storage", stored);
    };
  }, [gistId]);
  useEffect(() => {
    if (!remote || latest !== remote) return;
    const accepted = { ...remote, gistId };
    setLocal(accepted);
    try {
      localStorage.setItem(KEY, JSON.stringify(accepted));
    } catch {
      setStatus("storage");
    }
  }, [latest, remote, gistId]);
  useEffect(() => {
    generation.current++;
    setStatus(undefined);
  }, [gistId]);

  const choose = (value: LanguagePreference) => {
    if (value === preference && (status === "saving" || (status === undefined && (!gistId || remote?.preference === value)))) return;
    const setting = { preference: value, updatedAt: Math.max(Date.now(), (latest?.updatedAt ?? 0) + 1) };
    const selected = { ...setting, gistId };
    setLocal(selected);
    let stored = true;
    try {
      localStorage.setItem(KEY, JSON.stringify(selected));
    } catch {
      stored = false;
    }
    const version = ++generation.current;
    setStatus(gistId ? "saving" : stored ? undefined : "storage");
    // Serialize writes and collapse superseded choices. A slow response must
    // neither revert the UI nor win over a later click.
    queue.current = queue.current.then(async () => {
      if (generation.current !== version) return;
      try {
        await save?.(setting, gistId);
        if (generation.current === version) setStatus(stored ? undefined : "storage");
      } catch {
        if (generation.current === version) setStatus("failed");
      }
    });
  };
  return { context, preference, choose, status };
}

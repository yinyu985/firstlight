export type Language = "en" | "zh";
export type LanguagePreference = Language | "auto";

export function normalizeLanguage(value: unknown): LanguagePreference {
  return value === "en" || value === "zh" ? value : "auto";
}

export function resolveLanguage(preference: LanguagePreference = "auto", locale = globalThis.navigator?.language ?? "en"): Language {
  if (preference === "zh" || preference === "en") return preference;
  return /^zh(?:-|$)/i.test(locale) ? "zh" : "en";
}

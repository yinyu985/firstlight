export const LANGUAGE_FILE = "firstlight.language.json";
export type Language = "en" | "zh";
export type LanguagePreference = Language | "auto";

// This setting travels independently of the all-or-nothing bookmark snapshot.
export interface LanguageSetting {
  preference: LanguagePreference;
  updatedAt: number;
}

export function isLanguageSetting(value: unknown): value is LanguageSetting {
  if (!value || typeof value !== "object") return false;
  const { preference, updatedAt } = value as Partial<LanguageSetting>;
  return (
    (preference === "auto" || preference === "zh" || preference === "en") && typeof updatedAt === "number" && Number.isSafeInteger(updatedAt) && updatedAt > 0
  );
}

export function resolveLanguage(preference: LanguagePreference = "auto", locale = globalThis.navigator?.language ?? "en"): Language {
  if (preference === "zh" || preference === "en") return preference;
  return /^zh(?:-|$)/i.test(locale) ? "zh" : "en";
}

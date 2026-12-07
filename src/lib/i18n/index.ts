import { ko, type Messages } from "./ko";
import { en } from "./en";
import { ja } from "./ja";
import { vi } from "./vi";
import { tl } from "./tl";

export type { Messages };

export type Locale = "ko" | "en" | "ja" | "vi" | "tl";

export const locales: Locale[] = ["ko", "en", "ja", "vi", "tl"];
export const defaultLocale: Locale = "ko";

/** Cookie the server reads to render the chosen locale. Also used as the localStorage key. */
export const LOCALE_COOKIE = "kh_locale";

const dictionaries: Record<Locale, Messages> = { ko, en, ja, vi, tl };

export function isLocale(value: string | null | undefined): value is Locale {
  return value !== null && value !== undefined && (locales as string[]).includes(value);
}

/** Browsers report tags like `en-US` or `fil-PH`; only prefix matters. */
export function mapLanguage(language: string): Locale | null {
  const tag = language.trim().toLowerCase();
  if (tag.startsWith("en")) return "en";
  if (tag.startsWith("ja")) return "ja";
  if (tag.startsWith("vi")) return "vi";
  if (tag.startsWith("tl") || tag.startsWith("fil")) return "tl";
  return null;
}

/**
 * Priority: saved choice (localStorage) > browser languages > cookie > Korean.
 * Korean is not matched here so a cookie saved from another device still wins over an
 * unmatched browser language, then Korean is the final default.
 */
export function detectLocale(input: {
  stored?: string | null;
  languages?: readonly string[] | null;
  cookie?: string | null;
}): Locale {
  if (isLocale(input.stored)) return input.stored;
  for (const language of input.languages ?? []) {
    const mapped = mapLanguage(language);
    if (mapped) return mapped;
  }
  if (isLocale(input.cookie)) return input.cookie;
  return defaultLocale;
}

export function getMessages(locale: Locale = defaultLocale): Messages {
  return dictionaries[locale];
}

export function formatMessage(template: string, values: Record<string, string | number>) {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? `{${key}}`));
}

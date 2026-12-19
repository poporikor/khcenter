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

/** Browsers report tags like `ko-KR`, `en-US` or `fil-PH`; only prefix matters. */
export function mapLanguage(language: string): Locale | null {
  const tag = language.trim().toLowerCase();
  if (tag.startsWith("ko")) return "ko";
  if (tag.startsWith("en")) return "en";
  if (tag.startsWith("ja")) return "ja";
  if (tag.startsWith("vi")) return "vi";
  if (tag.startsWith("tl") || tag.startsWith("fil")) return "tl";
  return null;
}

/**
 * Priority: saved choice (localStorage) > cookie > browser languages > Korean.
 * Checking the cookie before browser languages respects an explicit choice saved in a
 * cookie and stays consistent with SSR. Mapping `ko` ensures Korean browsers with a
 * secondary fallback like `["ko-KR", "en-US"]` stay in Korean instead of falling through.
 */
export function detectLocale(input: {
  stored?: string | null;
  languages?: readonly string[] | null;
  cookie?: string | null;
}): Locale {
  if (isLocale(input.stored)) return input.stored;
  if (isLocale(input.cookie)) return input.cookie;
  for (const language of input.languages ?? []) {
    const mapped = mapLanguage(language);
    if (mapped) return mapped;
  }
  return defaultLocale;
}

export function getMessages(locale: Locale = defaultLocale): Messages {
  return dictionaries[locale];
}

export function formatMessage(template: string, values: Record<string, string | number>) {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? `{${key}}`));
}

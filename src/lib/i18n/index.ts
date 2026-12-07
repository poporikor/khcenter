import { ko, type Messages } from "./ko";
import { en } from "./en";
import { ja } from "./ja";
import { vi } from "./vi";
import { tl } from "./tl";

export type { Messages };
export type Locale = "ko" | "en" | "ja" | "vi" | "tl";

export const locales: Locale[] = ["ko", "en", "ja", "vi", "tl"];
export const defaultLocale: Locale = "ko";

const dictionaries: Record<Locale, Messages> = { ko, en, ja, vi, tl };

export function getMessages(locale: Locale = defaultLocale): Messages {
  return dictionaries[locale];
}

export function formatMessage(template: string, values: Record<string, string | number>) {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? `{${key}}`));
}

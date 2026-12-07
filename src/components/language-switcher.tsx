"use client";

import { useId } from "react";
import { useLanguage } from "@/components/language-provider";
import { cn } from "@/lib/utils";
import { locales, type Locale } from "@/lib/i18n";

// Language names stay in their own script; they are not translated.
const LABELS: Record<Locale, string> = {
  ko: "한국어",
  en: "English",
  ja: "日本語",
  vi: "Tiếng Việt",
  tl: "Tagalog",
};

export function LanguageSwitcher({ label, className }: { label: string; className?: string }) {
  const { locale, setLocale } = useLanguage();
  const id = useId();

  return (
    <select
      id={id}
      aria-label={label}
      title={label}
      value={locale}
      onChange={(event) => setLocale(event.target.value as Locale)}
      className={cn(
        "min-h-11 rounded-full border border-line bg-white px-2.5 text-sm font-medium text-ink-900 focus-visible:border-sage-600 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-ivory",
        className,
      )}
    >
      {locales.map((value) => (
        <option key={value} value={value}>
          {LABELS[value]}
        </option>
      ))}
    </select>
  );
}

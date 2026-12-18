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
    <div className={cn("relative inline-flex h-9 items-center", className)}>
      <select
        id={id}
        aria-label={label}
        title={label}
        value={locale}
        onChange={(event) => setLocale(event.target.value as Locale)}
        className="h-full w-full cursor-pointer appearance-none rounded-full border border-line bg-white pl-3.5 pr-8 text-xs font-medium leading-none text-ink-900 focus-visible:border-sage-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-ivory"
      >
        {locales.map((value) => (
          <option key={value} value={value}>
            {LABELS[value]}
          </option>
        ))}
      </select>
      <svg
        aria-hidden="true"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="pointer-events-none absolute right-2.5 size-3.5 text-ink-600"
      >
        <path d="M4 6l4 4 4-4" />
      </svg>
    </div>
  );
}

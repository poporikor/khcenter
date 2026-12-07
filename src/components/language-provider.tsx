"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { detectLocale, isLocale, LOCALE_COOKIE, type Locale } from "@/lib/i18n";

type LanguageContextValue = {
  locale: Locale;
  setLocale: (locale: Locale) => void;
};

const LanguageContext = createContext<LanguageContextValue | null>(null);

function readCookie(name: string) {
  const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
}

function writeCookie(locale: Locale) {
  document.cookie = `${LOCALE_COOKIE}=${locale};path=/;max-age=31536000;samesite=lax`;
}

export function LanguageProvider({
  initialLocale,
  children,
}: {
  initialLocale: Locale;
  children: ReactNode;
}) {
  const [locale, setLocaleState] = useState(initialLocale);
  const router = useRouter();
  const reconciled = useRef(false);

  // First client pass applies the saved choice or browser language, then refreshes the
  // server render so server components (login, consent, header) use the same locale.
  useEffect(() => {
    if (reconciled.current) return;
    reconciled.current = true;
    let stored: string | null = null;
    try {
      stored = window.localStorage.getItem(LOCALE_COOKIE);
    } catch {}
    const preferred = detectLocale({
      stored,
      languages: navigator.languages,
      cookie: readCookie(LOCALE_COOKIE),
    });
    if (preferred !== initialLocale) {
      writeCookie(preferred);
      document.documentElement.lang = preferred;
      setLocaleState(preferred);
      router.refresh();
    }
  }, [initialLocale, router]);

  const setLocale = (next: Locale) => {
    if (!isLocale(next)) return;
    try {
      window.localStorage.setItem(LOCALE_COOKIE, next);
    } catch {}
    writeCookie(next);
    document.documentElement.lang = next;
    setLocaleState(next);
    router.refresh();
  };

  return <LanguageContext.Provider value={{ locale, setLocale }}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  const value = useContext(LanguageContext);
  if (!value) throw new Error("useLanguage must be used inside LanguageProvider");
  return value;
}

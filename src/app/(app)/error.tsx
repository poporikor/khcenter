"use client";

import Link from "next/link";
import { useLanguage } from "@/components/language-provider";
import { Button } from "@/components/ui/button";
import { formatMessage, getMessages } from "@/lib/i18n";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const { locale } = useLanguage();
  const m = getMessages(locale).errors;
  return (
    <div className="space-y-4 rounded-xl border border-ivory-300 bg-white p-6 sm:p-8" role="alert">
      <p className="text-sm font-semibold text-danger-ink">{m.problem}</p>
      <h1 className="font-display text-2xl font-bold text-ink-900">{m.appTitle}</h1>
      <p className="text-base text-ink-700">{m.appDesc}</p>
      {error.digest ? (
        <p className="text-sm text-ink-500">{formatMessage(m.code, { digest: error.digest })}</p>
      ) : null}
      <div className="flex flex-wrap gap-3">
        <Button type="button" onClick={reset}>
          {m.retry}
        </Button>
        <Button asChild variant="outline">
          <Link href="/">{m.goHome}</Link>
        </Button>
      </div>
    </div>
  );
}

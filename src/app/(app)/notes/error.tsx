"use client";

import Link from "next/link";
import { useLanguage } from "@/components/language-provider";
import { Button } from "@/components/ui/button";
import { getMessages } from "@/lib/i18n";

export default function NotesError({ reset }: { error: Error; reset: () => void }) {
  const { locale } = useLanguage();
  const m = getMessages(locale).errors;
  return (
    <div className="space-y-4 rounded-xl border border-ivory-300 bg-white p-6" role="alert">
      <h1 className="font-display text-2xl font-bold text-ink-900">{m.notesTitle}</h1>
      <p className="text-base text-ink-700">{m.notesDesc}</p>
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

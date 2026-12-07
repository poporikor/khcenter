"use client";

import { useLanguage } from "@/components/language-provider";
import { Button } from "@/components/ui/button";
import { getMessages } from "@/lib/i18n";

export function PrintButton() {
  const { locale } = useLanguage();
  const m = getMessages(locale);
  return (
    <Button type="button" onClick={() => window.print()}>
      {m.notePrint.printButton}
    </Button>
  );
}

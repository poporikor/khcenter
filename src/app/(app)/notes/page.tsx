import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AppointmentList } from "@/components/appointment-list";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireSession } from "@/lib/auth";
import { getMissingNotes, getRecentSessions } from "@/lib/data";
import { getRequestMessages } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { messages } = await getRequestMessages();
  return { title: messages.notes.metaTitle };
}

export default async function NotesPage({
  searchParams,
}: {
  searchParams: Promise<{ missing?: string }>;
}) {
  const session = await requireSession();
  if (session.role === "guardian") redirect("/guardian");
  const { messages: m } = await getRequestMessages();
  const params = await searchParams;
  const missingOnly = params.missing === "1";
  const items = missingOnly ? await getMissingNotes(session) : await getRecentSessions(session);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-ink-900">{m.notes.title}</h1>
          <p className="mt-1 text-base text-ink-700">{m.notes.intro}</p>
        </div>
        <Button asChild>
          <Link href="/notes/print">{m.notes.monthlyPrintButton}</Link>
        </Button>
      </div>

      <div className="flex flex-wrap gap-2">
        <Link
          href="/notes"
          aria-current={!missingOnly ? "page" : undefined}
          className={`inline-flex h-9 items-center justify-center rounded-full px-4 text-sm font-semibold leading-none ${
            !missingOnly ? "bg-sage-100 text-sage-700" : "bg-white text-ink-700"
          }`}
        >
          {m.notes.recentTab}
        </Link>
        <Link
          href="/notes?missing=1"
          aria-current={missingOnly ? "page" : undefined}
          className={`inline-flex h-9 items-center justify-center rounded-full px-4 text-sm font-semibold leading-none ${
            missingOnly ? "bg-sage-100 text-sage-700" : "bg-white text-ink-700"
          }`}
        >
          {m.notes.missingTab}
        </Link>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{missingOnly ? m.notes.missingTitle : m.notes.recentTitle}</CardTitle>
        </CardHeader>
        <CardContent>
          <AppointmentList
            items={items}
            canWriteNotes
            showDate
            showPrintOption
            emptyMessage={missingOnly ? m.notes.noMissing : m.notes.noRecent}
          />
        </CardContent>
      </Card>
    </div>
  );
}

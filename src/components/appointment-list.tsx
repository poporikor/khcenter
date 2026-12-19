import Link from "next/link";
import { AppointmentStatusBadge, NoteStatusBadge } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { Appointment, NoteStatus } from "@/lib/data";
import { formatDate, formatTime, kstDateKey } from "@/lib/format";
import { getRequestMessages } from "@/lib/i18n/server";
import { kstTodayKey } from "@/lib/schedule";

export async function AppointmentList({
  items,
  canWriteNotes,
  showDate = false,
  showPrintOption = false,
  emptyMessage,
}: {
  items: Appointment[];
  canWriteNotes: boolean;
  showDate?: boolean;
  showPrintOption?: boolean;
  emptyMessage?: string;
}) {
  const { locale, messages: m } = await getRequestMessages();
  if (items.length === 0) {
    return <p className="py-10 text-center text-base text-ink-700">{emptyMessage ?? m.common.noItems}</p>;
  }

  const today = kstTodayKey();

  return (
    <ul className="divide-y divide-ivory-200">
      {items.map((item) => {
        const isToday = kstDateKey(item.startAt) === today;
        const missingNote = canWriteNotes && item.status === "done" && !item.noteStatus;
        const prioritizeNoteCta =
          canWriteNotes && !item.noteId && (item.status === "done" || isToday);
        return (
          <li key={item.id} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:gap-4">
            <div className="shrink-0 text-base font-semibold leading-snug tabular-nums text-ink-900 sm:w-28">
              {showDate ? formatDate(item.startAt, locale) : formatTime(item.startAt, locale)}
              {showDate ? <span className="block text-xs font-normal text-ink-700">{formatTime(item.startAt, locale)}</span> : null}
            </div>

            <div className="min-w-0 flex-1">
              <Link href={`/clients/${item.clientId}`} className="font-semibold text-ink-900 underline-offset-4 hover:underline">
                {item.clientName}
              </Link>
              <p className="mt-0.5 text-sm text-ink-700">
                {item.therapistName}
                {item.room ? ` · ${item.room}` : ""}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <AppointmentStatusBadge status={item.status} />
              {missingNote ? (
                <Badge variant="warning">
                  <span aria-hidden>!</span>
                  {m.dashboard.missingBadge}
                </Badge>
              ) : item.noteStatus ? (
                <NoteStatusBadge status={item.noteStatus as NoteStatus} />
              ) : null}
              {canWriteNotes ? (
                <Button asChild size="sm" variant={item.noteId ? "outline" : "default"}>
                  <Link href={`/notes/${item.id}`}>
                    {item.noteId
                      ? m.schedule.viewNote
                      : prioritizeNoteCta
                        ? m.schedule.writeSessionNoteNow
                        : m.schedule.writeNote}
                  </Link>
                </Button>
              ) : null}
              {showPrintOption && item.noteStatus === "approved" ? (
                <Button asChild size="sm" variant="ghost">
                  <Link href={`/notes/${item.id}/print`}>
                    {m.notes.singlePrintOption}
                  </Link>
                </Button>
              ) : null}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

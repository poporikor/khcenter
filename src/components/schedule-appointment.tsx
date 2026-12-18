import Link from "next/link";
import { AttendanceSelect } from "@/app/(app)/schedule/attendance-select";
import { AppointmentStatusBadge, NoteStatusBadge } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { Appointment } from "@/lib/data";
import { formatTime, kstDateKey } from "@/lib/format";
import { getRequestMessages } from "@/lib/i18n/server";
import { kstTodayKey } from "@/lib/schedule";

export async function ScheduleAppointment({
  appointment,
  canManage,
  canRecord,
  compact = false,
}: {
  appointment: Appointment;
  canManage: boolean;
  canRecord: boolean;
  compact?: boolean;
}) {
  const { locale, messages: m } = await getRequestMessages();
  const isToday = kstDateKey(appointment.startAt) === kstTodayKey();
  const missingNote =
    canRecord && appointment.status === "done" && appointment.noteId === null;
  const prioritizeNoteCta =
    canRecord && !appointment.noteId && (appointment.status === "done" || isToday);
  const canMakeup =
    canManage && (appointment.status === "no_show" || appointment.status === "canceled");
  const hasActions = canRecord || canMakeup || canManage;

  if (compact) {
    return (
      <Link
        href={canManage ? `/schedule/${appointment.id}/edit` : `/clients/${appointment.clientId}`}
        className="block min-h-10 rounded-lg border border-ivory-200 bg-white px-2.5 py-2 text-base leading-snug text-ink-900 hover:border-sage-300 hover:bg-sage-25"
      >
        <span className="tabular-nums text-ink-700">{formatTime(appointment.startAt, locale)}</span>{" "}
        <span className="font-medium">{appointment.clientName}</span>
        {appointment.status !== "scheduled" ? (
          <span
            className={`ml-1 text-xs font-semibold ${
              appointment.status === "done"
                ? "text-success-ink"
                : appointment.status === "no_show"
                  ? "text-danger-ink"
                  : "text-ink-700"
            }`}
          >
            {m.status.appointment[appointment.status]}
          </span>
        ) : null}
        {appointment.kind === "makeup" ? (
          <span className="ml-1 text-xs font-semibold text-info-ink">{m.schedule.makeupBadge}</span>
        ) : null}
      </Link>
    );
  }

  return (
    <li className="rounded-xl border border-ivory-200 bg-white p-4 lg:flex lg:items-center lg:gap-5 lg:px-5 lg:py-3">
      <div className="flex flex-wrap items-start justify-between gap-3 lg:min-w-0 lg:flex-1 lg:flex-nowrap lg:items-center lg:gap-4">
        <p className="text-base font-semibold tabular-nums text-ink-900 lg:w-32 lg:shrink-0">
          {formatTime(appointment.startAt, locale)}–{formatTime(appointment.endAt, locale)}
        </p>
        <div className="min-w-0 lg:w-44">
          <Link
            href={`/clients/${appointment.clientId}`}
            className="inline-flex min-h-11 items-center text-base font-semibold text-ink-900 underline-offset-4 hover:underline"
          >
            {appointment.clientName}
          </Link>
          <p className="text-base text-ink-700">
            {appointment.therapistName}
            {appointment.room ? ` · ${appointment.room}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap justify-end gap-1.5 lg:flex-1 lg:justify-start">
          <AppointmentStatusBadge status={appointment.status} />
          {appointment.kind === "makeup" ? (
            <Badge variant="info">
              <span aria-hidden>↻</span>
              {m.schedule.makeupBadge}
            </Badge>
          ) : null}
          {appointment.seriesId ? <Badge variant="neutral">{m.schedule.weeklyBadge}</Badge> : null}
          {missingNote ? (
            <Badge variant="warning">
              <span aria-hidden>!</span>
              {m.dashboard.missingBadge}
            </Badge>
          ) : appointment.noteStatus ? (
            <NoteStatusBadge status={appointment.noteStatus} />
          ) : null}
        </div>
      </div>

      {hasActions ? (
        <div className="mt-3 flex flex-col gap-3 border-t border-ivory-200 pt-3 sm:flex-row sm:items-center sm:justify-between lg:mt-0 lg:shrink-0 lg:border-t-0 lg:pt-0">
          {canRecord ? (
            <AttendanceSelect
              appointmentId={appointment.id}
              status={appointment.status}
              subject={`${formatTime(appointment.startAt, locale)} ${appointment.clientName}`}
            />
          ) : (
            <span />
          )}
          <div className="flex flex-wrap gap-2">
            {canRecord ? (
              <Button asChild size="sm" variant={prioritizeNoteCta ? "default" : "outline"}>
                <Link href={`/notes/${appointment.id}`}>
                  {appointment.noteId
                    ? m.schedule.viewNote
                    : prioritizeNoteCta
                      ? m.schedule.writeSessionNoteNow
                      : m.schedule.writeNote}
                </Link>
              </Button>
            ) : null}
            {canMakeup ? (
              <Button asChild size="sm" variant="subtle">
                <Link href={`/schedule/makeup?from=${appointment.id}`}>{m.schedule.makeupLink}</Link>
              </Button>
            ) : null}
            {canManage ? (
              <Button asChild size="sm" variant="ghost">
                <Link href={`/schedule/${appointment.id}/edit`}>{m.common.edit}</Link>
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
    </li>
  );
}

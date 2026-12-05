import Link from "next/link";
import { AttendanceForm } from "@/app/(app)/schedule/appointment-form";
import { setAttendance } from "@/app/(app)/schedule/actions";
import { AppointmentStatusBadge, NoteStatusBadge } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { Appointment } from "@/lib/data";
import { formatTime } from "@/lib/format";

export function ScheduleAppointment({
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
  const missingNote =
    canRecord && appointment.status === "done" && appointment.noteId === null;
  const canMakeup =
    canManage && (appointment.status === "no_show" || appointment.status === "canceled");
  const hasActions = canRecord || canMakeup || canManage;

  if (compact) {
    return (
      <Link
        href={canManage ? `/schedule/${appointment.id}/edit` : `/clients/${appointment.clientId}`}
        className="block rounded-md border border-ivory-200 bg-white px-2 py-1.5 text-base leading-snug text-ink-900 hover:border-sage-300 hover:bg-sage-25"
      >
        <span className="tabular-nums text-ink-700">{formatTime(appointment.startAt)}</span>{" "}
        <span className="font-medium">{appointment.clientName}</span>
        {appointment.kind === "makeup" ? (
          <span className="ml-1 text-xs font-semibold text-info-ink">보강</span>
        ) : null}
      </Link>
    );
  }

  return (
    <li className="rounded-lg border border-ivory-200 bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-base font-semibold tabular-nums text-ink-900">
            {formatTime(appointment.startAt)}–{formatTime(appointment.endAt)}
          </p>
          <Link
            href={`/clients/${appointment.clientId}`}
            className="mt-1 inline-flex min-h-11 items-center text-base font-semibold text-ink-900 underline-offset-4 hover:underline"
          >
            {appointment.clientName}
          </Link>
          <p className="text-base text-ink-700">
            {appointment.therapistName}
            {appointment.room ? ` · ${appointment.room}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap justify-end gap-1.5">
          <AppointmentStatusBadge status={appointment.status} />
          {appointment.kind === "makeup" ? (
            <Badge variant="info">
              <span aria-hidden>↻</span>보강
            </Badge>
          ) : null}
          {appointment.seriesId ? <Badge variant="neutral">주 반복</Badge> : null}
          {missingNote ? (
            <Badge variant="warning">
              <span aria-hidden>!</span>일지 미작성
            </Badge>
          ) : appointment.noteStatus ? (
            <NoteStatusBadge status={appointment.noteStatus} />
          ) : null}
        </div>
      </div>

      {hasActions ? (
        <div className="mt-3 flex flex-col gap-3 border-t border-ivory-200 pt-3 sm:flex-row sm:items-center sm:justify-between">
          {canRecord ? (
            <AttendanceForm
              action={setAttendance.bind(null, appointment.id)}
              appointmentId={appointment.id}
              status={appointment.status}
            />
          ) : (
            <span />
          )}
          <div className="flex flex-wrap gap-2">
            {canRecord ? (
              <Button asChild size="sm" variant="outline">
                <Link href={`/notes/${appointment.id}`}>
                  {appointment.noteId ? "일지 보기" : "일지 작성"}
                </Link>
              </Button>
            ) : null}
            {canMakeup ? (
              <Button asChild size="sm" variant="subtle">
                <Link href={`/schedule/makeup?from=${appointment.id}`}>보강 잡기</Link>
              </Button>
            ) : null}
            {canManage ? (
              <Button asChild size="sm" variant="ghost">
                <Link href={`/schedule/${appointment.id}/edit`}>수정</Link>
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
    </li>
  );
}

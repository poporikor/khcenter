import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AppointmentForm } from "../../appointment-form";
import { cancelAppointment, updateAppointment } from "../../actions";
import { AppointmentStatusBadge, NoteStatusBadge } from "@/components/status-badge";
import { StatusMessage } from "@/components/status-message";
import { ConfirmSubmit } from "@/components/confirm-submit";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireManager } from "@/lib/auth";
import { getAppointmentById, getSeriesScopeCounts, listRoomOptions, listStaff } from "@/lib/data";
import { formatDateWithYear, formatTime, kstDateKey } from "@/lib/format";
import { getRequestMessages } from "@/lib/i18n/server";
import { kstTimeKey } from "@/lib/schedule";
import { isUuid } from "@/lib/validation";

export async function generateMetadata(): Promise<Metadata> {
  const { messages } = await getRequestMessages();
  return { title: messages.schedule.editMeta };
}

export default async function EditSchedulePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string }>;
}) {
  const session = await requireManager();
  const { locale, messages: m } = await getRequestMessages();
  const { id } = await params;
  const { saved } = await searchParams;
  if (!isUuid(id)) notFound();

  const appointment = await getAppointmentById(session, id);
  if (!appointment) notFound();

  const [staff, rooms, scopeCounts] = await Promise.all([
    listStaff(session),
    listRoomOptions(session),
    appointment.seriesId ? getSeriesScopeCounts(session, id) : undefined,
  ]);
  const durationMinutes = Math.max(
    10,
    Math.round((appointment.endAt.getTime() - appointment.startAt.getTime()) / 60000),
  );
  const canMakeup =
    appointment.status === "no_show" || appointment.status === "canceled";

  return (
    <div className="space-y-8">
      <div>
        <Link
          href={`/schedule?view=week&date=${kstDateKey(appointment.startAt)}`}
          className="inline-flex min-h-11 items-center text-base font-semibold text-sage-600 underline underline-offset-4"
        >
          {m.schedule.backToSchedule}
        </Link>
        <h1 className="mt-2 font-display text-3xl font-bold text-ink-900">{m.schedule.editTitle}</h1>
        <p className="mt-1 flex flex-wrap items-center gap-2 text-base text-ink-700">
          {appointment.clientName} · {formatDateWithYear(appointment.startAt, locale)} {formatTime(appointment.startAt, locale)}
          <AppointmentStatusBadge status={appointment.status} />
          {appointment.kind === "makeup" ? (
            <Badge variant="info">
              <span aria-hidden>↻</span>
              {m.schedule.makeupBadge}
            </Badge>
          ) : null}
          {appointment.seriesId ? <Badge variant="neutral">{m.schedule.weeklyBadge}</Badge> : null}
          {appointment.noteStatus ? <NoteStatusBadge status={appointment.noteStatus} /> : null}
        </p>
      </div>

      {saved === "1" ? <StatusMessage tone="success">{m.schedule.savedUpdated}</StatusMessage> : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{m.schedule.sessionInfo}</CardTitle>
          <CardDescription className="text-base">{m.schedule.editDesc}</CardDescription>
        </CardHeader>
        <CardContent>
          <AppointmentForm
            action={updateAppointment.bind(null, appointment.id)}
            mode="edit"
            staff={staff}
            rooms={rooms}
            initial={{
              clientId: appointment.clientId,
              clientName: appointment.clientName,
              staffId: appointment.staffId,
              room: appointment.room ?? "",
              date: kstDateKey(appointment.startAt),
              startTime: kstTimeKey(appointment.startAt),
              durationMinutes,
              seriesId: appointment.seriesId,
              scopeCounts,
            }}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{m.schedule.cancelTitle}</CardTitle>
          <CardDescription className="text-base">{m.schedule.cancelDesc}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-3">
          <form id="cancel-one" action={cancelAppointment.bind(null, appointment.id)}>
            <input type="hidden" name="scope" value="one" />
            <ConfirmSubmit variant="destructive" message={m.schedule.cancelOneConfirm}>
              {m.schedule.cancelOne}
            </ConfirmSubmit>
          </form>
          {appointment.seriesId ? (
            <form id="cancel-future" action={cancelAppointment.bind(null, appointment.id)}>
              <input type="hidden" name="scope" value="future" />
              <ConfirmSubmit variant="outline" message={m.schedule.cancelFutureConfirm}>
                {m.schedule.cancelFuture}
              </ConfirmSubmit>
            </form>
          ) : null}
          {canMakeup ? (
            <Link
              href={`/schedule/makeup?from=${appointment.id}`}
              className="inline-flex h-10 items-center justify-center rounded-full bg-sage-100 px-5 text-sm font-medium leading-none text-sage-700 hover:bg-sage-200"
            >
              {m.schedule.makeupLink}
            </Link>
          ) : null}
          <Link
            href={`/notes/${appointment.id}`}
            className="inline-flex h-10 items-center justify-center rounded-full border border-line bg-white px-5 text-sm font-medium leading-none text-sage-700 hover:bg-sage-50"
          >
            {appointment.noteId ? m.schedule.viewNote : m.schedule.writeNote}
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}

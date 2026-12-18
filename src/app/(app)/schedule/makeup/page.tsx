import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AppointmentForm } from "../appointment-form";
import { createMakeup } from "../actions";
import { AppointmentStatusBadge } from "@/components/status-badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireManager } from "@/lib/auth";
import { getAppointmentById, listRoomOptions, listStaff } from "@/lib/data";
import { formatMessage } from "@/lib/i18n";
import { getRequestMessages } from "@/lib/i18n/server";
import { addDays, isDateOnly, isTimeOnly, kstTimeKey, kstTodayKey } from "@/lib/schedule";
import { kstDateKey, formatDateWithYear, formatTime } from "@/lib/format";
import { isUuid } from "@/lib/validation";

export async function generateMetadata(): Promise<Metadata> {
  const { messages } = await getRequestMessages();
  return { title: messages.schedule.makeupMeta };
}

export default async function MakeupPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; date?: string; time?: string }>;
}) {
  const session = await requireManager();
  const { locale, messages: m } = await getRequestMessages();
  const params = await searchParams;
  if (!params.from || !isUuid(params.from)) notFound();

  const source = await getAppointmentById(session, params.from);
  if (!source) notFound();

  if (source.status !== "no_show" && source.status !== "canceled") {
    return (
      <div className="space-y-8">
        <div>
          <Link
            href={`/schedule?view=week&date=${kstDateKey(source.startAt)}`}
            className="inline-flex min-h-11 items-center text-base font-semibold text-sage-600 underline underline-offset-4"
          >
            {m.schedule.backToSchedule}
          </Link>
          <h1 className="mt-2 font-display text-3xl font-bold text-ink-900">{m.schedule.makeupTitle}</h1>
        </div>
        <Card>
          <CardContent className="pt-6">
            <p className="text-base text-ink-900">{m.schedule.makeupEligibleIntro}</p>
            <p className="mt-2 flex items-center gap-2 text-base text-ink-700">
              {source.clientName} · {formatDateWithYear(source.startAt, locale)} {formatTime(source.startAt, locale)}
              <AppointmentStatusBadge status={source.status} />
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  const [staff, rooms] = await Promise.all([listStaff(session), listRoomOptions(session)]);
  const durationMinutes = Math.max(
    10,
    Math.round((source.endAt.getTime() - source.startAt.getTime()) / 60000),
  );
  // AI-06 추천 후보로 진입한 경우 해당 날짜·시각을 미리 채운다.
  const suggestedDate = params.date && isDateOnly(params.date) ? params.date : addDays(kstTodayKey(), 1);
  const suggestedTime = params.time && isTimeOnly(params.time) ? params.time : kstTimeKey(source.startAt);

  return (
    <div className="space-y-8">
      <div>
        <Link
          href={`/schedule?view=week&date=${kstDateKey(source.startAt)}`}
          className="inline-flex min-h-11 items-center text-base font-semibold text-sage-600 underline underline-offset-4"
        >
          {m.schedule.backToSchedule}
        </Link>
        <h1 className="mt-2 font-display text-3xl font-bold text-ink-900">{m.schedule.makeupTitle}</h1>
        <p className="mt-1 text-base text-ink-700">
          {formatMessage(m.schedule.originalSession, {
            name: source.clientName,
            date: formatDateWithYear(source.startAt, locale),
            time: formatTime(source.startAt, locale),
          })}
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{m.schedule.makeupInfo}</CardTitle>
          <CardDescription className="text-base">{m.schedule.makeupDesc}</CardDescription>
        </CardHeader>
        <CardContent>
          <AppointmentForm
            action={createMakeup}
            mode="makeup"
            staff={staff}
            rooms={rooms}
            initial={{
              clientId: source.clientId,
              clientName: source.clientName,
              staffId: source.staffId,
              room: source.room ?? "",
              date: suggestedDate,
              startTime: suggestedTime,
              durationMinutes,
              seriesId: null,
              makeupForId: source.id,
            }}
          />
        </CardContent>
      </Card>
    </div>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { WeekTimetable } from "@/app/(app)/schedule/week-timetable";
import { ScheduleAppointment } from "@/components/schedule-appointment";
import { StatusMessage } from "@/components/status-message";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireSession } from "@/lib/auth";
import { getAppointmentsBetween, type Appointment } from "@/lib/data";
import { formatDateWithYear, formatTime, kstDateKey } from "@/lib/format";
import { formatMessage } from "@/lib/i18n";
import { getRequestMessages } from "@/lib/i18n/server";
import {
  addDays,
  isDateOnly,
  kstTodayKey,
  monthGridDates,
  nextMonthStart,
  shiftMonth,
  startOfMonth,
  startOfWeek,
  WEEKDAYS,
  WEEKDAY_ORDER_MONDAY_FIRST,
  weekdayKey,
} from "@/lib/schedule";
import { canManageClients } from "@/lib/validation";
import { getStaffBusySlots, listNoShowAppointments } from "@/lib/matching";
import { suggestMakeupSlots } from "@/lib/matching-rules";
import { NoShowPanel } from "./no-show-panel";

export async function generateMetadata(): Promise<Metadata> {
  const { messages } = await getRequestMessages();
  return { title: messages.schedule.metaTitle };
}

function kstStart(date: string) {
  return new Date(`${date}T00:00:00+09:00`);
}

function rangeLabel(view: "week" | "month", start: string, end: string, locale: string) {
  if (view === "month") {
    return new Intl.DateTimeFormat(locale, {
      timeZone: "Asia/Seoul",
      year: "numeric",
      month: "long",
    }).format(kstStart(start));
  }
  return `${formatDateWithYear(kstStart(start), locale)} – ${formatDateWithYear(kstStart(addDays(end, -1)), locale)}`;
}

export default async function SchedulePage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; date?: string; saved?: string; error?: string }>;
}) {
  const session = await requireSession();
  if (session.role === "guardian") redirect("/guardian");
  const { locale, messages: m } = await getRequestMessages();
  const params = await searchParams;
  const view = params.view === "month" ? "month" : "week";
  const today = kstTodayKey();
  const anchor = params.date && isDateOnly(params.date) ? params.date : today;

  const rangeStart = view === "week" ? startOfWeek(anchor) : startOfMonth(anchor);
  const rangeEnd = view === "week" ? addDays(rangeStart, 7) : nextMonthStart(anchor);
  const items = await getAppointmentsBetween(
    session,
    kstStart(rangeStart).toISOString(),
    kstStart(rangeEnd).toISOString(),
  );

  const grouped = new Map<string, Appointment[]>();
  for (const item of items) {
    const key = kstDateKey(item.startAt);
    const group = grouped.get(key) ?? [];
    group.push(item);
    grouped.set(key, group);
  }

  const canManage = canManageClients(session.role);
  // AI-06: 노쇼 회기별 보강 후보 3개 (같은 치료사 busy 구간 제외, 제약 휴리스틱).
  let noShowItems: { appointment: Appointment; suggestions: ReturnType<typeof suggestMakeupSlots> }[] = [];
  if (canManage) {
    const noShows = await listNoShowAppointments(session);
    const busyByStaff = new Map<string, { start: Date; end: Date }[]>();
    for (const appointment of noShows) {
      if (!busyByStaff.has(appointment.staffId)) {
        busyByStaff.set(appointment.staffId, await getStaffBusySlots(session, appointment.staffId, today, 14));
      }
    }
    noShowItems = noShows.map((appointment) => ({
      appointment,
      suggestions: suggestMakeupSlots({
        sourceStartAt: appointment.startAt,
        durationMinutes: Math.max(
          10,
          Math.round((appointment.endAt.getTime() - appointment.startAt.getTime()) / 60000),
        ),
        busy: busyByStaff.get(appointment.staffId) ?? [],
        fromDate: today,
        days: 14,
        maxCandidates: 3,
      }),
    }));
  }
  const canRecord = true;
  const weekDays = Array.from({ length: 7 }, (_, index) => addDays(rangeStart, index));
  const monthKey = anchor.slice(0, 7);
  const monthDays = Array.from({ length: 32 }, (_, index) => addDays(rangeStart, index)).filter(
    (day) => day.slice(0, 7) === monthKey,
  );
  const gridDays = monthGridDates(anchor);

  const href = (nextView: "week" | "month", date: string) =>
    `/schedule?view=${nextView}&date=${date}`;
  const previousDate =
    view === "week" ? addDays(rangeStart, -7) : shiftMonth(anchor, -1);
  const nextDate = view === "week" ? addDays(rangeStart, 7) : shiftMonth(anchor, 1);
  const savedMessages: Record<string, string> = {
    created: m.schedule.savedCreated,
    series: m.schedule.savedSeries,
    updated: m.schedule.savedUpdated,
    canceled: m.schedule.savedCanceled,
    makeup: m.schedule.savedMakeup,
  };
  const errorMessages: Record<string, string> = {
    notfound: m.schedule.errorNotFound,
    cancel: m.schedule.errorCancel,
  };
  const savedMessage = params.saved ? savedMessages[params.saved] : undefined;
  const errorMessage = params.error
    ? errorMessages[params.error] ?? m.schedule.errorGeneric
    : undefined;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-ink-900">{m.schedule.title}</h1>
          <p className="mt-1 text-base text-ink-700">{m.schedule.intro}</p>
        </div>
        {canManage ? (
          <Button asChild>
            <Link href={`/schedule/new?date=${anchor}`}>{m.schedule.add}</Link>
          </Button>
        ) : null}
      </div>

      {savedMessage ? <StatusMessage tone="success">{savedMessage}</StatusMessage> : null}
      {errorMessage ? <StatusMessage tone="error">{errorMessage}</StatusMessage> : null}

      <NoShowPanel items={noShowItems} />

      <Card>
        <CardContent className="space-y-5 p-4 sm:p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="grid grid-cols-3 gap-2 sm:flex">
              <Button asChild variant="outline" size="sm">
                <Link href={href(view, previousDate)}>{m.common.previous}</Link>
              </Button>
              <Button asChild variant="outline" size="sm">
                <Link href={href(view, today)}>{m.common.today}</Link>
              </Button>
              <Button asChild variant="outline" size="sm">
                <Link href={href(view, nextDate)}>{m.common.next}</Link>
              </Button>
            </div>
            <div className="flex self-start rounded-full border border-ivory-300 bg-ivory-100 p-1">
              <Link
                href={href("week", anchor)}
                aria-current={view === "week" ? "page" : undefined}
                className={`inline-flex h-9 items-center justify-center rounded-full px-4 text-sm font-semibold leading-none ${
                  view === "week" ? "bg-white text-sage-700 shadow-soft" : "text-ink-700"
                }`}
              >
                {m.schedule.week}
              </Link>
              <Link
                href={href("month", anchor)}
                aria-current={view === "month" ? "page" : undefined}
                className={`inline-flex h-9 items-center justify-center rounded-full px-4 text-sm font-semibold leading-none ${
                  view === "month" ? "bg-white text-sage-700 shadow-soft" : "text-ink-700"
                }`}
              >
                {m.schedule.month}
              </Link>
            </div>
          </div>
          <p className="text-center text-base font-semibold text-ink-900">
            {rangeLabel(view, rangeStart, rangeEnd, locale)}
          </p>
        </CardContent>
      </Card>

      {view === "week" ? (
        <div className="space-y-5">
          <Card className="lg:hidden">
            <CardContent className="p-3 sm:p-4">
              <div className="grid grid-cols-7 gap-1.5 sm:gap-2" role="list" aria-label={m.schedule.weekSummaryAria}>
                {weekDays.map((day) => {
                  const count = grouped.get(day)?.length ?? 0;
                  const isToday = day === today;
                  const label = m.weekdays[weekdayKey(day)];
                  return (
                    <div
                      key={day}
                      role="listitem"
                      aria-label={formatMessage(m.schedule.dayAria, {
                        label,
                        day: Number(day.slice(8, 10)),
                        count,
                      })}
                      className={`rounded-lg border px-1 py-2 text-center sm:rounded-xl sm:px-2 sm:py-3 ${
                        isToday ? "border-sage-600 bg-sage-100" : "border-ivory-200 bg-white"
                      }`}
                    >
                      <p
                        className={`text-xs font-semibold ${
                          isToday ? "text-sage-700" : "text-ink-700"
                        }`}
                      >
                        {label}
                      </p>
                      <p
                        className={`mt-0.5 text-xl leading-tight font-semibold tabular-nums ${
                          isToday ? "text-sage-800" : "text-ink-900"
                        }`}
                      >
                        {Number(day.slice(8, 10))}
                      </p>
                      <p
                        className={`mt-0.5 text-xs tabular-nums ${
                          count === 0 ? "text-ink-500" : "text-ink-700"
                        }`}
                      >
                        {count === 0 ? "—" : formatMessage(m.schedule.sessionCount, { count })}
                      </p>
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>

          {items.length === 0 ? (
            <Card>
              <CardContent className="p-6">
                <div className="rounded-xl border border-dashed border-ivory-300 bg-ivory-100/60 px-4 py-12 text-center">
                  <p className="text-base font-medium text-ink-900">
                    {m.schedule.emptyTitle}
                  </p>
                  <p className="mt-1 text-sm text-ink-700">
                    {canManage
                      ? m.schedule.emptyDescManage
                      : m.schedule.emptyDescView}
                  </p>
                  {canManage ? (
                    <Button asChild className="mt-5">
                      <Link href={`/schedule/new?date=${anchor}`}>{m.schedule.add}</Link>
                    </Button>
                  ) : null}
                </div>
              </CardContent>
            </Card>
          ) : (
            <>
              <div className="hidden lg:block">
                <WeekTimetable
                  days={weekDays.map((day) => ({
                    key: day,
                    label: m.weekdays[weekdayKey(day)],
                    isToday: day === today,
                  }))}
                  entries={items.map((appointment) => ({
                    id: appointment.id,
                    day: kstDateKey(appointment.startAt),
                    dateLabel: formatDateWithYear(appointment.startAt, locale),
                    time: formatTime(appointment.startAt, locale),
                    clientName: appointment.clientName,
                    therapistName: appointment.therapistName,
                    status: appointment.status,
                    statusLabel: m.status.appointment[appointment.status],
                    detail: (
                      <ScheduleAppointment
                        appointment={appointment}
                        canManage={canManage}
                        canRecord={canRecord}
                      />
                    ),
                  }))}
                />
              </div>
              <div className="space-y-4 lg:hidden">
                {weekDays
                  .filter((day) => (grouped.get(day)?.length ?? 0) > 0)
                  .map((day) => {
                    const dayItems = grouped.get(day) ?? [];
                    return (
                      <section
                        key={day}
                        className="overflow-hidden rounded-xl border border-ivory-300 bg-card shadow-soft"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ivory-200 bg-sage-25 px-4 py-3 sm:px-5">
                          <h2 className="flex flex-wrap items-center gap-2 text-base font-semibold text-ink-900">
                            {formatDateWithYear(kstStart(day), locale)}
                            {day === today ? <Badge>{m.schedule.todayBadge}</Badge> : null}
                          </h2>
                          <Badge variant="neutral" className="tabular-nums">
                            {formatMessage(m.schedule.sessionCount, { count: dayItems.length })}
                          </Badge>
                        </div>
                        <ul className="space-y-3 p-4 sm:p-5">
                          {dayItems.map((appointment) => (
                            <ScheduleAppointment
                              key={appointment.id}
                              appointment={appointment}
                              canManage={canManage}
                              canRecord={canRecord}
                            />
                          ))}
                        </ul>
                      </section>
                    );
                  })}
              </div>
            </>
          )}
        </div>
      ) : (
        <>
          <div className="hidden overflow-hidden rounded-xl border border-ivory-300 bg-white md:block">
            <div className="grid grid-cols-7 border-b border-ivory-300 bg-sage-50">
              {WEEKDAY_ORDER_MONDAY_FIRST.map((weekday) => (
                <div
                  key={weekday}
                  className="px-2 py-2 text-center text-base font-semibold text-sage-700"
                >
                  {m.weekdays[WEEKDAYS[weekday].key]}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7">
              {gridDays.map((day) => {
                const inMonth = day.slice(0, 7) === monthKey;
                const dayItems = grouped.get(day) ?? [];
                return (
                  <div
                    key={day}
                    className={`min-h-32 border-b border-r border-ivory-200 p-2 [&:nth-child(7n)]:border-r-0 ${
                      inMonth ? "bg-white" : "bg-ivory-100/70"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <Link
                        href={href("week", day)}
                        className={`inline-flex min-h-9 min-w-9 items-center justify-center rounded-full px-1 text-base font-semibold tabular-nums ${
                          day === today ? "bg-sage-600 text-white" : inMonth ? "text-ink-900" : "text-ink-500"
                        }`}
                      >
                        {Number(day.slice(8, 10))}
                      </Link>
                      {dayItems.length > 0 ? (
                        <span className="text-sm font-semibold tabular-nums text-ink-700">
                          {dayItems.length}
                        </span>
                      ) : null}
                    </div>
                    <div className="mt-1 space-y-1">
                      {dayItems.slice(0, 3).map((appointment) => (
                        <ScheduleAppointment
                          key={appointment.id}
                          appointment={appointment}
                          canManage={canManage}
                          canRecord={canRecord}
                          compact
                        />
                      ))}
                      {dayItems.length > 3 ? (
                        <Link
                          href={href("week", day)}
                          className="inline-flex min-h-8 items-center px-2 text-base font-semibold text-sage-700 underline"
                        >
                          {formatMessage(m.schedule.more, { count: dayItems.length - 3 })}
                        </Link>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="space-y-4 md:hidden">
            <div className="grid grid-cols-7 gap-1 rounded-xl border border-ivory-300 bg-white p-2">
              {WEEKDAY_ORDER_MONDAY_FIRST.map((weekday) => (
                <div
                  key={weekday}
                  className="py-1 text-center text-base font-semibold text-sage-700"
                >
                  {m.weekdays[WEEKDAYS[weekday].key]}
                </div>
              ))}
              {gridDays.map((day) => {
                const inMonth = day.slice(0, 7) === monthKey;
                const count = grouped.get(day)?.length ?? 0;
                return (
                  <Link
                    key={day}
                    href={href("week", day)}
                    className={`flex min-h-11 flex-col items-center justify-center rounded-lg text-base tabular-nums ${
                      inMonth ? "text-ink-900" : "text-ink-500"
                    } ${day === today ? "bg-sage-600 text-white" : "hover:bg-sage-50"}`}
                  >
                    {Number(day.slice(8, 10))}
                    <span
                      aria-hidden
                      className={`mt-0.5 size-2 rounded-full ${
                        count === 0 ? "" : day === today ? "bg-white" : "bg-sage-600"
                      }`}
                    />
                    {count > 0 ? (
                      <span className="sr-only">{formatMessage(m.schedule.dayCountAria, { count })}</span>
                    ) : null}
                  </Link>
                );
              })}
            </div>

            {items.length === 0 ? (
              <Card>
                <CardContent>
                  <div className="rounded-xl border border-dashed border-ivory-300 bg-ivory-100/60 px-4 py-10 text-center">
                    <p className="text-base text-ink-700">{m.schedule.monthEmptyTitle}</p>
                  </div>
                </CardContent>
              </Card>
            ) : (
              monthDays
                .filter((day) => (grouped.get(day)?.length ?? 0) > 0)
                .map((day) => (
                  <Card key={day}>
                    <CardHeader className="flex-row items-center justify-between gap-3">
                      <CardTitle className="text-lg">{formatDateWithYear(kstStart(day), locale)}</CardTitle>
                      <Badge variant="neutral">
                        {formatMessage(m.schedule.sessionCount, { count: grouped.get(day)?.length ?? 0 })}
                      </Badge>
                    </CardHeader>
                    <CardContent>
                      <div className="space-y-1.5">
                        {(grouped.get(day) ?? []).map((appointment) => (
                          <ScheduleAppointment
                            key={appointment.id}
                            appointment={appointment}
                            canManage={canManage}
                            canRecord={canRecord}
                            compact
                          />
                        ))}
                      </div>
                    </CardContent>
                  </Card>
                ))
            )}
          </div>
        </>
      )}
    </div>
  );
}

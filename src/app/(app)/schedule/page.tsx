import Link from "next/link";
import { ScheduleAppointment } from "@/components/schedule-appointment";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireSession } from "@/lib/auth";
import { getAppointmentsBetween, type Appointment } from "@/lib/data";
import { formatDateWithYear, kstDateKey } from "@/lib/format";
import {
  addDays,
  isDateOnly,
  kstTodayKey,
  nextMonthStart,
  shiftMonth,
  startOfMonth,
  startOfWeek,
  WEEKDAYS,
} from "@/lib/schedule";
import { canManageClients } from "@/lib/validation";

export const metadata = { title: "일정" };

const SAVED_MESSAGE: Record<string, string> = {
  created: "일정을 등록했습니다.",
  series: "반복 일정을 등록했습니다.",
  updated: "일정을 저장했습니다.",
  canceled: "일정을 취소했습니다.",
  attendance: "출결을 기록했습니다.",
  makeup: "보강 일정을 등록했습니다.",
};

const ERROR_MESSAGE: Record<string, string> = {
  notfound: "일정을 찾을 수 없습니다.",
  cancel: "일정을 취소하지 못했습니다. 다시 시도해 주세요.",
  attendance: "출결을 기록하지 못했습니다. 본인 일정인지 확인해 주세요.",
  status: "출결 상태를 다시 선택해 주세요.",
};

function kstStart(date: string) {
  return new Date(`${date}T00:00:00+09:00`);
}

function rangeLabel(view: "week" | "month", start: string, end: string) {
  if (view === "month") {
    return new Intl.DateTimeFormat("ko-KR", {
      timeZone: "Asia/Seoul",
      year: "numeric",
      month: "long",
    }).format(kstStart(start));
  }
  return `${formatDateWithYear(kstStart(start))} – ${formatDateWithYear(kstStart(addDays(end, -1)))}`;
}

export default async function SchedulePage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; date?: string; saved?: string; error?: string }>;
}) {
  const session = await requireSession();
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
  const canRecord = session.role !== "guardian";
  const weekDays = Array.from({ length: 7 }, (_, index) => addDays(rangeStart, index));
  const monthKey = anchor.slice(0, 7);
  const monthDays = Array.from({ length: 32 }, (_, index) => addDays(rangeStart, index)).filter(
    (day) => day.slice(0, 7) === monthKey,
  );
  const gridStart = startOfWeek(startOfMonth(anchor));
  const gridEnd = addDays(startOfWeek(addDays(nextMonthStart(anchor), -1)), 7);
  const gridDays: string[] = [];
  for (let day = gridStart; day < gridEnd; day = addDays(day, 1)) gridDays.push(day);

  const href = (nextView: "week" | "month", date: string) =>
    `/schedule?view=${nextView}&date=${date}`;
  const previousDate =
    view === "week" ? addDays(rangeStart, -7) : shiftMonth(anchor, -1);
  const nextDate = view === "week" ? addDays(rangeStart, 7) : shiftMonth(anchor, 1);
  const savedMessage = params.saved ? SAVED_MESSAGE[params.saved] : undefined;
  const errorMessage = params.error
    ? ERROR_MESSAGE[params.error] ?? "요청을 처리하지 못했습니다."
    : undefined;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold text-ink-900">일정</h1>
          <p className="mt-1 text-base text-ink-700">
            주 단위로 회기를 확인하고, 출결·보강·반복 일정을 관리합니다.
          </p>
        </div>
        {canManage ? (
          <Button asChild>
            <Link href={`/schedule/new?date=${anchor}`}>일정 등록</Link>
          </Button>
        ) : null}
      </div>

      {savedMessage ? (
        <p role="status" className="rounded-lg bg-success-bg px-4 py-3 text-base text-success-ink">
          {savedMessage}
        </p>
      ) : null}
      {errorMessage ? (
        <p role="alert" className="rounded-lg bg-danger-bg px-4 py-3 text-base text-danger-ink">
          {errorMessage}
        </p>
      ) : null}

      <Card>
        <CardContent className="space-y-4 pt-5 sm:pt-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex gap-2">
              <Button asChild variant="outline" size="sm">
                <Link href={href(view, previousDate)}>이전</Link>
              </Button>
              <Button asChild variant="outline" size="sm">
                <Link href={href(view, today)}>오늘</Link>
              </Button>
              <Button asChild variant="outline" size="sm">
                <Link href={href(view, nextDate)}>다음</Link>
              </Button>
            </div>
            <div className="flex rounded-full border border-ivory-300 bg-ivory-100 p-1">
              <Link
                href={href("week", anchor)}
                aria-current={view === "week" ? "page" : undefined}
                className={`flex min-h-11 items-center rounded-full px-4 text-base font-semibold ${
                  view === "week" ? "bg-white text-sage-700 shadow-soft" : "text-ink-700"
                }`}
              >
                주
              </Link>
              <Link
                href={href("month", anchor)}
                aria-current={view === "month" ? "page" : undefined}
                className={`flex min-h-11 items-center rounded-full px-4 text-base font-semibold ${
                  view === "month" ? "bg-white text-sage-700 shadow-soft" : "text-ink-700"
                }`}
              >
                월
              </Link>
            </div>
          </div>
          <p className="text-center text-base font-semibold text-ink-900">
            {rangeLabel(view, rangeStart, rangeEnd)}
          </p>
        </CardContent>
      </Card>

      {view === "week" ? (
        <div className="space-y-5">
          {weekDays.map((day) => {
            const dayItems = grouped.get(day) ?? [];
            return (
              <Card key={day}>
                <CardHeader className="flex-row items-center justify-between gap-3">
                  <CardTitle className="text-lg">{formatDateWithYear(kstStart(day))}</CardTitle>
                  <Badge variant="neutral">{dayItems.length}회기</Badge>
                </CardHeader>
                <CardContent>
                  {dayItems.length === 0 ? (
                    <p className="py-6 text-center text-base text-ink-700">
                      이 날짜에 회기가 없습니다.
                    </p>
                  ) : (
                    <ul className="space-y-3">
                      {dayItems.map((appointment) => (
                        <ScheduleAppointment
                          key={appointment.id}
                          appointment={appointment}
                          canManage={canManage}
                          canRecord={canRecord}
                        />
                      ))}
                    </ul>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      ) : (
        <>
          <div className="hidden overflow-hidden rounded-xl border border-ivory-300 bg-white md:block">
            <div className="grid grid-cols-7 border-b border-ivory-300 bg-sage-50">
              {WEEKDAYS.map((day) => (
                <div
                  key={day.value}
                  className="px-2 py-2 text-center text-base font-semibold text-sage-700"
                >
                  {day.label}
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
                        className={`inline-flex min-h-8 min-w-8 items-center justify-center rounded-full px-1 text-base font-semibold tabular-nums ${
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
                          +{dayItems.length - 3}개 더 보기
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
              {WEEKDAYS.map((day) => (
                <div
                  key={day.value}
                  className="py-1 text-center text-base font-semibold text-sage-700"
                >
                  {day.label}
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
                      inMonth ? "text-ink-900" : "text-ink-300"
                    } ${day === today ? "bg-sage-600 text-white" : "hover:bg-sage-50"}`}
                  >
                    {Number(day.slice(8, 10))}
                    <span className="text-xs font-semibold">{count > 0 ? count : " "}</span>
                  </Link>
                );
              })}
            </div>

            {items.length === 0 ? (
              <Card>
                <CardContent>
                  <p className="py-8 text-center text-base text-ink-700">
                    이 달에는 예정된 회기가 없습니다.
                  </p>
                </CardContent>
              </Card>
            ) : (
              monthDays
                .filter((day) => (grouped.get(day)?.length ?? 0) > 0)
                .map((day) => (
                  <Card key={day}>
                    <CardHeader className="flex-row items-center justify-between gap-3">
                      <CardTitle className="text-lg">{formatDateWithYear(kstStart(day))}</CardTitle>
                      <Badge variant="neutral">{grouped.get(day)?.length ?? 0}회기</Badge>
                    </CardHeader>
                    <CardContent>
                      <ul className="space-y-1.5">
                        {(grouped.get(day) ?? []).map((appointment) => (
                          <ScheduleAppointment
                            key={appointment.id}
                            appointment={appointment}
                            canManage={canManage}
                            canRecord={canRecord}
                            compact
                          />
                        ))}
                      </ul>
                    </CardContent>
                  </Card>
                ))
            )}
          </div>
        </>
      )}

      {items.length === 0 && view === "week" ? (
        <p className="sr-only">이번 주에 예정된 회기가 없습니다.</p>
      ) : null}
    </div>
  );
}

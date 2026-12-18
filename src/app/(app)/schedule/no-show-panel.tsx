import Link from "next/link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { Appointment } from "@/lib/data";
import { formatDateWithYear, formatTime } from "@/lib/format";
import { getRequestMessages } from "@/lib/i18n/server";
import type { MakeupSuggestion } from "@/lib/matching-rules";

const REASON_LABEL: Record<MakeupSuggestion["reason"], string> = {
  same_time: "같은 시각",
  gap: "시간 공백",
};

// AI-06 노쇼 회기 보강 추천 패널 — 후보 최대 3개, 확정은 기존 보강 일정 쓰기로.
export async function NoShowPanel({
  items,
}: {
  items: { appointment: Appointment; suggestions: MakeupSuggestion[] }[];
}) {
  const { locale, messages: m } = await getRequestMessages();
  const t = m.reports.matching;
  if (items.length === 0) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t.title}</CardTitle>
        <CardDescription>{t.desc}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {items.map(({ appointment, suggestions }) => (
          <section
            key={appointment.id}
            className="rounded-xl border border-ivory-200 bg-ivory-50 p-4"
            aria-label={`${appointment.clientName} ${t.title}`}
          >
            <div className="flex flex-wrap items-center gap-2 text-base">
              <span className="font-semibold text-ink-900">{appointment.clientName}</span>
              <span className="text-ink-700">
                {formatDateWithYear(appointment.startAt, locale)} {formatTime(appointment.startAt, locale)}
              </span>
              <span className="text-sm text-ink-700">{appointment.therapistName}</span>
            </div>
            {suggestions.length === 0 ? (
              <p className="mt-2 text-sm text-ink-700">{t.noCandidate}</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {suggestions.map((suggestion, index) => (
                  <li key={index} className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-medium tabular-nums text-ink-900">
                      {suggestion.date} {suggestion.startTime}
                    </span>
                    <span className="rounded-full border border-ivory-300 bg-white px-2 py-0.5 text-xs text-ink-700">
                      {REASON_LABEL[suggestion.reason]}
                    </span>
                    <Link
                      href={`/schedule/makeup?from=${appointment.id}&date=${suggestion.date}&time=${suggestion.startTime}`}
                      className="text-sage-700 underline underline-offset-4"
                    >
                      {t.useSlot}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))}
        <p className="text-xs text-ink-700">{t.mockNotice}</p>
      </CardContent>
    </Card>
  );
}

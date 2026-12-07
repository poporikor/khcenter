"use client";

import { useRef, useState, type ReactNode } from "react";
import { useLanguage } from "@/components/language-provider";
import { formatMessage, getMessages } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export type TimetableDay = { key: string; label: string; isToday: boolean };
export type TimetableEntry = {
  id: string;
  day: string;
  dateLabel: string;
  time: string;
  clientName: string;
  therapistName: string;
  status: string;
  statusLabel: string;
  detail: ReactNode;
};

const STATUS_CLASS: Record<string, string> = {
  scheduled: "border-l-sage-600 bg-white",
  done: "border-l-success-ink bg-success-bg",
  no_show: "border-l-danger-ink bg-danger-bg",
  canceled: "border-l-line bg-ivory-100",
};

const hourOf = (entry: TimetableEntry) => Number(entry.time.slice(0, 2));

export function WeekTimetable({
  days,
  entries,
}: {
  days: TimetableDay[];
  entries: TimetableEntry[];
}) {
  const { locale } = useLanguage();
  const m = getMessages(locale);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const panel = useRef<HTMLElement>(null);
  const today = days.find((day) => day.isToday)?.key;
  const selected =
    entries.find((entry) => entry.id === selectedId) ??
    entries.find((entry) => entry.day === today) ??
    entries[0];
  const first = Math.min(9, ...entries.map(hourOf));
  const last = Math.max(18, ...entries.map(hourOf));
  const hours = Array.from({ length: last - first + 1 }, (_, index) => first + index);

  return (
    <div className="space-y-4">
      <div className="overflow-hidden rounded-xl border border-ivory-300 bg-white shadow-soft">
        <table className="w-full table-fixed border-collapse">
          <caption className="sr-only">{m.schedule.timetableCaption}</caption>
          <thead>
            <tr className="border-b border-ivory-300 bg-sage-50">
              <th scope="col" className="w-16">
                <span className="sr-only">{m.schedule.timeColumn}</span>
              </th>
              {days.map((day) => {
                const count = entries.filter((entry) => entry.day === day.key).length;
                return (
                  <th
                    key={day.key}
                    scope="col"
                    className={cn(
                      "border-l border-ivory-200 px-1 py-2 text-base font-semibold text-sage-700",
                      day.isToday && "bg-sage-100 text-sage-900",
                    )}
                  >
                    {day.label} <span className="tabular-nums">{Number(day.key.slice(8, 10))}</span>
                    {day.isToday ? <span className="sr-only"> {m.schedule.todayAria}</span> : null}
                    <span className="block text-sm font-normal tabular-nums text-ink-700">
                      {count > 0 ? formatMessage(m.schedule.sessionCount, { count }) : "—"}
                    </span>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {hours.map((hour) => (
              <tr key={hour} className="border-b border-ivory-200 last:border-b-0">
                <th
                  scope="row"
                  className="px-2 py-2 text-right align-top text-base font-medium tabular-nums text-ink-700"
                >
                  {hour}:00
                </th>
                {days.map((day) => (
                  <td
                    key={day.key}
                    className={cn(
                      "h-14 space-y-1 border-l border-ivory-200 p-1 align-top",
                      day.isToday && "bg-sage-25",
                    )}
                  >
                    {entries
                      .filter((entry) => entry.day === day.key && hourOf(entry) === hour)
                      .map((entry) => (
                        <button
                          key={entry.id}
                          type="button"
                          data-appointment-id={entry.id}
                          aria-pressed={entry.id === selected?.id}
                          onClick={() => {
                            setSelectedId(entry.id);
                            requestAnimationFrame(() =>
                              panel.current?.scrollIntoView({ block: "nearest" }),
                            );
                          }}
                          className={cn(
                            "block min-h-11 w-full cursor-pointer rounded-lg border border-l-4 border-ivory-300 px-2 py-1.5 text-left text-base leading-snug text-ink-900 hover:border-sage-400",
                            STATUS_CLASS[entry.status],
                            entry.id === selected?.id && "ring-2 ring-sage-600",
                          )}
                        >
                          <span className="block font-semibold tabular-nums">{entry.time}</span>
                          <span className="block font-medium">{entry.clientName}</span>
                          <span className="block text-sm text-ink-700">
                            {entry.therapistName} · {entry.statusLabel}
                          </span>
                        </button>
                      ))}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {selected ? (
        <section
          ref={panel}
          data-schedule-detail
          aria-label={m.schedule.selectedSession}
          className="rounded-xl border border-sage-300 bg-sage-25 p-4"
        >
          <h2 aria-live="polite" className="mb-3 text-lg font-semibold text-ink-900">
            {formatMessage(m.schedule.sessionTitle, { date: selected.dateLabel, name: selected.clientName })}
          </h2>
          <ul key={selected.id}>{selected.detail}</ul>
        </section>
      ) : null}
    </div>
  );
}

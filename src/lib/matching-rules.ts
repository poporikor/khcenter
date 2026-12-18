// AI-06 노쇼·보강 매칭 추천 — 순수 제약 휴리스틱 (LLM 없음, docs/m3-intelligence-design.md §4).
// 같은 아동·같은 치료사·시간 공백·makeup kind. 후보 최대 3개. DB 접근 없음.

export type BusySlot = { start: Date; end: Date };

export type MakeupSuggestion = {
  date: string; // YYYY-MM-DD (KST)
  startTime: string; // HH:MM (KST)
  reason: "same_time" | "gap";
  startAt: Date;
  endAt: Date;
};

const KST = "+09:00";

function kstDateKey(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function kstTimeKey(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Seoul",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const hour = parts.find((part) => part.type === "hour")?.value ?? "00";
  const minute = parts.find((part) => part.type === "minute")?.value ?? "00";
  return `${hour === "24" ? "00" : hour}:${minute}`;
}

function kstTimestamp(dateKey: string, timeKey: string): Date {
  return new Date(`${dateKey}T${timeKey}:00${KST}`);
}

function overlaps(candidate: { start: Date; end: Date }, busy: BusySlot): boolean {
  return candidate.start.getTime() < busy.end.getTime() && busy.start.getTime() < candidate.end.getTime();
}

export function suggestMakeupSlots(input: {
  sourceStartAt: Date;
  durationMinutes: number;
  busy: BusySlot[];
  fromDate: string;
  days?: number;
  maxCandidates?: number;
}): MakeupSuggestion[] {
  const days = Math.min(Math.max(input.days ?? 14, 1), 31);
  const maxCandidates = Math.min(Math.max(input.maxCandidates ?? 3, 1), 3);
  const durationMs = input.durationMinutes * 60000;
  const preferredTime = kstTimeKey(input.sourceStartAt);

  const suggestions: MakeupSuggestion[] = [];
  const fromDateOnly = input.fromDate.slice(0, 10);
  const startUtc = new Date(`${fromDateOnly}T00:00:00Z`).getTime();

  for (let offset = 0; offset < days && suggestions.length < maxCandidates; offset += 1) {
    const day = new Date(startUtc + offset * 86400000).toISOString().slice(0, 10);
    const dayBusy = input.busy.filter((slot) => kstDateKey(slot.start) === day);
    const candidates: MakeupSuggestion[] = [];

    // 1순위: 원래 회기와 같은 시각 (같은 치료사 루틴 유지).
    const sameTimeStart = kstTimestamp(day, preferredTime);
    if (sameTimeStart.getTime() > input.sourceStartAt.getTime()) {
      const sameTime = {
        start: sameTimeStart,
        end: new Date(sameTimeStart.getTime() + durationMs),
      };
      if (!dayBusy.some((slot) => overlaps(sameTime, slot))) {
        candidates.push({
          date: day,
          startTime: preferredTime,
          reason: "same_time",
          startAt: sameTime.start,
          endAt: sameTime.end,
        });
      }
    }

    // 2순위: 그날 치료사 시간 공백 (기존 회기 사이의 빈 구간).
    const ordered = [...dayBusy].sort((a, b) => a.start.getTime() - b.start.getTime());
    for (let i = 0; i + 1 < ordered.length && candidates.length < maxCandidates; i += 1) {
      const gapStart = ordered[i].end;
      const gapEnd = ordered[i + 1].start;
      if (gapEnd.getTime() - gapStart.getTime() < durationMs) continue;
      if (gapStart.getTime() <= input.sourceStartAt.getTime()) continue;
      const startAt = gapStart;
      const endAt = new Date(startAt.getTime() + durationMs);
      candidates.push({
        date: day,
        startTime: kstTimeKey(startAt),
        reason: "gap",
        startAt,
        endAt,
      });
    }

    suggestions.push(...candidates.slice(0, maxCandidates - suggestions.length));
  }

  return suggestions;
}

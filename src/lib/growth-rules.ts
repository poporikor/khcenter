// AI-12/CH-17 6개월 성장 리포트 순수 규칙 (docs/m3-intelligence-design.md §4).
// 6개월 경계 계산 + 회기 수·목표 점수 추이·변화 요약. 문장화는 mock 어댑터 뒤에서만.

import { generateReport } from "./ai/adapter";
import { goalProgressSeries, type GoalScoreEntry } from "./intelligence-rules";

export function addMonthsKey(dateKey: string, months: number): string {
  const [year, month, day] = dateKey.split("-").map(Number);
  const shifted = new Date(Date.UTC(year, month - 1 + months, 1));
  const lastDay = new Date(Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth() + 1, 0)).getUTCDate();
  return new Date(
    Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), Math.min(day, lastDay)),
  )
    .toISOString()
    .slice(0, 10);
}

function addDaysKey(dateKey: string, days: number): string {
  return new Date(new Date(`${dateKey}T00:00:00Z`).getTime() + days * 86400000)
    .toISOString()
    .slice(0, 10);
}

export type GrowthPeriod = {
  /** 1부터 시작하는 6개월 주기 번호. */
  cycle: number;
  periodStart: string;
  periodEnd: string;
  /** 다음 6개월 경계 하루 전 = D-30 알림일. */
  d30: string;
  /** today가 D-30 이후면 true (리포트 작성 시점). */
  due: boolean;
};

// 첫 회기일로부터 6개월 주기. today가 속한 완료 구간의 다음 경계를 기준으로 계산.
export function growthPeriod(firstSessionDate: string, today: string): GrowthPeriod {
  const start = firstSessionDate.slice(0, 10);
  let cycle = 1;
  let boundary = addMonthsKey(start, 6);
  while (boundary <= today) {
    cycle += 1;
    boundary = addMonthsKey(start, 6 * cycle);
  }
  const periodStart = cycle === 1 ? start : addMonthsKey(start, 6 * (cycle - 1));
  return {
    cycle,
    periodStart,
    periodEnd: addDaysKey(boundary, -1),
    d30: addDaysKey(boundary, -30),
    due: today >= addDaysKey(boundary, -30),
  };
}

export type Growth6mPayload = {
  clientName: string;
  periodStart: string;
  periodEnd: string;
  cycle: number;
  sessionCount: number;
  scheduledCount: number;
  goalSeries: ReturnType<typeof goalProgressSeries>;
  sentences: string[];
  sourceNoteIds: string[];
  model: "mock";
};

export type Growth6mSession = {
  noteId: string;
  date: string;
  goal: string;
  goalScores: Record<string, number>;
};

export function buildGrowth6mReport(input: {
  clientName: string;
  period: GrowthPeriod;
  sessions: Growth6mSession[];
  scheduledCount: number;
}): Growth6mPayload {
  const entries: GoalScoreEntry[] = input.sessions.map((session) => ({
    date: session.date,
    scores: session.goalScores ?? {},
  }));
  const series = goalProgressSeries(entries);
  const report = generateReport("growth_6m", {
    clientName: input.clientName,
    periodLabel: `${input.period.periodStart} ~ ${input.period.periodEnd} (${input.period.cycle}차 6개월)`,
    sessionCount: input.sessions.length,
    scheduledCount: Math.max(input.scheduledCount, input.sessions.length),
    goals: series.map((s) => ({
      goalId: s.goalId,
      text: input.sessions.find((session) => session.goalScores?.[s.goalId] !== undefined)?.goal || `목표 ${s.goalId}`,
      latest: s.latest,
      trend: s.trend,
    })),
    activities: [],
    missions: [],
  });
  return {
    clientName: input.clientName,
    periodStart: input.period.periodStart,
    periodEnd: input.period.periodEnd,
    cycle: input.period.cycle,
    sessionCount: input.sessions.length,
    scheduledCount: Math.max(input.scheduledCount, input.sessions.length),
    goalSeries: series,
    sentences: report.sentences,
    sourceNoteIds: input.sessions.map((session) => session.noteId),
    model: report.model,
  };
}

export function normalizeGrowthPayload(
  raw: unknown,
  fallback?: { clientName?: string | null; periodStart?: string; periodEnd?: string },
): Growth6mPayload {
  const p = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const rawSentences = Array.isArray(p.sentences)
    ? p.sentences.map((item) => String(item ?? "")).filter(Boolean)
    : [];
  if (rawSentences.length === 0) {
    if (typeof p.summary === "string" && p.summary.trim()) rawSentences.push(p.summary.trim());
    if (Array.isArray(p.strengths)) {
      for (const s of p.strengths) {
        if (typeof s === "string" && s.trim()) rawSentences.push(s.trim());
      }
    }
    if (typeof p.nextFocus === "string" && p.nextFocus.trim()) rawSentences.push(p.nextFocus.trim());
    if (typeof p.homeTip === "string" && p.homeTip.trim()) rawSentences.push(p.homeTip.trim());
  }

  const sessionCount =
    typeof p.sessionCount === "number"
      ? p.sessionCount
      : typeof p.sessionsCount === "number"
        ? p.sessionsCount
        : 0;
  const scheduledCount = typeof p.scheduledCount === "number" ? p.scheduledCount : sessionCount;
  const rawSeries = Array.isArray(p.goalSeries) ? p.goalSeries : [];
  const goalSeries: Growth6mPayload["goalSeries"] = rawSeries.map((entry) => {
    const item = (entry && typeof entry === "object" ? entry : {}) as Record<string, unknown>;
    const rawPoints = Array.isArray(item.points) ? item.points : [];
    const points = rawPoints.map((pt) => {
      const point = (pt && typeof pt === "object" ? pt : {}) as Record<string, unknown>;
      return {
        date: typeof point.date === "string" ? point.date : String(point.date ?? ""),
        score: typeof point.score === "number" ? point.score : Number(point.score ?? 0),
      };
    });
    const trend = item.trend === "up" || item.trend === "down" || item.trend === "flat" ? item.trend : "flat";
    return {
      goalId: typeof item.goalId === "string" ? item.goalId : String(item.goalId ?? ""),
      points,
      latest: typeof item.latest === "number" ? item.latest : (points[points.length - 1]?.score ?? 0),
      trend,
    };
  });

  return {
    clientName: typeof p.clientName === "string" ? p.clientName : (fallback?.clientName ?? ""),
    periodStart: typeof p.periodStart === "string" ? p.periodStart : (fallback?.periodStart ?? ""),
    periodEnd: typeof p.periodEnd === "string" ? p.periodEnd : (fallback?.periodEnd ?? ""),
    cycle: typeof p.cycle === "number" ? p.cycle : 1,
    sessionCount,
    scheduledCount,
    goalSeries,
    sentences: rawSentences,
    sourceNoteIds: Array.isArray(p.sourceNoteIds) ? p.sourceNoteIds.map(String) : [],
    model: "mock",
  };
}

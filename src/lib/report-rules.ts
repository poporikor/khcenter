// Pure parent-report rules — AI-03 (docs/m3-intelligence-design.md §4).
// Inputs come from approved session_notes + appointments only; no DB access here.

import { generateReport } from "./ai/adapter";
import { goalProgressSeries, type GoalScoreEntry } from "./intelligence-rules";

export type ReportStatus = "draft" | "review" | "approved" | "rejected" | "published";

// draft→review(제출) / review→approved(승인)|rejected(반려, 사유 필수) / approved→published(발행)
const TRANSITIONS: Record<ReportStatus, ReportStatus[]> = {
  draft: ["draft", "review"],
  review: ["review", "approved", "rejected"],
  approved: ["approved", "published"],
  rejected: ["rejected", "review"],
  published: ["published"],
};

export function canTransition(from: ReportStatus, to: ReportStatus): boolean {
  return TRANSITIONS[from]?.includes(to) ?? false;
}

export function validateTransition(from: ReportStatus, to: ReportStatus, rejectedReason?: string | null): string | null {
  if (!canTransition(from, to)) return `invalid report transition: ${from} -> ${to}`;
  if (to === "rejected" && !(rejectedReason && rejectedReason.trim().length > 0)) {
    return "rejected_reason_required";
  }
  return null;
}

export type ParentReportSession = {
  noteId: string;
  date: string;
  domain: string;
  activity: string;
  evaluation: string;
  goal: string;
  goalScores: Record<string, number>;
};

export type ParentMonthlyReportInput = {
  clientName: string;
  monthKey: string;
  scheduledCount: number;
  sessions: ParentReportSession[];
  /** 5분 놀이 미션 제목 (AI-11, 있으면 인용). */
  missions: string[];
};

export type ParentMonthlyReport = {
  monthKey: string;
  clientName: string;
  sessionCount: number;
  scheduledCount: number;
  sentences: string[];
  sourceNoteIds: string[];
  goalSeries: ReturnType<typeof goalProgressSeries>;
  model: "mock";
};

const MONTH_NAMES = ["1월", "2월", "3월", "4월", "5월", "6월", "7월", "8월", "9월", "10월", "11월", "12월"];

export function monthLabel(monthKey: string): string {
  const [, month] = monthKey.split("-");
  const index = Number(month);
  return Number.isInteger(index) && index >= 1 && index <= 12 ? MONTH_NAMES[index - 1] : monthKey;
}

export function buildParentMonthlyReport(input: ParentMonthlyReportInput): ParentMonthlyReport {
  const approved = input.sessions;
  const entries: GoalScoreEntry[] = approved.map((session) => ({
    date: session.date,
    scores: session.goalScores ?? {},
  }));
  const series = goalProgressSeries(entries);
  const report = generateReport("parent_monthly", {
    clientName: input.clientName,
    periodLabel: monthLabel(input.monthKey),
    sessionCount: approved.length,
    scheduledCount: Math.max(input.scheduledCount, approved.length),
    goals: series.map((s) => ({
      goalId: s.goalId,
      text: approved.find((session) => session.goalScores?.[s.goalId] !== undefined)?.goal || `목표 ${s.goalId}`,
      latest: s.latest,
      trend: s.trend,
    })),
    activities: approved.map((session) => session.activity || session.evaluation || session.domain).filter(Boolean),
    missions: input.missions,
  });
  return {
    monthKey: input.monthKey,
    clientName: input.clientName,
    sessionCount: approved.length,
    scheduledCount: Math.max(input.scheduledCount, approved.length),
    sentences: report.sentences,
    sourceNoteIds: approved.map((session) => session.noteId),
    goalSeries: series,
    model: report.model,
  };
}

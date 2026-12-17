// Pure intelligence calculations — AI-05 goal progress, AI-10 weekly improvement.
// No DB access and no paid AI: all inputs are normalized values from existing loaders.

const MAX_GOALS = 3;

export type GoalScorePoint = { date: string; score: number };

export type GoalSeries = {
  goalId: string;
  points: GoalScorePoint[];
  latest: number | null;
  trend: "up" | "down" | "flat" | "none";
};

export type GoalScoreEntry = {
  /** Appointment date in KST (YYYY-MM-DD) the approved note belongs to. */
  date: string;
  /** goal id → score, the session_notes.goal_scores jsonb shape. */
  scores: Record<string, number>;
};

export function goalProgressSeries(
  entries: GoalScoreEntry[],
  maxGoals: number = MAX_GOALS,
): GoalSeries[] {
  const byGoal = new Map<string, GoalScorePoint[]>();
  const ordered = [...entries].sort((a, b) => a.date.localeCompare(b.date));
  for (const entry of ordered) {
    for (const [goalId, score] of Object.entries(entry.scores ?? {})) {
      if (typeof score !== "number" || Number.isNaN(score)) continue;
      const points = byGoal.get(goalId) ?? [];
      points.push({ date: entry.date, score });
      byGoal.set(goalId, points);
    }
  }
  return [...byGoal.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(0, Math.max(1, maxGoals))
    .map(([goalId, points]) => {
      const latest = points.at(-1)?.score ?? null;
      const first = points[0]?.score ?? null;
      const trend: GoalSeries["trend"] =
        points.length < 2 || latest === null || first === null
          ? "none"
          : latest > first
            ? "up"
            : latest < first
              ? "down"
              : "flat";
      return { goalId, points, latest, trend };
    });
}

export type WeeklyMetricsInput = {
  consultScheduled: number;
  consultTotal: number;
  missingNotes: number;
  expectedAmount: number;
  paidAmount: number;
  activeClients: number;
  scheduledSessions: number;
};

export type WeeklyMetrics = {
  /** % of consultations that became a scheduled session. */
  conversionRate: number;
  missingNotes: number;
  outstandingAmount: number;
  /** % — scheduled sessions per active client slot. */
  usageRate: number;
};

const rate = (numerator: number, denominator: number) =>
  denominator > 0 ? Math.round((numerator / denominator) * 100) : 0;

export function weeklyMetrics(input: WeeklyMetricsInput): WeeklyMetrics {
  return {
    conversionRate: rate(input.consultScheduled, input.consultTotal),
    missingNotes: Math.max(0, input.missingNotes),
    outstandingAmount: Math.max(0, input.expectedAmount - input.paidAmount),
    usageRate: rate(input.scheduledSessions, input.activeClients),
  };
}

export type WeeklyActionKind = "missing_notes" | "outstanding" | "conversion" | "usage" | "all_good";

export type WeeklyAction = { kind: WeeklyActionKind; weight: number };

// Rules-ranked top-3 recommendations (AI-10). Severity weights are fixed so
// the order is deterministic and testable.
const ACTION_WEIGHTS = { missing_notes: 40, outstanding: 30, conversion: 20, usage: 10 } as const;

export function weeklyActions(metrics: WeeklyMetrics, limit = 3): WeeklyAction[] {
  const candidates: WeeklyAction[] = [];
  if (metrics.missingNotes > 0) {
    candidates.push({ kind: "missing_notes", weight: ACTION_WEIGHTS.missing_notes + metrics.missingNotes });
  }
  if (metrics.outstandingAmount > 0) {
    candidates.push({ kind: "outstanding", weight: ACTION_WEIGHTS.outstanding });
  }
  if (metrics.conversionRate < 50 && metrics.conversionRate > 0) {
    candidates.push({ kind: "conversion", weight: ACTION_WEIGHTS.conversion });
  }
  if (metrics.usageRate < 50 && metrics.usageRate > 0) {
    candidates.push({ kind: "usage", weight: ACTION_WEIGHTS.usage });
  }
  if (candidates.length === 0) return [{ kind: "all_good", weight: 0 }];
  candidates.sort((a, b) => b.weight - a.weight || a.kind.localeCompare(b.kind));
  return candidates.slice(0, Math.max(1, limit));
}

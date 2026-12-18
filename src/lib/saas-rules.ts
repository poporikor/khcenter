// M4 SaaS화 순수 규칙 (PRD v1.8 §8.1 M4 · PL-05).
// 요금제 한도 체크·기능 게이팅·플랜 비교. DB/IO 없음 — mock/로컬 실현 범위.

export type PlanCode = "free" | "starter" | "pro" | "enterprise";

export type PlanRule = {
  code: PlanCode;
  maxChildren: number | null;
  maxStaff: number | null;
  aiMinutes: number | null;
  features: string[];
};

export const PLAN_RULES: Record<PlanCode, PlanRule> = {
  free: { code: "free", maxChildren: 5, maxStaff: 2, aiMinutes: 30, features: ["notes", "schedule"] },
  starter: { code: "starter", maxChildren: 20, maxStaff: 6, aiMinutes: 200, features: ["notes", "schedule", "reports", "billing"] },
  pro: { code: "pro", maxChildren: 60, maxStaff: 15, aiMinutes: 1000, features: ["notes", "schedule", "reports", "billing", "payroll", "audit"] },
  enterprise: { code: "enterprise", maxChildren: null, maxStaff: null, aiMinutes: null, features: ["all"] },
};

export const PLAN_ORDER: PlanCode[] = ["free", "starter", "pro", "enterprise"];

export type LimitCheck = { allowed: boolean; limit: number | null; current: number };

/** 현재 사용량 vs 한도. limit null(enterprise)은 무제한. */
export function checkLimit(current: number, limit: number | null): LimitCheck {
  return { allowed: limit === null || current < limit, limit, current };
}

/** 기능 게이팅: enterprise는 전체 허용. */
export function isFeatureEnabled(plan: PlanCode, feature: string): boolean {
  const rule = PLAN_RULES[plan];
  return rule.features.includes("all") || rule.features.includes(feature);
}

/** 플랜 비교: a가 b보다 상위면 1, 같으면 0, 하위면 -1. */
export function comparePlans(a: PlanCode, b: PlanCode): number {
  const diff = PLAN_ORDER.indexOf(a) - PLAN_ORDER.indexOf(b);
  return diff > 0 ? 1 : diff < 0 ? -1 : 0;
}

/** 플랜 전환 가능 여부 (mock): 동일 플랜이 아니면 항상 가능 — 실결제 없음. */
export function canChangePlan(current: PlanCode, next: PlanCode): boolean {
  return current !== next;
}

/** 다음 플랜 (업그레이드 UI용). enterprise면 null. */
export function nextPlan(plan: PlanCode): PlanCode | null {
  const idx = PLAN_ORDER.indexOf(plan);
  return idx < PLAN_ORDER.length - 1 ? PLAN_ORDER[idx + 1] : null;
}

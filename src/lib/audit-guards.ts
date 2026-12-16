// M2.5 pure domain logic: AG-01~AG-07 guard evaluators, expiry status,
// AU-08 separated accounting reconciliation, OWN-10 D-day calculation, CSV helpers.
// Zero DB or Next.js imports so Node unit tests can import directly.

export type GuardSeverity = "block" | "warn" | "info";

export type AuditGuardRuleConfig = {
  id: string;
  serviceTypeId: string | null;
  ruleNo: string;
  code: string;
  name: string;
  description: string;
  severity: GuardSeverity;
  enabled: boolean;
  params: Record<string, unknown>;
  activeFrom: string;
  activeTo: string | null;
};

export type GuardHit = {
  ruleNo: string;
  code: string;
  severity: GuardSeverity;
  triggered: boolean;
  blocked: boolean;
  requiresReason: boolean;
  message: string;
  detail: Record<string, unknown>;
};

export const HR_DOC_TYPES = [
  "hr_card",
  "employment_contract",
  "license",
  "training",
  "certificate",
  "social_insurance",
  "liability_insurance",
  "staff_roster",
  "criminal_check",
  "health_check",
  "other",
] as const;
export type HrDocType = (typeof HR_DOC_TYPES)[number];

export const SAFETY_CATEGORIES = [
  "fire_safety",
  "facility_inspection",
  "sanitation",
  "evacuation_drill",
  "cctv_privacy",
  "equipment_safety",
  "other",
] as const;
export type SafetyCategory = (typeof SAFETY_CATEGORIES)[number];

export const SAFETY_RESULTS = ["pass", "fix_needed", "resolved"] as const;
export type SafetyResult = (typeof SAFETY_RESULTS)[number];

export const CASE_MEETING_TYPES = [
  "individual_case",
  "regular_case",
  "supervision",
  "external_coordination",
  "self_evaluation",
  "other",
] as const;
export type CaseMeetingType = (typeof CASE_MEETING_TYPES)[number];

export const SURVEY_TARGETS = ["guardian", "staff", "environment"] as const;
export type SurveyTarget = (typeof SURVEY_TARGETS)[number];

export const RETRO_REASON_CODES = [
  "terminal_error",
  "card_not_brought",
  "network_outage",
  "voucher_system_delay",
  "cancel_repay",
  "guardian_request",
  "other",
] as const;
export type RetroReasonCode = (typeof RETRO_REASON_CODES)[number];

export const CASHBOOK_CATEGORIES = [
  "gov_claim",
  "copay",
  "private",
  "payroll",
  "operating",
  "other",
] as const;
export type CashbookCategory = (typeof CASHBOOK_CATEGORIES)[number];

export const CASHBOOK_ACCOUNT_TYPES = ["cash", "bank", "card", "evoucher"] as const;
export type CashbookAccountType = (typeof CASHBOOK_ACCOUNT_TYPES)[number];

function numParam(params: Record<string, unknown>, key: string, fallback: number): number {
  const raw = params[key];
  const n = typeof raw === "number" ? raw : Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

function boolParam(params: Record<string, unknown>, key: string, fallback: boolean): boolean {
  const raw = params[key];
  return typeof raw === "boolean" ? raw : fallback;
}

/** Extract KST year/month/day/weekday/hour/minute from a Date. */
export function kstParts(date: Date): {
  year: number;
  month: number;
  day: number;
  weekday: number;
  hour: number;
  minute: number;
  isoDate: string;
} {
  const shifted = new Date(date.getTime() + 9 * 60 * 60 * 1000);
  const year = shifted.getUTCFullYear();
  const month = shifted.getUTCMonth() + 1;
  const day = shifted.getUTCDate();
  const weekday = shifted.getUTCDay();
  const hour = shifted.getUTCHours();
  const minute = shifted.getUTCMinutes();
  const isoDate = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  return { year, month, day, weekday, hour, minute, isoDate };
}

/** Whole-day difference: b - a where both are YYYY-MM-DD. */
export function diffIsoDays(fromIso: string, toIso: string): number {
  const a = Date.parse(`${fromIso}T00:00:00Z`);
  const b = Date.parse(`${toIso}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return 0;
  return Math.round((b - a) / 86_400_000);
}

/** Full years of age on reference date (YYYY-MM-DD). */
export function fullAgeYears(birthDateIso: string, onDateIso: string): number {
  const [by, bm, bd] = birthDateIso.split("-").map(Number);
  const [oy, om, od] = onDateIso.split("-").map(Number);
  if (!by || !oy) return 0;
  let age = oy - by;
  if (om < bm || (om === bm && od < bd)) age -= 1;
  return age;
}

/**
 * Resolve effective rule: service-specific override wins over tenant global rule.
 */
export function resolveGuardRule(
  rules: readonly AuditGuardRuleConfig[],
  code: string,
  serviceTypeId: string | null = null,
): AuditGuardRuleConfig | null {
  const specific = serviceTypeId
    ? rules.find((r) => r.code === code && r.serviceTypeId === serviceTypeId)
    : undefined;
  const global = rules.find((r) => r.code === code && r.serviceTypeId === null);
  return specific ?? global ?? null;
}

/**
 * AG-01: 학령기 아동 평일 오전 배정 경고 (PRD v1.8 §4.2.1)
 * 만 6세 이상 아동의 평일 09:00~12:00 회기 배정 시 경고 + 사유 필수.
 */
export function evaluateAg01SchoolMorning(input: {
  rule: AuditGuardRuleConfig | null;
  birthDateIso: string;
  startAt: Date;
  reason?: string;
}): GuardHit | null {
  const rule = input.rule;
  if (!rule || !rule.enabled) return null;

  const minAge = numParam(rule.params, "min_age_years", 6);
  const weekdayOnly = boolParam(rule.params, "weekday_only", true);
  const startHour = numParam(rule.params, "start_hour", 9);
  const endHour = numParam(rule.params, "end_hour", 12);
  const requireReason = boolParam(rule.params, "require_reason", true);

  const parts = kstParts(input.startAt);
  const isWeekday = parts.weekday >= 1 && parts.weekday <= 5;
  if (weekdayOnly && !isWeekday) return null;

  const age = fullAgeYears(input.birthDateIso, parts.isoDate);
  if (age < minAge) return null;

  const totalMinutes = parts.hour * 60 + parts.minute;
  if (totalMinutes < startHour * 60 || totalMinutes >= endHour * 60) return null;

  const trimmedReason = (input.reason ?? "").trim();
  const missingReason = requireReason && trimmedReason.length === 0;
  const blocked = rule.severity === "block" || missingReason;

  return {
    ruleNo: rule.ruleNo,
    code: rule.code,
    severity: rule.severity,
    triggered: true,
    blocked,
    requiresReason: requireReason,
    message: missingReason
      ? `AG-01 학령기 아동(만 ${age}세) 평일 오전(${startHour}:00~${endHour}:00) 배정입니다. 방학·휴교·학교 방문 등 사유를 입력해 주세요.`
      : `AG-01 학령기 평일 오전 배정 사유 확인: ${trimmedReason}`,
    detail: {
      age,
      isoDate: parts.isoDate,
      startHour: parts.hour,
      startMinute: parts.minute,
      reason: trimmedReason || null,
    },
  };
}

/**
 * AG-03: 공시 단가 임의 상향 차단 (PRD v1.8 §4.2.1)
 */
export function evaluateAg03PriceCap(input: {
  rule: AuditGuardRuleConfig | null;
  enteredAmount: number;
  profileUnitPrice: number | null;
}): GuardHit | null {
  const rule = input.rule;
  if (!rule || !rule.enabled || input.profileUnitPrice === null || input.profileUnitPrice <= 0) {
    return null;
  }
  if (input.enteredAmount <= input.profileUnitPrice) return null;

  const blocked = rule.severity === "block" || boolParam(rule.params, "block_above_profile_price", true);
  return {
    ruleNo: rule.ruleNo,
    code: rule.code,
    severity: rule.severity,
    triggered: true,
    blocked,
    requiresReason: false,
    message: `AG-03 입력 금액(${input.enteredAmount.toLocaleString("ko-KR")}원)이 공시 단가(${input.profileUnitPrice.toLocaleString("ko-KR")}원)를 초과합니다. 단가 변경은 사업 프로필 새 버전으로 등록해 주세요.`,
    detail: {
      enteredAmount: input.enteredAmount,
      profileUnitPrice: input.profileUnitPrice,
    },
  };
}

/**
 * AG-04: 본인부담금 미납 아동 출석 처리 경고 (PRD v1.8 §4.2.1)
 */
export function evaluateAg04CopayUnpaid(input: {
  rule: AuditGuardRuleConfig | null;
  unpaidAmount: number;
  reason?: string;
}): GuardHit | null {
  const rule = input.rule;
  if (!rule || !rule.enabled) return null;
  const threshold = numParam(rule.params, "unpaid_threshold_krw", 1);
  if (input.unpaidAmount < threshold) return null;

  const requireReason = boolParam(rule.params, "require_reason", true);
  const trimmedReason = (input.reason ?? "").trim();
  const missingReason = requireReason && trimmedReason.length === 0;
  const blocked = rule.severity === "block" || missingReason;

  return {
    ruleNo: rule.ruleNo,
    code: rule.code,
    severity: rule.severity,
    triggered: true,
    blocked,
    requiresReason: requireReason,
    message: `AG-04 본인부담 미납 잔액(${input.unpaidAmount.toLocaleString("ko-KR")}원)이 있습니다. 지침상 미납 서비스 중지 신청서 작성을 검토하고 확인 사유를 남겨 주세요.`,
    detail: {
      unpaidAmount: input.unpaidAmount,
      suggestSuspensionNotice: boolParam(rule.params, "suggest_suspension_notice", true),
      reason: trimmedReason || null,
    },
  };
}

/**
 * AG-05: 월·학기·연 회기 한도 초과 배정 차단 (PRD v1.8 §4.2.1)
 */
export function evaluateAg05QuotaExceed(input: {
  rule: AuditGuardRuleConfig | null;
  remainingSessions: number;
  requestedSessions?: number;
}): GuardHit | null {
  const rule = input.rule;
  if (!rule || !rule.enabled) return null;
  const requested = input.requestedSessions ?? 1;
  const warnAt = numParam(rule.params, "warn_at_remaining", 2);
  const blockOnExceed = boolParam(rule.params, "block_on_exceed", true);

  if (input.remainingSessions < requested) {
    return {
      ruleNo: rule.ruleNo,
      code: rule.code,
      severity: "block",
      triggered: true,
      blocked: blockOnExceed || rule.severity === "block",
      requiresReason: false,
      message: `AG-05 잔여 회기(${input.remainingSessions}회)가 부족해 한도를 초과합니다.`,
      detail: { remainingSessions: input.remainingSessions, requested },
    };
  }
  if (input.remainingSessions <= warnAt) {
    return {
      ruleNo: rule.ruleNo,
      code: rule.code,
      severity: "warn",
      triggered: true,
      blocked: false,
      requiresReason: false,
      message: `AG-05 잔여 회기가 ${input.remainingSessions}회 남았습니다(경고 기준 ${warnAt}회 이하).`,
      detail: { remainingSessions: input.remainingSessions, warnAt },
    };
  }
  return null;
}

/**
 * AG-06: 치료사 연속결제 경고 (PRD v1.8 §4.2.1)
 * 동일 치료사의 직전 회기 종료 후 기준 시간(기본 5분) 이내 다음(다른) 아동의 시작·결제 입력 시
 * 경고 + 사유 필수(인접 교실·이동 없이 대기·보호자 요청 등), 사유 없으면 저장 차단.
 */
export function evaluateAg06ConsecutivePayment(input: {
  rule: AuditGuardRuleConfig | null;
  targetClientId: string;
  targetStartAt: Date;
  targetEndAt: Date;
  sameTherapistOtherSessions: readonly {
    id: string;
    clientId: string;
    clientName?: string;
    startAt: Date;
    endAt: Date;
  }[];
  reason?: string;
}): GuardHit | null {
  const rule = input.rule;
  if (!rule || !rule.enabled) return null;

  const minGapMinutes = numParam(rule.params, "min_gap_minutes", 5);
  const requireReason = boolParam(rule.params, "require_reason", true);
  const targetStartMs = input.targetStartAt.getTime();
  const targetEndMs = input.targetEndAt.getTime();

  let closest: {
    sessionId: string;
    otherClientId: string;
    otherClientName: string;
    gapMinutes: number;
    direction: "after_prev" | "before_next";
  } | null = null;

  for (const session of input.sameTherapistOtherSessions) {
    // Only consecutive sessions across DIFFERENT clients trigger FDS consecutive-payment warning.
    if (session.clientId === input.targetClientId) continue;
    const prevEndMs = session.endAt.getTime();
    const nextStartMs = session.startAt.getTime();

    // Case 1: target starts shortly after another client's session ends
    if (targetStartMs >= prevEndMs) {
      const gap = (targetStartMs - prevEndMs) / 60_000;
      if (gap < minGapMinutes && (!closest || gap < closest.gapMinutes)) {
        closest = {
          sessionId: session.id,
          otherClientId: session.clientId,
          otherClientName: session.clientName ?? "타 아동",
          gapMinutes: Math.round(gap * 10) / 10,
          direction: "after_prev",
        };
      }
    }
    // Case 2: target ends shortly before another client's session starts
    if (nextStartMs >= targetEndMs) {
      const gap = (nextStartMs - targetEndMs) / 60_000;
      if (gap < minGapMinutes && (!closest || gap < closest.gapMinutes)) {
        closest = {
          sessionId: session.id,
          otherClientId: session.clientId,
          otherClientName: session.clientName ?? "타 아동",
          gapMinutes: Math.round(gap * 10) / 10,
          direction: "before_next",
        };
      }
    }
  }

  if (!closest) return null;

  const trimmedReason = (input.reason ?? "").trim();
  const missingReason = requireReason && trimmedReason.length === 0;
  const blocked = rule.severity === "block" || missingReason;

  return {
    ruleNo: rule.ruleNo,
    code: rule.code,
    severity: rule.severity,
    triggered: true,
    blocked,
    requiresReason: requireReason,
    message: missingReason
      ? `AG-06 연속결제 경고: 동일 치료사 인접 회기(${closest.otherClientName})와 간격이 ${closest.gapMinutes}분으로 기준(${minGapMinutes}분) 미만입니다. 사유(인접 교실·이동 없이 대기·보호자 요청 등)를 입력해야 저장됩니다.`
      : `AG-06 연속결제 사유 기록(${closest.gapMinutes}분 간격): ${trimmedReason}`,
    detail: {
      minGapMinutes,
      gapMinutes: closest.gapMinutes,
      adjacentSessionId: closest.sessionId,
      adjacentClientId: closest.otherClientId,
      adjacentClientName: closest.otherClientName,
      direction: closest.direction,
      reason: trimmedReason || null,
    },
  };
}

/**
 * AG-07: 소급결제 사후 서류 강제 연결 (PRD v1.8 §4.2.1)
 * 제공일과 다른 날(이후) 결제 또는 승인 취소 후 재결제 시 탐지 ->
 * 당일 사유서 + 해당 회기 제공기록지 연결 요구, 미완료 시 감사 패키지 미완료 플래그(AU-09).
 */
export function evaluateAg07RetroPayment(input: {
  rule: AuditGuardRuleConfig | null;
  serviceDateIso: string;
  paymentDateIso: string;
  isCancelRepay?: boolean;
  hasApprovedSessionNote?: boolean;
  hasEvidence?: boolean;
  isOwnerApproved?: boolean;
}): {
  isRetro: boolean;
  daysDelayed: number;
  exceedsMaxDays: boolean;
  packageIncompleteFlag: boolean;
  hit: GuardHit | null;
} {
  const rule = input.rule;
  const daysDelayed = diffIsoDays(input.serviceDateIso, input.paymentDateIso);
  const includeCancelRepay = rule ? boolParam(rule.params, "include_cancel_repay", true) : true;
  const isRetro = daysDelayed > 0 || (Boolean(input.isCancelRepay) && includeCancelRepay);

  if (!isRetro || !rule || !rule.enabled) {
    return {
      isRetro,
      daysDelayed: Math.max(0, daysDelayed),
      exceedsMaxDays: false,
      packageIncompleteFlag: false,
      hit: null,
    };
  }

  const maxRetroDays = numParam(rule.params, "max_retro_days", 14);
  const requireSessionNote = boolParam(rule.params, "require_session_note", true);
  const requireOwnerApproval = boolParam(rule.params, "require_owner_approval", true);
  const flagInAuditPackage = boolParam(rule.params, "flag_in_audit_package", true);

  const exceedsMaxDays = daysDelayed > maxRetroDays;
  const noteMissing = requireSessionNote && !input.hasApprovedSessionNote;
  const approvalMissing = requireOwnerApproval && !input.isOwnerApproved;
  const evidenceMissing = !input.hasEvidence;
  const packageIncompleteFlag = flagInAuditPackage && (noteMissing || approvalMissing || evidenceMissing);

  const missingParts: string[] = [];
  if (evidenceMissing) missingParts.push("소급결제 사유서");
  if (noteMissing) missingParts.push("승인 제공기록지");
  if (approvalMissing) missingParts.push("원장 승인");

  const reasonPrefix = input.isCancelRepay
    ? "승인 취소 후 재결제(소급결제)"
    : `제공일(${input.serviceDateIso}) 대비 ${daysDelayed}일 지연 소급결제`;

  const message =
    missingParts.length > 0
      ? `AG-07 ${reasonPrefix}: 당일 내에 ${missingParts.join("·")} 완료가 필요합니다. 미완료 시 감사 패키지 미완료 플래그로 표시됩니다.`
      : `AG-07 ${reasonPrefix}: 사유서·제공기록지·원장 승인 확인 완료.`;

  return {
    isRetro: true,
    daysDelayed: Math.max(0, daysDelayed),
    exceedsMaxDays,
    packageIncompleteFlag,
    hit: {
      ruleNo: rule.ruleNo,
      code: rule.code,
      severity: exceedsMaxDays && rule.severity === "block" ? "block" : rule.severity,
      triggered: true,
      blocked: rule.severity === "block" && exceedsMaxDays,
      requiresReason: true,
      message,
      detail: {
        serviceDateIso: input.serviceDateIso,
        paymentDateIso: input.paymentDateIso,
        daysDelayed: Math.max(0, daysDelayed),
        isCancelRepay: Boolean(input.isCancelRepay),
        maxRetroDays,
        exceedsMaxDays,
        missingParts,
        packageIncompleteFlag,
      },
    },
  };
}

/** Expiry classification for AU-04 / TH-09 (D-30, D-7, expired). */
export type ExpiryLevel = "none" | "ok" | "d30" | "d7" | "expired";

export function classifyExpiryStatus(
  expiresOnIso: string | null,
  todayIso: string,
  warnDays = 30,
): { level: ExpiryLevel; daysLeft: number | null } {
  if (!expiresOnIso) return { level: "none", daysLeft: null };
  const daysLeft = diffIsoDays(todayIso, expiresOnIso);
  if (daysLeft < 0) return { level: "expired", daysLeft };
  if (daysLeft <= 7) return { level: "d7", daysLeft };
  if (daysLeft <= warnDays) return { level: "d30", daysLeft };
  return { level: "ok", daysLeft };
}

/** OWN-10 D-day calculation for annual inspection and 2027 quality evaluation. */
export function computeAuditDday(input: {
  todayIso: string;
  nextInspectionOn: string | null;
  qualityEvalOn: string | null;
}): {
  inspectionDaysLeft: number | null;
  qualityEvalDaysLeft: number | null;
} {
  return {
    inspectionDaysLeft: input.nextInspectionOn
      ? diffIsoDays(input.todayIso, input.nextInspectionOn)
      : null,
    qualityEvalDaysLeft: input.qualityEvalOn
      ? diffIsoDays(input.todayIso, input.qualityEvalOn)
      : null,
  };
}

/** AU-08 / VC-21 separated accounting rollup with zero-difference integrity assertion. */
export type CashbookRollupRow = {
  serviceTypeId: string | null;
  serviceCode: string;
  serviceName: string;
  govClaimIn: number;
  copayIn: number;
  privateIn: number;
  otherIn: number;
  totalIn: number;
  payrollOut: number;
  operatingOut: number;
  otherOut: number;
  totalOut: number;
  net: number;
  entryCount: number;
};

export type SeparatedAccountingSummary = {
  rows: CashbookRollupRow[];
  grandTotalIn: number;
  grandTotalOut: number;
  grandNet: number;
  sumOfRowsIn: number;
  sumOfRowsOut: number;
  reconciledZeroDiff: boolean;
  evidenceCoveragePercent: number;
};

export function summarizeSeparatedAccounting(
  entries: readonly {
    serviceTypeId: string | null;
    serviceCode: string | null;
    serviceName: string | null;
    direction: "in" | "out";
    category: CashbookCategory;
    amount: number;
    status: "posted" | "voided";
    hasEvidence: boolean;
  }[],
): SeparatedAccountingSummary {
  const posted = entries.filter((e) => e.status === "posted");
  const byKey = new Map<string, CashbookRollupRow>();
  let grandTotalIn = 0;
  let grandTotalOut = 0;
  let withEvidence = 0;

  for (const e of posted) {
    if (e.hasEvidence) withEvidence += 1;
    const key = e.serviceTypeId ?? "__shared__";
    const row = byKey.get(key) ?? {
      serviceTypeId: e.serviceTypeId,
      serviceCode: e.serviceCode ?? "shared_operating",
      serviceName: e.serviceName ?? "공통 운영(기관 공통)",
      govClaimIn: 0,
      copayIn: 0,
      privateIn: 0,
      otherIn: 0,
      totalIn: 0,
      payrollOut: 0,
      operatingOut: 0,
      otherOut: 0,
      totalOut: 0,
      net: 0,
      entryCount: 0,
    };

    if (e.direction === "in") {
      grandTotalIn += e.amount;
      row.totalIn += e.amount;
      if (e.category === "gov_claim") row.govClaimIn += e.amount;
      else if (e.category === "copay") row.copayIn += e.amount;
      else if (e.category === "private") row.privateIn += e.amount;
      else row.otherIn += e.amount;
    } else {
      grandTotalOut += e.amount;
      row.totalOut += e.amount;
      if (e.category === "payroll") row.payrollOut += e.amount;
      else if (e.category === "operating") row.operatingOut += e.amount;
      else row.otherOut += e.amount;
    }
    row.net = row.totalIn - row.totalOut;
    row.entryCount += 1;
    byKey.set(key, row);
  }

  const rows = [...byKey.values()].sort((a, b) => {
    if (a.serviceTypeId === null && b.serviceTypeId !== null) return 1;
    if (a.serviceTypeId !== null && b.serviceTypeId === null) return -1;
    return a.serviceName.localeCompare(b.serviceName, "ko");
  });

  const sumOfRowsIn = rows.reduce((acc, r) => acc + r.totalIn, 0);
  const sumOfRowsOut = rows.reduce((acc, r) => acc + r.totalOut, 0);

  return {
    rows,
    grandTotalIn,
    grandTotalOut,
    grandNet: grandTotalIn - grandTotalOut,
    sumOfRowsIn,
    sumOfRowsOut,
    reconciledZeroDiff: sumOfRowsIn === grandTotalIn && sumOfRowsOut === grandTotalOut,
    evidenceCoveragePercent:
      posted.length === 0 ? 100 : Math.round((withEvidence / posted.length) * 100),
  };
}

/** Escape a CSV cell (RFC 4180) and neutralize formula injection (=, +, -, @). */
export function csvCell(value: string | number | boolean | null | undefined): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function buildCsvUtf8Bom(headers: readonly string[], rows: readonly (readonly (string | number | boolean | null | undefined)[])[]): string {
  const lines = [headers.map(csvCell).join(",")];
  for (const row of rows) {
    lines.push(row.map(csvCell).join(","));
  }
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

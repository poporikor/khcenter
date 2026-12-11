export const PAY_MODES = ["per_session", "revenue_share", "hourly", "mixed"] as const;
export type PayMode = (typeof PAY_MODES)[number];

export const PAYROLL_EVENT_KINDS = [
  "session",
  "cancel",
  "no_show",
  "makeup",
  "substitute",
  "handover",
  "hourly",
  "adjustment",
] as const;
export type PayrollEventKind = (typeof PAYROLL_EVENT_KINDS)[number];

export const PAYROLL_PERIOD_STATUSES = ["open", "review", "closed"] as const;
export type PayrollPeriodStatus = (typeof PAYROLL_PERIOD_STATUSES)[number];

export const SHIFT_KINDS = ["regular", "substitute", "training", "etc"] as const;
export type ShiftKind = (typeof SHIFT_KINDS)[number];

export const ATTENDANCE_SOURCES = ["face_terminal", "nfc", "manual"] as const;
export type AttendanceSource = (typeof ATTENDANCE_SOURCES)[number];

export const DISPUTE_STATUSES = ["open", "accepted", "rejected"] as const;
export type DisputeStatus = (typeof DISPUTE_STATUSES)[number];

export const PERIOD_AXES = ["attribution", "pay"] as const;
export type PeriodAxis = (typeof PERIOD_AXES)[number];

export const FACE_CONFIDENCE_THRESHOLD = 0.85;

export type CustomPayrollItem = {
  code: string;
  label: string;
  kind: "earning" | "deduction";
  defaultAmount: number;
  note: string;
};

export type ServiceRateOverride = {
  sessionUnitAmount: number | null;
  therapistSharePercent: number | null;
};

export type PayrollPolicy = {
  id: string;
  version: number;
  effectiveFrom: string;
  payMode: PayMode;
  defaultSessionUnitAmount: number;
  centerSharePercent: number;
  therapistSharePercent: number;
  hourlyRate: number;
  baseMonthlySalary: number;
  serviceRateOverrides: Record<string, ServiceRateOverride>;
  sameDayCancelCutoffTime: string;
  cancelPayRate: number;
  noShowPayRate: number;
  fixedStandbyAllowance: number;
  makeupOffsetEnabled: boolean;
  requireNoteApproval: boolean;
  closingDay: number;
  paydayDay: number;
  paydayMonthOffset: 0 | 1;
  defaultPeriodAxis: PeriodAxis;
  waitingDeductionMinutes: number;
  breakDeductionMinutes: number;
  deductSessionOverlapFromHourly: boolean;
  customItems: CustomPayrollItem[];
  allowManagerClose: boolean;
  note: string;
  createdAt?: Date;
};

export type StaffPayrollProfile = {
  id: string;
  staffId: string;
  version: number;
  effectiveFrom: string;
  payMode: PayMode | null;
  sessionUnitAmount: number | null;
  centerSharePercent: number | null;
  therapistSharePercent: number | null;
  hourlyRate: number | null;
  baseMonthlySalary: number | null;
  cancelPayRate: number | null;
  noShowPayRate: number | null;
  customItems: CustomPayrollItem[];
  note: string;
  createdAt?: Date;
};

export type EffectivePayrollConfig = {
  policyVersion: number;
  policyEffectiveFrom: string;
  profileVersion: number | null;
  payMode: PayMode;
  sessionUnitAmount: number;
  centerSharePercent: number;
  therapistSharePercent: number;
  hourlyRate: number;
  baseMonthlySalary: number;
  serviceRateOverrides: Record<string, ServiceRateOverride>;
  sameDayCancelCutoffTime: string;
  cancelPayRate: number;
  noShowPayRate: number;
  fixedStandbyAllowance: number;
  makeupOffsetEnabled: boolean;
  requireNoteApproval: boolean;
  waitingDeductionMinutes: number;
  breakDeductionMinutes: number;
  deductSessionOverlapFromHourly: boolean;
  customItems: CustomPayrollItem[];
};

export type PayrollEventSummaryInput = {
  kind: PayrollEventKind;
  payPeriod: string;
  attributionPeriod: string;
  settledAmount: number;
};

export type DualAxisSummary = {
  attributionTotal: number;
  payPeriodTotal: number;
  deferredToOtherPayPeriod: number;
  carriedFromOtherAttribution: number;
  byKind: Record<PayrollEventKind, { count: number; amount: number }>;
};

export type AttendanceLogInput = {
  id: string;
  staffId: string;
  shiftId: string | null;
  kind: "in" | "out";
  occurredAt: Date;
  source: AttendanceSource;
  confidence: number | null;
  verified: boolean;
  adjustReason: string | null;
};

export type ShiftInputRange = {
  id: string;
  staffId: string;
  startsAt: Date;
  endsAt: Date;
};

export type AttendanceAnomalyType =
  | "low_confidence"
  | "unverified"
  | "missing_out"
  | "missing_in"
  | "outside_shift"
  | "duplicate_punch";

export type AttendanceAnomaly = {
  attendanceId: string | null;
  staffId: string;
  dateKey: string;
  type: AttendanceAnomalyType;
  detail: string;
};

export type HourlyWorkSummary = {
  grossMinutes: number;
  deductedWaitingBreakMinutes: number;
  deductedOverlapMinutes: number;
  netMinutes: number;
  hours: number;
  amount: number;
  explanation: string;
  anomalies: AttendanceAnomaly[];
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function isValidDateOnly(value: string) {
  if (!DATE_RE.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function formatKrwPlain(amount: number) {
  const sign = amount < 0 ? "-" : "";
  return `${sign}${Math.abs(Math.round(amount)).toLocaleString("ko-KR")}원`;
}

export function kstDateParts(date: Date): { dateKey: string; timeHHMM: string } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
  const hour = get("hour") === "24" ? "00" : get("hour");
  return {
    dateKey: `${get("year")}-${get("month")}-${get("day")}`,
    timeHHMM: `${hour}:${get("minute")}`,
  };
}

export function resolveStaffPayrollConfig(
  policy: PayrollPolicy,
  profile?: StaffPayrollProfile | null,
): EffectivePayrollConfig {
  const payMode = profile?.payMode ?? policy.payMode;
  const therapistSharePercent = profile?.therapistSharePercent ?? policy.therapistSharePercent;
  const centerSharePercent = profile?.centerSharePercent ?? policy.centerSharePercent;
  const mergedCustomItems = [
    ...(Array.isArray(policy.customItems) ? policy.customItems : []),
    ...(Array.isArray(profile?.customItems) ? profile.customItems : []),
  ];

  return {
    policyVersion: policy.version,
    policyEffectiveFrom: policy.effectiveFrom,
    profileVersion: profile?.version ?? null,
    payMode,
    sessionUnitAmount: profile?.sessionUnitAmount ?? policy.defaultSessionUnitAmount,
    centerSharePercent,
    therapistSharePercent,
    hourlyRate: profile?.hourlyRate ?? policy.hourlyRate,
    baseMonthlySalary: profile?.baseMonthlySalary ?? policy.baseMonthlySalary,
    serviceRateOverrides: policy.serviceRateOverrides ?? {},
    sameDayCancelCutoffTime: policy.sameDayCancelCutoffTime,
    cancelPayRate: profile?.cancelPayRate ?? policy.cancelPayRate,
    noShowPayRate: profile?.noShowPayRate ?? policy.noShowPayRate,
    fixedStandbyAllowance: policy.fixedStandbyAllowance,
    makeupOffsetEnabled: policy.makeupOffsetEnabled,
    requireNoteApproval: policy.requireNoteApproval,
    waitingDeductionMinutes: policy.waitingDeductionMinutes,
    breakDeductionMinutes: policy.breakDeductionMinutes,
    deductSessionOverlapFromHourly: policy.deductSessionOverlapFromHourly,
    customItems: mergedCustomItems,
  };
}

export function computeSessionBaseAmount(
  config: EffectivePayrollConfig,
  serviceCode: string | null | undefined,
  serviceUnitPrice: number | null | undefined,
): { unitAmount: number; basis: string } {
  if (config.payMode === "hourly") {
    return { unitAmount: 0, basis: "시급제(회기 별도 미산정)" };
  }

  const override = serviceCode ? config.serviceRateOverrides[serviceCode] : undefined;
  if (config.payMode === "revenue_share") {
    const share = override?.therapistSharePercent ?? config.therapistSharePercent;
    const price = Math.max(0, serviceUnitPrice ?? 0);
    if (price > 0) {
      const amount = Math.round((price * share) / 100);
      return {
        unitAmount: amount,
        basis: `매출 ${formatKrwPlain(price)} × ${share}%`,
      };
    }
    const fallback = override?.sessionUnitAmount ?? config.sessionUnitAmount;
    return { unitAmount: fallback, basis: `기본 단가 ${formatKrwPlain(fallback)}` };
  }

  // per_session or mixed
  if (override?.sessionUnitAmount !== null && override?.sessionUnitAmount !== undefined) {
    return {
      unitAmount: override.sessionUnitAmount,
      basis: `사업 단가 ${formatKrwPlain(override.sessionUnitAmount)}`,
    };
  }
  if (
    override?.therapistSharePercent !== null &&
    override?.therapistSharePercent !== undefined &&
    (serviceUnitPrice ?? 0) > 0
  ) {
    const price = serviceUnitPrice ?? 0;
    const amount = Math.round((price * override.therapistSharePercent) / 100);
    return {
      unitAmount: amount,
      basis: `매출 ${formatKrwPlain(price)} × ${override.therapistSharePercent}%`,
    };
  }
  return {
    unitAmount: config.sessionUnitAmount,
    basis: `회기 단가 ${formatKrwPlain(config.sessionUnitAmount)}`,
  };
}

export function isSameDayCancel(
  sessionStartAt: Date,
  canceledAt: Date,
  cutoffTimeHHMM: string,
): boolean {
  const session = kstDateParts(sessionStartAt);
  const canceled = kstDateParts(canceledAt);
  if (canceled.dateKey > session.dateKey) return true;
  if (canceled.dateKey < session.dateKey) return false;
  return canceled.timeHHMM >= cutoffTimeHHMM;
}

export type CalculatedSessionEvent = {
  kind: "session" | "cancel" | "no_show" | "makeup";
  quantity: number;
  unitAmount: number;
  settledAmount: number;
  explanation: string;
  noteWarning: string | null;
  heldByNoteApproval: boolean;
  policySnapshot: Record<string, unknown>;
};

export function calculateSessionEvent(input: {
  config: EffectivePayrollConfig;
  appointmentStatus: "done" | "canceled" | "no_show";
  appointmentKind: "regular" | "single" | "makeup";
  clientName: string;
  serviceCode?: string | null;
  serviceUnitPrice?: number | null;
  noteApproved: boolean;
  sessionStartAt: Date;
  canceledAt?: Date | null;
}): CalculatedSessionEvent | null {
  const { config } = input;
  if (config.payMode === "hourly") return null;

  const { unitAmount, basis } = computeSessionBaseAmount(
    config,
    input.serviceCode,
    input.serviceUnitPrice,
  );

  const baseSnapshot: Record<string, unknown> = {
    policyVersion: config.policyVersion,
    profileVersion: config.profileVersion,
    payMode: config.payMode,
    unitAmount,
    centerSharePercent: config.centerSharePercent,
    therapistSharePercent: config.therapistSharePercent,
    sameDayCancelCutoffTime: config.sameDayCancelCutoffTime,
    cancelPayRate: config.cancelPayRate,
    noShowPayRate: config.noShowPayRate,
    fixedStandbyAllowance: config.fixedStandbyAllowance,
    requireNoteApproval: config.requireNoteApproval,
  };

  if (input.appointmentStatus === "done") {
    const kind = input.appointmentKind === "makeup" ? "makeup" : "session";
    const label = kind === "makeup" ? "보강 완료" : "회기 완료";
    let noteWarning: string | null = null;
    let heldByNoteApproval = false;
    let settledAmount = unitAmount;

    if (!input.noteApproved) {
      if (config.requireNoteApproval) {
        heldByNoteApproval = true;
        settledAmount = 0;
        noteWarning = "일지 미승인(지급 보류: 일지 승인 조건 ON)";
      } else {
        noteWarning = "일지 미승인(정책 OFF: 경고만 표시)";
      }
    }

    const explanation = heldByNoteApproval
      ? `${label}(${input.clientName}) 일지 미승인으로 지급 보류 (예정 ${formatKrwPlain(unitAmount)})`
      : `${label}(${input.clientName}, ${basis}) 1건 ${formatKrwPlain(settledAmount)}`;

    return {
      kind,
      quantity: 1,
      unitAmount,
      settledAmount,
      explanation,
      noteWarning,
      heldByNoteApproval,
      policySnapshot: baseSnapshot,
    };
  }

  if (input.appointmentStatus === "canceled") {
    const canceledAt = input.canceledAt ?? input.sessionStartAt;
    if (!isSameDayCancel(input.sessionStartAt, canceledAt, config.sameDayCancelCutoffTime)) {
      return null;
    }
    const settledAmount =
      config.fixedStandbyAllowance > 0
        ? config.fixedStandbyAllowance
        : Math.round((unitAmount * config.cancelPayRate) / 100);
    if (settledAmount <= 0) return null;

    const explanation =
      config.fixedStandbyAllowance > 0
        ? `당일취소 대기수당 1건 ${formatKrwPlain(settledAmount)} (${input.clientName})`
        : `당일취소 ${config.cancelPayRate}% 1건 ${formatKrwPlain(settledAmount)} (${input.clientName})`;
    return {
      kind: "cancel",
      quantity: 1,
      unitAmount,
      settledAmount,
      explanation,
      noteWarning: null,
      heldByNoteApproval: false,
      policySnapshot: baseSnapshot,
    };
  }

  // no_show
  const settledAmount =
    config.fixedStandbyAllowance > 0
      ? config.fixedStandbyAllowance
      : Math.round((unitAmount * config.noShowPayRate) / 100);
  if (settledAmount <= 0) return null;

  const explanation =
    config.fixedStandbyAllowance > 0
      ? `노쇼 대기수당 1건 ${formatKrwPlain(settledAmount)} (${input.clientName})`
      : `노쇼 ${config.noShowPayRate}% 1건 ${formatKrwPlain(settledAmount)} (${input.clientName})`;

  return {
    kind: "no_show",
    quantity: 1,
    unitAmount,
    settledAmount,
    explanation,
    noteWarning: null,
    heldByNoteApproval: false,
    policySnapshot: baseSnapshot,
  };
}

export function calculateMakeupOffset(input: {
  cancelEventId: string;
  cancelSettledAmount: number;
  makeupDateLabel: string;
}): {
  kind: "adjustment";
  offsetOfEventId: string;
  settledAmount: number;
  explanation: string;
} {
  const offset = -Math.abs(Math.round(input.cancelSettledAmount));
  return {
    kind: "adjustment",
    offsetOfEventId: input.cancelEventId,
    settledAmount: offset,
    explanation: `취소수당 상계 ${formatKrwPlain(offset)}(${input.makeupDateLabel} 보강 완료)`,
  };
}

export function formatSubstituteExplanation(
  kind: "substitute" | "handover",
  fromStaffName: string,
  toStaffName: string,
  amount: number,
) {
  const prefix = kind === "substitute" ? "대타" : "리퍼";
  return `${prefix}(${fromStaffName}→${toStaffName}) 귀속: ${toStaffName} ${formatKrwPlain(amount)}`;
}

export function calculateHourlyWork(input: {
  attendance: AttendanceLogInput[];
  shifts: ShiftInputRange[];
  sessionMinutesInPeriod: number;
  config: EffectivePayrollConfig;
}): HourlyWorkSummary {
  const sorted = [...input.attendance].sort(
    (a, b) => a.occurredAt.getTime() - b.occurredAt.getTime(),
  );
  const anomalies: AttendanceAnomaly[] = [];
  const byDay = new Map<string, AttendanceLogInput[]>();
  const shiftsByDay = new Map<string, ShiftInputRange[]>();

  for (const shift of input.shifts) {
    const key = kstDateParts(shift.startsAt).dateKey;
    const list = shiftsByDay.get(key) ?? [];
    list.push(shift);
    shiftsByDay.set(key, list);
  }

  for (let i = 0; i < sorted.length; i += 1) {
    const entry = sorted[i];
    const { dateKey, timeHHMM } = kstDateParts(entry.occurredAt);
    const list = byDay.get(dateKey) ?? [];
    list.push(entry);
    byDay.set(dateKey, list);

    if (
      entry.source === "face_terminal" &&
      entry.confidence !== null &&
      entry.confidence < FACE_CONFIDENCE_THRESHOLD
    ) {
      anomalies.push({
        attendanceId: entry.id,
        staffId: entry.staffId,
        dateKey,
        type: "low_confidence",
        detail: `얼굴인식 신뢰도 낮음(${Math.round(entry.confidence * 100)}%, 기준 ${Math.round(FACE_CONFIDENCE_THRESHOLD * 100)}%)`,
      });
    } else if (!entry.verified) {
      anomalies.push({
        attendanceId: entry.id,
        staffId: entry.staffId,
        dateKey,
        type: "unverified",
        detail: `확인 대기 출퇴근 기록(${timeHHMM})`,
      });
    }

    if (i > 0) {
      const prev = sorted[i - 1];
      const diffMinutes = (entry.occurredAt.getTime() - prev.occurredAt.getTime()) / 60000;
      if (prev.kind === entry.kind && diffMinutes <= 10) {
        anomalies.push({
          attendanceId: entry.id,
          staffId: entry.staffId,
          dateKey,
          type: "duplicate_punch",
          detail: `10분 이내 동일 ${entry.kind === "in" ? "출근" : "퇴근"} 중복 인식(${timeHHMM})`,
        });
      }
    }

    const dayShifts = shiftsByDay.get(dateKey);
    if (dayShifts && dayShifts.length > 0) {
      const withinAnyShift = dayShifts.some((shift) => {
        const startBound = shift.startsAt.getTime() - 60 * 60000;
        const endBound = shift.endsAt.getTime() + 60 * 60000;
        const ts = entry.occurredAt.getTime();
        return ts >= startBound && ts <= endBound;
      });
      if (!withinAnyShift) {
        anomalies.push({
          attendanceId: entry.id,
          staffId: entry.staffId,
          dateKey,
          type: "outside_shift",
          detail: `예정 근무표 범위 밖 인식(${timeHHMM})`,
        });
      }
    }
  }

  let grossMinutes = 0;
  let deductedWaitingBreakMinutes = 0;
  const perDayDeduction =
    Math.max(0, input.config.waitingDeductionMinutes) +
    Math.max(0, input.config.breakDeductionMinutes);

  for (const [dateKey, entries] of byDay.entries()) {
    let openIn: AttendanceLogInput | null = null;
    let dayGross = 0;

    for (const entry of entries) {
      if (entry.kind === "in") {
        if (openIn) {
          anomalies.push({
            attendanceId: openIn.id,
            staffId: openIn.staffId,
            dateKey,
            type: "missing_out",
            detail: `퇴근 기록 누락(${dateKey})`,
          });
        }
        openIn = entry;
      } else {
        if (!openIn) {
          anomalies.push({
            attendanceId: entry.id,
            staffId: entry.staffId,
            dateKey,
            type: "missing_in",
            detail: `출근 기록 누락(${dateKey})`,
          });
        } else {
          const mins = Math.max(
            0,
            Math.round((entry.occurredAt.getTime() - openIn.occurredAt.getTime()) / 60000),
          );
          dayGross += mins;
          openIn = null;
        }
      }
    }

    if (openIn) {
      anomalies.push({
        attendanceId: openIn.id,
        staffId: openIn.staffId,
        dateKey,
        type: "missing_out",
        detail: `퇴근 기록 누락(${dateKey})`,
      });
    }

    if (dayGross > 0) {
      grossMinutes += dayGross;
      deductedWaitingBreakMinutes += Math.min(dayGross, perDayDeduction);
    }
  }

  const afterWaitingBreak = Math.max(0, grossMinutes - deductedWaitingBreakMinutes);
  const deductedOverlapMinutes = input.config.deductSessionOverlapFromHourly
    ? Math.min(afterWaitingBreak, Math.max(0, Math.round(input.sessionMinutesInPeriod)))
    : 0;
  const netMinutes = Math.max(0, afterWaitingBreak - deductedOverlapMinutes);
  const hours = Math.round((netMinutes / 60) * 100) / 100;
  const amount = Math.round((netMinutes / 60) * input.config.hourlyRate);

  const deductionNotes: string[] = [];
  if (deductedWaitingBreakMinutes > 0) {
    deductionNotes.push(`대기·휴게 -${deductedWaitingBreakMinutes}분`);
  }
  if (deductedOverlapMinutes > 0) {
    deductionNotes.push(`회기 중복 -${deductedOverlapMinutes}분`);
  }
  const suffix = deductionNotes.length > 0 ? ` (${deductionNotes.join(", ")})` : "";
  const explanation = `시급 근무 ${hours}시간 × ${formatKrwPlain(input.config.hourlyRate)} = ${formatKrwPlain(amount)}${suffix}`;

  return {
    grossMinutes,
    deductedWaitingBreakMinutes,
    deductedOverlapMinutes,
    netMinutes,
    hours,
    amount,
    explanation,
    anomalies,
  };
}

export function summarizeDualAxis(
  events: PayrollEventSummaryInput[],
  monthKey: string,
): DualAxisSummary {
  const periodStart = `${monthKey}-01`;
  const byKind = Object.fromEntries(
    PAYROLL_EVENT_KINDS.map((kind) => [kind, { count: 0, amount: 0 }]),
  ) as Record<PayrollEventKind, { count: number; amount: number }>;

  let attributionTotal = 0;
  let payPeriodTotal = 0;
  let deferredToOtherPayPeriod = 0;
  let carriedFromOtherAttribution = 0;

  for (const event of events) {
    const inAttr = event.attributionPeriod === periodStart;
    const inPay = event.payPeriod === periodStart;
    if (inAttr) {
      attributionTotal += event.settledAmount;
      byKind[event.kind].count += 1;
      byKind[event.kind].amount += event.settledAmount;
      if (!inPay) deferredToOtherPayPeriod += event.settledAmount;
    }
    if (inPay) {
      payPeriodTotal += event.settledAmount;
      if (!inAttr) carriedFromOtherAttribution += event.settledAmount;
    }
  }

  return {
    attributionTotal,
    payPeriodTotal,
    deferredToOtherPayPeriod,
    carriedFromOtherAttribution,
    byKind,
  };
}

export function calculatePeriodScheduleDates(
  monthKey: string,
  closingDay: number,
  paydayDay: number,
  paydayMonthOffset: 0 | 1,
): { closingDate: string; paydayDate: string } {
  const [year, month] = monthKey.split("-").map(Number);
  const lastDayOfClosingMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const actualClosingDay =
    closingDay === 0 ? lastDayOfClosingMonth : Math.min(Math.max(closingDay, 1), lastDayOfClosingMonth);
  const closingDate = `${year}-${String(month).padStart(2, "0")}-${String(actualClosingDay).padStart(2, "0")}`;

  const payMonthDate = new Date(Date.UTC(year, month - 1 + paydayMonthOffset, 1));
  const payYear = payMonthDate.getUTCFullYear();
  const payMonth = payMonthDate.getUTCMonth() + 1;
  const lastDayOfPayMonth = new Date(Date.UTC(payYear, payMonth, 0)).getUTCDate();
  const actualPayday = Math.min(Math.max(paydayDay, 1), lastDayOfPayMonth);
  const paydayDate = `${payYear}-${String(payMonth).padStart(2, "0")}-${String(actualPayday).padStart(2, "0")}`;

  return { closingDate, paydayDate };
}

export function sumCustomItems(items: CustomPayrollItem[]): {
  earnings: number;
  deductions: number;
  net: number;
} {
  let earnings = 0;
  let deductions = 0;
  for (const item of items) {
    const amount = Math.max(0, Math.round(item.defaultAmount));
    if (item.kind === "deduction") deductions += amount;
    else earnings += amount;
  }
  return { earnings, deductions, net: earnings - deductions };
}

export type PolicyFormInput = {
  effectiveFrom: string;
  payMode: string;
  defaultSessionUnitAmount: string;
  centerSharePercent: string;
  therapistSharePercent: string;
  hourlyRate: string;
  baseMonthlySalary: string;
  sameDayCancelCutoffTime: string;
  cancelPayRate: string;
  noShowPayRate: string;
  fixedStandbyAllowance: string;
  closingDay: string;
  paydayDay: string;
  paydayMonthOffset: string;
  defaultPeriodAxis: string;
  waitingDeductionMinutes: string;
  breakDeductionMinutes: string;
  customItems: { label: string; kind: string; defaultAmount: string; note: string }[];
  note: string;
};

function isNonNegativeInt(value: string, max = 100_000_000) {
  if (!/^\d+$/.test(value)) return false;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= 0 && parsed <= max;
}

export function validatePolicyInput(input: PolicyFormInput): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!isValidDateOnly(input.effectiveFrom)) errors.effectiveFrom = "effectiveFrom";
  if (!(PAY_MODES as readonly string[]).includes(input.payMode)) errors.payMode = "payMode";
  if (!isNonNegativeInt(input.defaultSessionUnitAmount, 5_000_000)) {
    errors.defaultSessionUnitAmount = "unitAmount";
  }
  if (!isNonNegativeInt(input.centerSharePercent, 100)) {
    errors.centerSharePercent = "sharePercent";
  }
  if (!isNonNegativeInt(input.therapistSharePercent, 100)) {
    errors.therapistSharePercent = "sharePercent";
  }
  if (
    !errors.centerSharePercent &&
    !errors.therapistSharePercent &&
    Number(input.centerSharePercent) + Number(input.therapistSharePercent) !== 100
  ) {
    errors.therapistSharePercent = "shareSum";
  }
  if (!isNonNegativeInt(input.hourlyRate, 1_000_000)) errors.hourlyRate = "hourlyRate";
  if (!isNonNegativeInt(input.baseMonthlySalary, 50_000_000)) {
    errors.baseMonthlySalary = "baseMonthlySalary";
  }
  if (!TIME_RE.test(input.sameDayCancelCutoffTime)) {
    errors.sameDayCancelCutoffTime = "cutoffTime";
  }
  if (!isNonNegativeInt(input.cancelPayRate, 100)) errors.cancelPayRate = "payRate";
  if (!isNonNegativeInt(input.noShowPayRate, 100)) errors.noShowPayRate = "payRate";
  if (!isNonNegativeInt(input.fixedStandbyAllowance, 1_000_000)) {
    errors.fixedStandbyAllowance = "unitAmount";
  }
  if (!isNonNegativeInt(input.closingDay, 31)) errors.closingDay = "closingDay";
  if (!isNonNegativeInt(input.paydayDay, 31) || Number(input.paydayDay) < 1) {
    errors.paydayDay = "paydayDay";
  }
  if (input.paydayMonthOffset !== "0" && input.paydayMonthOffset !== "1") {
    errors.paydayMonthOffset = "paydayOffset";
  }
  if (!(PERIOD_AXES as readonly string[]).includes(input.defaultPeriodAxis)) {
    errors.defaultPeriodAxis = "periodAxis";
  }
  if (!isNonNegativeInt(input.waitingDeductionMinutes, 480)) {
    errors.waitingDeductionMinutes = "deductionMinutes";
  }
  if (!isNonNegativeInt(input.breakDeductionMinutes, 480)) {
    errors.breakDeductionMinutes = "deductionMinutes";
  }
  if (input.note.length > 500) errors.note = "noteTooLong";

  for (const item of input.customItems) {
    const hasAny =
      item.label.trim() !== "" || item.defaultAmount.trim() !== "" || item.note.trim() !== "";
    if (!hasAny) continue;
    if (!item.label.trim() || item.label.trim().length > 60) {
      errors.customItems = "customItems";
      break;
    }
    if (item.kind !== "earning" && item.kind !== "deduction") {
      errors.customItems = "customItems";
      break;
    }
    if (!isNonNegativeInt(item.defaultAmount || "0", 50_000_000)) {
      errors.customItems = "customItems";
      break;
    }
  }

  return errors;
}

export function parseCustomItems(
  rows: { label: string; kind: string; defaultAmount: string; note: string }[],
): CustomPayrollItem[] {
  return rows
    .filter((row) => row.label.trim() !== "")
    .map((row, index) => ({
      code: `custom_${index + 1}`,
      label: row.label.trim(),
      kind: row.kind === "deduction" ? "deduction" : "earning",
      defaultAmount: Number(row.defaultAmount || "0"),
      note: row.note.trim(),
    }));
}

export function parseServiceRateOverrides(
  rows: { code: string; sessionUnitAmount: string; therapistSharePercent: string }[],
): Record<string, ServiceRateOverride> {
  const result: Record<string, ServiceRateOverride> = {};
  for (const row of rows) {
    const code = row.code.trim();
    if (!code) continue;
    const unit =
      row.sessionUnitAmount.trim() !== "" && isNonNegativeInt(row.sessionUnitAmount.trim(), 5_000_000)
        ? Number(row.sessionUnitAmount.trim())
        : null;
    const share =
      row.therapistSharePercent.trim() !== "" &&
      isNonNegativeInt(row.therapistSharePercent.trim(), 100)
        ? Number(row.therapistSharePercent.trim())
        : null;
    if (unit !== null || share !== null) {
      result[code] = { sessionUnitAmount: unit, therapistSharePercent: share };
    }
  }
  return result;
}

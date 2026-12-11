"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireManager, requireSession } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { isMonthKey, monthBounds, shiftMonthKey } from "@/lib/billing-rules";
import { withSession } from "@/lib/db";
import { getEffectivePolicyOnDate, syncPeriodEventsInTx } from "@/lib/payroll";
import {
  ATTENDANCE_SOURCES,
  FACE_CONFIDENCE_THRESHOLD,
  formatKrwPlain,
  formatSubstituteExplanation,
  PAY_MODES,
  PAYROLL_EVENT_KINDS,
  parseCustomItems,
  parseServiceRateOverrides,
  SHIFT_KINDS,
  summarizeDualAxis,
  validatePolicyInput,
  type PayrollEventKind,
} from "@/lib/payroll-rules";
import { isUuid, todayIso, type FormState } from "@/lib/validation";

const text = (formData: FormData, key: string) => String(formData.get(key) ?? "").trim();

const isDateOnly = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

const isTimeHHMM = (value: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

const POLICY_ERROR_TEXT: Record<string, string> = {
  effectiveFrom: "적용일을 YYYY-MM-DD 형식으로 입력해 주세요.",
  payMode: "급여 방식을 선택해 주세요.",
  unitAmount: "단가/수당은 0원 이상 정수로 입력해 주세요.",
  sharePercent: "배분율은 0~100 사이 정수로 입력해 주세요.",
  shareSum: "센터 배분율과 치료사 배분율의 합은 100%여야 합니다.",
  hourlyRate: "시급은 0~1,000,000원 사이 정수로 입력해 주세요.",
  baseMonthlySalary: "고정급은 0~50,000,000원 사이 정수로 입력해 주세요.",
  cutoffTime: "당일취소 기준 시각은 HH:MM(예: 00:00, 09:00) 형식으로 입력해 주세요.",
  payRate: "지급률은 0~100% 사이 정수로 입력해 주세요.",
  closingDay: "마감일은 0(말일) 또는 1~31 사이 숫자로 입력해 주세요.",
  paydayDay: "지급일은 1~31 사이 숫자로 입력해 주세요.",
  paydayOffset: "지급월 기준을 선택해 주세요.",
  periodAxis: "기본 마감 축을 선택해 주세요.",
  deductionMinutes: "차감 시간은 0~480분 사이 정수로 입력해 주세요.",
  noteTooLong: "메모는 500자 이내로 입력해 주세요.",
  customItems: "커스텀 항목의 이름(60자 이내)·구분·금액을 확인해 주세요.",
};

function dbErrorMessage(error: unknown, fallback: string) {
  const code = (error as { code?: string }).code;
  const message = String((error as Error).message ?? "");
  if (message.includes("closed payroll period")) {
    return "마감된 기간의 원장 행은 수정할 수 없습니다. 정정(adjustment) 행을 추가해 주세요.";
  }
  if (code === "23505") {
    if (message.includes("effective_from")) {
      return "같은 적용일의 버전이 이미 존재합니다. 다른 적용일을 입력해 주세요.";
    }
    if (message.includes("offset")) {
      return "이미 보강 상계가 처리된 취소·노쇼 행입니다(상계는 1회만 가능).";
    }
    if (message.includes("device_dedup")) {
      return "같은 단말기·시각의 중복 출퇴근 기록입니다.";
    }
    return "이미 동일한 항목이 등록되어 있습니다.";
  }
  if (code === "23514") return "입력값이 허용 범위를 벗어났습니다. 값을 다시 확인해 주세요.";
  if (code === "42501") return "권한이 없거나 마감 기간 불변 정책에 의해 차단되었습니다.";
  return fallback;
}

export async function savePayrollPolicy(_prev: FormState, formData: FormData): Promise<FormState> {
  const session = await requireManager();

  const customLabels = formData.getAll("custom_label").map(String);
  const customKinds = formData.getAll("custom_kind").map(String);
  const customAmounts = formData.getAll("custom_amount").map(String);
  const customNotes = formData.getAll("custom_note").map(String);
  const customItemRows = customLabels.map((label, idx) => ({
    label,
    kind: customKinds[idx] ?? "earning",
    defaultAmount: customAmounts[idx] ?? "0",
    note: customNotes[idx] ?? "",
  }));

  const serviceCodes = formData.getAll("override_code").map(String);
  const serviceUnits = formData.getAll("override_unit").map(String);
  const serviceShares = formData.getAll("override_share").map(String);
  const overrideRows = serviceCodes.map((code, idx) => ({
    code,
    sessionUnitAmount: serviceUnits[idx] ?? "",
    therapistSharePercent: serviceShares[idx] ?? "",
  }));

  const input = {
    effectiveFrom: text(formData, "effective_from") || todayIso(),
    payMode: text(formData, "pay_mode"),
    defaultSessionUnitAmount: text(formData, "default_session_unit_amount") || "0",
    centerSharePercent: text(formData, "center_share_percent") || "50",
    therapistSharePercent: text(formData, "therapist_share_percent") || "50",
    hourlyRate: text(formData, "hourly_rate") || "0",
    baseMonthlySalary: text(formData, "base_monthly_salary") || "0",
    sameDayCancelCutoffTime: text(formData, "same_day_cancel_cutoff_time") || "00:00",
    cancelPayRate: text(formData, "cancel_pay_rate") || "50",
    noShowPayRate: text(formData, "no_show_pay_rate") || "50",
    fixedStandbyAllowance: text(formData, "fixed_standby_allowance") || "0",
    closingDay: text(formData, "closing_day") || "0",
    paydayDay: text(formData, "payday_day") || "10",
    paydayMonthOffset: text(formData, "payday_month_offset") || "1",
    defaultPeriodAxis: text(formData, "default_period_axis") || "attribution",
    waitingDeductionMinutes: text(formData, "waiting_deduction_minutes") || "0",
    breakDeductionMinutes: text(formData, "break_deduction_minutes") || "0",
    customItems: customItemRows,
    note: text(formData, "note"),
  };

  const rawErrors = validatePolicyInput(input);
  if (Object.keys(rawErrors).length > 0) {
    return {
      errors: Object.fromEntries(
        Object.entries(rawErrors).map(([k, v]) => [k, POLICY_ERROR_TEXT[v] ?? v]),
      ),
    };
  }

  const makeupOffsetEnabled = formData.get("makeup_offset_enabled") === "on";
  const requireNoteApproval = formData.get("require_note_approval") === "on";
  const deductSessionOverlapFromHourly = formData.get("deduct_session_overlap_from_hourly") === "on";
  const allowManagerClose = formData.get("allow_manager_close") === "on";
  const parsedCustomItems = parseCustomItems(customItemRows);
  const parsedOverrides = parseServiceRateOverrides(overrideRows);

  try {
    await withSession(session, async (db) => {
      const next = await db.query<{ version: number }>(
        "SELECT coalesce(max(version), 0) + 1 AS version FROM payroll_policy_versions",
      );
      const created = await db.query<{ id: string }>(
        `INSERT INTO payroll_policy_versions (
           tenant_id, version, effective_from, pay_mode, default_session_unit_amount,
           center_share_percent, therapist_share_percent, hourly_rate, base_monthly_salary,
           service_rate_overrides, same_day_cancel_cutoff_time, cancel_pay_rate, no_show_pay_rate,
           fixed_standby_allowance, makeup_offset_enabled, require_note_approval,
           closing_day, payday_day, payday_month_offset, default_period_axis,
           waiting_deduction_minutes, break_deduction_minutes, deduct_session_overlap_from_hourly,
           custom_items, allow_manager_close, note, created_by
         ) VALUES (
           $1, $2, $3::date, $4, $5, $6, $7, $8, $9, $10::jsonb, $11, $12, $13, $14,
           $15, $16, $17, $18, $19, $20, $21, $22, $23, $24::jsonb, $25, $26, $27
         ) RETURNING id`,
        [
          session.tenantId,
          next.rows[0].version,
          input.effectiveFrom,
          input.payMode,
          Number(input.defaultSessionUnitAmount),
          Number(input.centerSharePercent),
          Number(input.therapistSharePercent),
          Number(input.hourlyRate),
          Number(input.baseMonthlySalary),
          JSON.stringify(parsedOverrides),
          input.sameDayCancelCutoffTime,
          Number(input.cancelPayRate),
          Number(input.noShowPayRate),
          Number(input.fixedStandbyAllowance),
          makeupOffsetEnabled,
          requireNoteApproval,
          Number(input.closingDay),
          Number(input.paydayDay),
          Number(input.paydayMonthOffset),
          input.defaultPeriodAxis,
          Number(input.waitingDeductionMinutes),
          Number(input.breakDeductionMinutes),
          deductSessionOverlapFromHourly,
          JSON.stringify(parsedCustomItems),
          allowManagerClose,
          input.note,
          session.userId,
        ],
      );

      await writeAudit(db, session, {
        action: "payroll.policy.create",
        entity: "payroll_policy_version",
        entityId: created.rows[0].id,
        summary: `급여 정책 v${next.rows[0].version} 등록 (적용일 ${input.effectiveFrom}, 방식 ${input.payMode})`,
        detail: {
          version: next.rows[0].version,
          effectiveFrom: input.effectiveFrom,
          payMode: input.payMode,
          cancelPayRate: Number(input.cancelPayRate),
          requireNoteApproval,
        },
      });
    });
  } catch (error) {
    return { errors: { form: dbErrorMessage(error, "급여 정책을 저장하지 못했습니다.") } };
  }

  revalidatePath("/payroll");
  revalidatePath("/payroll/settings");
  redirect("/payroll/settings?saved=policy");
}

export async function saveStaffPayrollProfile(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const session = await requireManager();
  const staffId = text(formData, "staff_id");
  const effectiveFrom = text(formData, "effective_from") || todayIso();
  const payMode = text(formData, "pay_mode");
  const sessionUnitAmount = text(formData, "session_unit_amount");
  const centerShare = text(formData, "center_share_percent");
  const therapistShare = text(formData, "therapist_share_percent");
  const hourlyRate = text(formData, "hourly_rate");
  const baseMonthlySalary = text(formData, "base_monthly_salary");
  const cancelPayRate = text(formData, "cancel_pay_rate");
  const noShowPayRate = text(formData, "no_show_pay_rate");
  const note = text(formData, "note");

  const errors: Record<string, string> = {};
  if (!isUuid(staffId)) errors.staffId = "치료사를 선택해 주세요.";
  if (!isDateOnly(effectiveFrom)) errors.effectiveFrom = POLICY_ERROR_TEXT.effectiveFrom;
  if (payMode && !(PAY_MODES as readonly string[]).includes(payMode)) {
    errors.payMode = POLICY_ERROR_TEXT.payMode;
  }
  const optionalInt = (raw: string, max: number, field: string, msg: string) => {
    if (!raw) return null;
    if (!/^\d+$/.test(raw) || Number(raw) > max) {
      errors[field] = msg;
      return null;
    }
    return Number(raw);
  };
  const parsedUnit = optionalInt(sessionUnitAmount, 5_000_000, "sessionUnitAmount", POLICY_ERROR_TEXT.unitAmount);
  const parsedCenter = optionalInt(centerShare, 100, "centerSharePercent", POLICY_ERROR_TEXT.sharePercent);
  const parsedTherapist = optionalInt(therapistShare, 100, "therapistSharePercent", POLICY_ERROR_TEXT.sharePercent);
  if ((parsedCenter !== null) !== (parsedTherapist !== null)) {
    errors.therapistSharePercent = "센터·치료사 배분율은 둘 다 입력하거나 둘 다 비워 주세요.";
  } else if (parsedCenter !== null && parsedTherapist !== null && parsedCenter + parsedTherapist !== 100) {
    errors.therapistSharePercent = POLICY_ERROR_TEXT.shareSum;
  }
  const parsedHourly = optionalInt(hourlyRate, 1_000_000, "hourlyRate", POLICY_ERROR_TEXT.hourlyRate);
  const parsedBase = optionalInt(baseMonthlySalary, 50_000_000, "baseMonthlySalary", POLICY_ERROR_TEXT.baseMonthlySalary);
  const parsedCancel = optionalInt(cancelPayRate, 100, "cancelPayRate", POLICY_ERROR_TEXT.payRate);
  const parsedNoShow = optionalInt(noShowPayRate, 100, "noShowPayRate", POLICY_ERROR_TEXT.payRate);
  if (note.length > 300) errors.note = "메모는 300자 이내로 입력해 주세요.";
  if (Object.keys(errors).length > 0) return { errors };

  try {
    await withSession(session, async (db) => {
      const next = await db.query<{ version: number }>(
        "SELECT coalesce(max(version), 0) + 1 AS version FROM staff_payroll_profiles WHERE staff_id = $1",
        [staffId],
      );
      const created = await db.query<{ id: string }>(
        `INSERT INTO staff_payroll_profiles (
           tenant_id, staff_id, version, effective_from, pay_mode, session_unit_amount,
           center_share_percent, therapist_share_percent, hourly_rate, base_monthly_salary,
           cancel_pay_rate, no_show_pay_rate, note, created_by
         ) VALUES ($1, $2, $3, $4::date, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
         RETURNING id`,
        [
          session.tenantId,
          staffId,
          next.rows[0].version,
          effectiveFrom,
          payMode || null,
          parsedUnit,
          parsedCenter,
          parsedTherapist,
          parsedHourly,
          parsedBase,
          parsedCancel,
          parsedNoShow,
          note,
          session.userId,
        ],
      );
      await writeAudit(db, session, {
        action: "payroll.staff_profile.create",
        entity: "staff_payroll_profile",
        entityId: created.rows[0].id,
        summary: `치료사 개별 급여 기준 v${next.rows[0].version} 등록 (적용일 ${effectiveFrom})`,
        detail: { staffId, effectiveFrom, payMode: payMode || null },
      });
    });
  } catch (error) {
    return { errors: { form: dbErrorMessage(error, "치료사 개별 기준을 저장하지 못했습니다.") } };
  }

  revalidatePath("/payroll");
  revalidatePath("/payroll/settings");
  redirect("/payroll/settings?saved=staff");
}

export async function syncPayrollPeriodAction(formData: FormData) {
  const session = await requireManager();
  const month = text(formData, "month");
  if (!isMonthKey(month)) redirect("/payroll?error=month");

  let result = { createdCount: 0, offsetCount: 0, heldCount: 0 };
  try {
    result = await withSession(session, async (db) => {
      const synced = await syncPeriodEventsInTx(db, session, month);
      await writeAudit(db, session, {
        action: "payroll.period.sync",
        entity: "payroll_period",
        entityId: null,
        summary: `${month} 원장 후보 산출 (신규 ${synced.createdCount}건, 상계 ${synced.offsetCount}건, 일지 보류 ${synced.heldCount}건)`,
        detail: { month, ...synced },
      });
      return synced;
    });
  } catch (error) {
    const msg = String((error as Error).message ?? "");
    if (msg === "CLOSED_PERIOD") redirect(`/payroll?month=${month}&error=closed`);
    redirect(`/payroll?month=${month}&error=sync`);
  }

  revalidatePath("/payroll");
  revalidatePath("/");
  redirect(
    `/payroll?month=${month}&saved=synced&created=${result.createdCount}&offsets=${result.offsetCount}`,
  );
}

export async function addPayrollEvent(_prev: FormState, formData: FormData): Promise<FormState> {
  const session = await requireManager();
  const staffId = text(formData, "staff_id");
  const kind = text(formData, "kind");
  const attrMonth = text(formData, "attribution_month");
  const payMonth = text(formData, "pay_month") || attrMonth;
  const quantityRaw = text(formData, "quantity") || "1";
  const unitAmountRaw = text(formData, "unit_amount");
  const settledAmountRaw = text(formData, "settled_amount");
  const originalStaffId = text(formData, "original_staff_id");
  const offsetOfEventId = text(formData, "offset_of_event_id");
  let explanation = text(formData, "explanation");

  const errors: Record<string, string> = {};
  if (!isUuid(staffId)) errors.staffId = "귀속 치료사를 선택해 주세요.";
  if (!(PAYROLL_EVENT_KINDS as readonly string[]).includes(kind)) {
    errors.kind = "항목 구분을 선택해 주세요.";
  }
  if (!isMonthKey(attrMonth)) errors.attributionMonth = "귀속월을 확인해 주세요.";
  if (!isMonthKey(payMonth)) errors.payMonth = "결제월을 확인해 주세요.";
  const quantity = Number(quantityRaw);
  if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 500) {
    errors.quantity = "수량/시간은 0보다 큰 숫자로 입력해 주세요.";
  }
  if (!/^-?\d+$/.test(settledAmountRaw)) {
    errors.settledAmount = "지급액은 정수(음수 상계·차감 가능)로 입력해 주세요.";
  }
  const settledAmount = Number(settledAmountRaw);
  if (kind !== "adjustment" && settledAmount === 0) {
    errors.settledAmount = "정정(adjustment) 외 항목은 0원이 될 수 없습니다.";
  }
  if (Math.abs(settledAmount) > 100_000_000) {
    errors.settledAmount = "금액 범위를 확인해 주세요.";
  }
  if (originalStaffId && !isUuid(originalStaffId)) {
    errors.originalStaffId = "원 담당 치료사를 다시 선택해 주세요.";
  }
  if (offsetOfEventId && !isUuid(offsetOfEventId)) {
    errors.offsetOfEventId = "상계 대상 원장 행을 다시 선택해 주세요.";
  }
  if (!explanation && kind !== "substitute" && kind !== "handover") {
    errors.explanation = "산출 근거 문장을 입력해 주세요.";
  }
  if (explanation.length > 300) errors.explanation = "근거 문장은 300자 이내로 입력해 주세요.";
  if (Object.keys(errors).length > 0) return { errors };

  const unitAmount =
    unitAmountRaw && /^-?\d+$/.test(unitAmountRaw) ? Number(unitAmountRaw) : settledAmount;
  const attrDate = monthBounds(attrMonth).start;
  const payDate = monthBounds(payMonth).start;

  try {
    await withSession(session, async (db) => {
      const policy = await getEffectivePolicyOnDate(db, attrDate);
      if ((kind === "substitute" || kind === "handover") && !explanation) {
        const names = await db.query<{ id: string; name: string }>(
          "SELECT id, name FROM users WHERE id = ANY($1::uuid[])",
          [[staffId, ...(originalStaffId ? [originalStaffId] : [])]],
        );
        const byId = new Map(names.rows.map((row) => [row.id, row.name]));
        explanation = formatSubstituteExplanation(
          kind,
          originalStaffId ? (byId.get(originalStaffId) ?? "원담당") : "원담당",
          byId.get(staffId) ?? "귀속치료사",
          settledAmount,
        );
      }

      const inserted = await db.query<{ id: string }>(
        `INSERT INTO payroll_events (
           tenant_id, staff_id, kind, pay_period, attribution_period,
           quantity, unit_amount, settled_amount, offset_of_event_id, original_staff_id,
           policy_snapshot, explanation, created_by
         ) VALUES (
           $1, $2, $3, $4::date, $5::date, $6, $7, $8, $9, $10, $11::jsonb, $12, $13
         ) RETURNING id`,
        [
          session.tenantId,
          staffId,
          kind,
          payDate,
          attrDate,
          quantity,
          unitAmount,
          settledAmount,
          offsetOfEventId || null,
          originalStaffId || null,
          JSON.stringify({
            policyVersion: policy.version,
            payMode: policy.payMode,
            manualEntry: true,
          }),
          explanation,
          session.userId,
        ],
      );

      await writeAudit(db, session, {
        action: "payroll.event.create",
        entity: "payroll_event",
        entityId: inserted.rows[0].id,
        summary: `급여 원장 추가 (${kind}, ${formatKrwPlain(settledAmount)}): ${explanation}`,
        detail: { staffId, kind, attrMonth, payMonth, settledAmount },
      });
    });
  } catch (error) {
    return { errors: { form: dbErrorMessage(error, "원장 행을 추가하지 못했습니다.") } };
  }

  revalidatePath("/payroll");
  revalidatePath("/");
  redirect(`/payroll?month=${attrMonth}&saved=event`);
}

export async function updatePayrollEvent(_prev: FormState, formData: FormData): Promise<FormState> {
  const session = await requireSession();
  if (session.role !== "owner") {
    return { errors: { form: "마감 전 원장 행 수정은 원장만 할 수 있습니다." } };
  }

  const eventId = text(formData, "event_id");
  const month = text(formData, "month");
  const settledAmountRaw = text(formData, "settled_amount");
  const explanation = text(formData, "explanation");
  const reason = text(formData, "reason");

  const errors: Record<string, string> = {};
  if (!isUuid(eventId)) errors.form = "원장 행을 찾을 수 없습니다.";
  if (!/^-?\d+$/.test(settledAmountRaw) || Math.abs(Number(settledAmountRaw)) > 100_000_000) {
    errors.settledAmount = "지급액은 정수로 입력해 주세요.";
  }
  if (!explanation || explanation.length > 300) {
    errors.explanation = "산출 근거 문장을 1~300자로 입력해 주세요.";
  }
  if (!reason || reason.length > 200) {
    errors.reason = "수정 사유를 입력해 주세요(감사 이력에 기록됩니다).";
  }
  if (Object.keys(errors).length > 0) return { errors };

  const nextAmount = Number(settledAmountRaw);
  try {
    await withSession(session, async (db) => {
      const before = await db.query<{
        kind: PayrollEventKind;
        settled_amount: number;
        explanation: string;
      }>("SELECT kind, settled_amount, explanation FROM payroll_events WHERE id = $1", [eventId]);
      const oldRow = before.rows[0];
      if (!oldRow) throw new Error("NOT_FOUND");
      if (oldRow.kind !== "adjustment" && nextAmount === 0) {
        throw new Error("ZERO_NON_ADJUSTMENT");
      }

      await db.query(
        `UPDATE payroll_events
         SET settled_amount = $1, explanation = $2, updated_by = $3
         WHERE id = $4`,
        [nextAmount, explanation, session.userId, eventId],
      );

      await writeAudit(db, session, {
        action: "payroll.event.update",
        entity: "payroll_event",
        entityId: eventId,
        summary: `급여 원장 수정 (${formatKrwPlain(oldRow.settled_amount)} → ${formatKrwPlain(nextAmount)}): ${reason}`,
        detail: {
          before: { settledAmount: oldRow.settled_amount, explanation: oldRow.explanation },
          after: { settledAmount: nextAmount, explanation },
          reason,
        },
      });
    });
  } catch (error) {
    if ((error as Error).message === "ZERO_NON_ADJUSTMENT") {
      return { errors: { settledAmount: "정정 외 행은 0원으로 저장할 수 없습니다." } };
    }
    return { errors: { form: dbErrorMessage(error, "원장 행을 수정하지 못했습니다.") } };
  }

  revalidatePath("/payroll");
  revalidatePath("/");
  redirect(`/payroll?month=${isMonthKey(month) ? month : ""}&saved=updated`);
}

export async function changePayrollPeriodStatus(formData: FormData) {
  const session = await requireManager();
  const month = text(formData, "month");
  const action = text(formData, "action");
  const note = text(formData, "note");
  if (!isMonthKey(month)) redirect("/payroll?error=month");
  if (!["review", "close", "reopen"].includes(action)) redirect(`/payroll?month=${month}&error=status`);

  const { start } = monthBounds(month);
  try {
    await withSession(session, async (db) => {
      const policy = await getEffectivePolicyOnDate(db, start);
      const periodRes = await db.query<{ id: string; status: string }>(
        `INSERT INTO payroll_periods (tenant_id, period, status, policy_version_id, note)
         VALUES ($1, $2::date, 'open', $3, $4)
         ON CONFLICT (tenant_id, period) DO UPDATE SET note = coalesce(NULLIF($4, ''), payroll_periods.note)
         RETURNING id, status`,
        [session.tenantId, start, policy.id || null, note || null],
      );
      const periodId = periodRes.rows[0].id;

      if (action === "review") {
        await db.query(
          "UPDATE payroll_periods SET status = 'review', note = coalesce(NULLIF($1, ''), note) WHERE id = $2",
          [note || null, periodId],
        );
        await writeAudit(db, session, {
          action: "payroll.period.review",
          entity: "payroll_period",
          entityId: periodId,
          summary: `${month} 급여 검토 상태로 전환`,
          detail: { month, note },
        });
      } else if (action === "close") {
        await db.query(
          `UPDATE payroll_periods
           SET status = 'closed', closed_by = $1, closed_at = now(), policy_version_id = coalesce($2, policy_version_id)
           WHERE id = $3`,
          [session.userId, policy.id || null, periodId],
        );

        const eventsRes = await db.query<{
          staff_id: string;
          kind: PayrollEventKind;
          pay_period: string;
          attribution_period: string;
          settled_amount: number;
        }>(
          `SELECT staff_id, kind,
                  to_char(pay_period, 'YYYY-MM-DD') AS pay_period,
                  to_char(attribution_period, 'YYYY-MM-DD') AS attribution_period,
                  settled_amount
           FROM payroll_events
           WHERE attribution_period = $1::date OR pay_period = $1::date`,
          [start],
        );

        const staffIds = [...new Set(eventsRes.rows.map((r) => r.staff_id))];
        for (const staffId of staffIds) {
          const staffRows = eventsRes.rows
            .filter((r) => r.staff_id === staffId)
            .map((r) => ({
              kind: r.kind,
              payPeriod: r.pay_period,
              attributionPeriod: r.attribution_period,
              settledAmount: r.settled_amount,
            }));
          const dual = summarizeDualAxis(staffRows, month);
          const gross =
            policy.defaultPeriodAxis === "pay" ? dual.payPeriodTotal : dual.attributionTotal;

          await db.query(
            `INSERT INTO payroll_statements (
               tenant_id, period_id, staff_id, total_amount, gross_amount,
               external_deduction_amount, external_deduction_note, net_reference_amount,
               breakdown, issued_by, issued_at
             ) VALUES ($1, $2, $3, $4, $4, 0, '세금·4대보험·원천징수는 외부 세무·회계 처리 대상(수기 입력)', $4, $5::jsonb, $6, now())
             ON CONFLICT (period_id, staff_id) DO UPDATE SET
               total_amount = EXCLUDED.total_amount,
               gross_amount = EXCLUDED.gross_amount,
               net_reference_amount = EXCLUDED.gross_amount - payroll_statements.external_deduction_amount,
               breakdown = EXCLUDED.breakdown,
               issued_by = EXCLUDED.issued_by,
               issued_at = now()`,
            [
              session.tenantId,
              periodId,
              staffId,
              gross,
              JSON.stringify({ ...dual, eventCount: staffRows.length }),
              session.userId,
            ],
          );
        }

        await writeAudit(db, session, {
          action: "payroll.period.close",
          entity: "payroll_period",
          entityId: periodId,
          summary: `${month} 급여 마감 및 명세 ${staffIds.length}건 발행`,
          detail: { month, statementCount: staffIds.length, defaultAxis: policy.defaultPeriodAxis },
        });
      } else if (action === "reopen") {
        await db.query(
          "UPDATE payroll_periods SET status = 'open', reopened_by = $1, reopened_at = now() WHERE id = $2",
          [session.userId, periodId],
        );
        await writeAudit(db, session, {
          action: "payroll.period.reopen",
          entity: "payroll_period",
          entityId: periodId,
          summary: `${month} 마감 재개 (사유: ${note || "미기재"})`,
          detail: { month, note },
        });
      }
    });
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (code === "42501") redirect(`/payroll?month=${month}&error=permission`);
    redirect(`/payroll?month=${month}&error=status`);
  }

  revalidatePath("/payroll");
  revalidatePath("/");
  redirect(`/payroll?month=${month}&saved=${action}`);
}

export async function updateStatementExternalDeduction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const session = await requireSession();
  if (session.role !== "owner") {
    return { errors: { form: "외부 공제 참고 입력은 원장만 할 수 있습니다." } };
  }
  const statementId = text(formData, "statement_id");
  const month = text(formData, "month");
  const amountRaw = text(formData, "external_deduction_amount") || "0";
  const note = text(formData, "external_deduction_note");

  if (!isUuid(statementId)) return { errors: { form: "명세서를 찾을 수 없습니다." } };
  if (!/^\d+$/.test(amountRaw) || Number(amountRaw) > 50_000_000) {
    return { errors: { externalDeductionAmount: "공제액은 0원 이상 정수로 입력해 주세요." } };
  }
  if (note.length > 300) {
    return { errors: { externalDeductionNote: "안내문은 300자 이내로 입력해 주세요." } };
  }

  const deduction = Number(amountRaw);
  try {
    await withSession(session, async (db) => {
      const updated = await db.query<{ id: string; gross_amount: number }>(
        `UPDATE payroll_statements
         SET external_deduction_amount = $1,
             external_deduction_note = $2,
             net_reference_amount = gross_amount - $1
         WHERE id = $3
         RETURNING id, gross_amount`,
        [deduction, note, statementId],
      );
      if (!updated.rowCount) throw new Error("NOT_FOUND");
      await writeAudit(db, session, {
        action: "payroll.statement.deduction_update",
        entity: "payroll_statement",
        entityId: statementId,
        summary: `명세 외부 공제 참고값 갱신 (${formatKrwPlain(deduction)})`,
        detail: { deduction, note },
      });
    });
  } catch (error) {
    return { errors: { form: dbErrorMessage(error, "외부 공제 참고값을 저장하지 못했습니다.") } };
  }

  revalidatePath("/payroll");
  redirect(`/payroll?month=${isMonthKey(month) ? month : ""}&tab=statements&saved=deduction`);
}

export async function addStaffShift(_prev: FormState, formData: FormData): Promise<FormState> {
  const session = await requireManager();
  const staffId = text(formData, "staff_id");
  const date = text(formData, "date");
  const startTime = text(formData, "start_time");
  const endTime = text(formData, "end_time");
  const kind = text(formData, "kind") || "regular";
  const note = text(formData, "note");
  const month = text(formData, "month") || date.slice(0, 7);

  const errors: Record<string, string> = {};
  if (!isUuid(staffId)) errors.staffId = "치료사를 선택해 주세요.";
  if (!isDateOnly(date)) errors.date = "근무일을 확인해 주세요.";
  if (!isTimeHHMM(startTime)) errors.startTime = "시작 시각(HH:MM)을 확인해 주세요.";
  if (!isTimeHHMM(endTime)) errors.endTime = "종료 시각(HH:MM)을 확인해 주세요.";
  if (!errors.startTime && !errors.endTime && endTime <= startTime) {
    errors.endTime = "종료 시각은 시작 시각보다 늦어야 합니다.";
  }
  if (!(SHIFT_KINDS as readonly string[]).includes(kind)) errors.kind = "근무 구분을 선택해 주세요.";
  if (Object.keys(errors).length > 0) return { errors };

  const startsAt = `${date}T${startTime}:00+09:00`;
  const endsAt = `${date}T${endTime}:00+09:00`;
  try {
    await withSession(session, async (db) => {
      const inserted = await db.query<{ id: string }>(
        `INSERT INTO staff_shifts (tenant_id, staff_id, starts_at, ends_at, kind, note, created_by)
         VALUES ($1, $2, $3::timestamptz, $4::timestamptz, $5, $6, $7)
         RETURNING id`,
        [session.tenantId, staffId, startsAt, endsAt, kind, note || null, session.userId],
      );
      await writeAudit(db, session, {
        action: "payroll.shift.create",
        entity: "staff_shift",
        entityId: inserted.rows[0].id,
        summary: `예정 근무표 등록 (${date} ${startTime}~${endTime}, ${kind})`,
        detail: { staffId, date, startTime, endTime, kind },
      });
    });
  } catch (error) {
    return { errors: { form: dbErrorMessage(error, "근무표를 등록하지 못했습니다.") } };
  }

  revalidatePath("/payroll");
  redirect(`/payroll?month=${isMonthKey(month) ? month : ""}&tab=attendance&saved=shift`);
}

export async function recordWorkAttendance(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const session = await requireSession();
  if (session.role === "guardian") return { errors: { form: "권한이 없습니다." } };

  const isTherapist = session.role === "therapist";
  const staffId = isTherapist ? session.userId : text(formData, "staff_id");
  const kind = text(formData, "kind");
  const date = text(formData, "date");
  const time = text(formData, "time");
  const source = isTherapist ? "manual" : text(formData, "source") || "manual";
  const confidenceRaw = text(formData, "confidence");
  const deviceId = text(formData, "device_id");
  const adjustReason = text(formData, "adjust_reason");
  const month = text(formData, "month") || date.slice(0, 7);

  const errors: Record<string, string> = {};
  if (!isUuid(staffId)) errors.staffId = "치료사를 선택해 주세요.";
  if (kind !== "in" && kind !== "out") errors.kind = "출근/퇴근 구분을 선택해 주세요.";
  if (!isDateOnly(date)) errors.date = "날짜를 확인해 주세요.";
  if (!isTimeHHMM(time)) errors.time = "시각(HH:MM)을 확인해 주세요.";
  if (!(ATTENDANCE_SOURCES as readonly string[]).includes(source)) {
    errors.source = "기록 출처를 확인해 주세요.";
  }
  if (source === "manual" && !adjustReason) {
    errors.adjustReason = "수동 보정 시 사유는 필수입니다.";
  }
  let confidence: number | null = null;
  if (source === "face_terminal" && confidenceRaw) {
    const parsed = Number(confidenceRaw);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 1) {
      errors.confidence = "신뢰도는 0~1 사이 소수(예: 0.95)로 입력해 주세요.";
    } else {
      confidence = parsed;
    }
  }
  if (Object.keys(errors).length > 0) return { errors };

  const occurredAt = `${date}T${time}:00+09:00`;
  const verified = isTherapist
    ? false
    : source === "face_terminal" && confidence !== null && confidence < FACE_CONFIDENCE_THRESHOLD
      ? false
      : true;

  try {
    await withSession(session, async (db) => {
      const inserted = await db.query<{ id: string }>(
        `INSERT INTO work_attendance (
           tenant_id, staff_id, kind, occurred_at, source, confidence, device_id,
           verified, adjusted_by, adjust_reason
         ) VALUES ($1, $2, $3, $4::timestamptz, $5, $6, $7, $8, $9, $10)
         RETURNING id`,
        [
          session.tenantId,
          staffId,
          kind,
          occurredAt,
          source,
          confidence,
          deviceId || null,
          verified,
          source === "manual" ? session.userId : null,
          source === "manual" ? adjustReason : null,
        ],
      );
      await writeAudit(db, session, {
        action: "payroll.attendance.create",
        entity: "work_attendance",
        entityId: inserted.rows[0].id,
        summary: `출퇴근 기록(${kind === "in" ? "출근" : "퇴근"}, ${source}) ${date} ${time}`,
        detail: { staffId, kind, source, verified, confidence, adjustReason: adjustReason || null },
      });
    });
  } catch (error) {
    return { errors: { form: dbErrorMessage(error, "출퇴근 기록을 저장하지 못했습니다.") } };
  }

  revalidatePath("/payroll");
  redirect(`/payroll?month=${isMonthKey(month) ? month : ""}&tab=attendance&saved=attendance`);
}

export async function verifyWorkAttendance(formData: FormData) {
  const session = await requireManager();
  const attendanceId = text(formData, "attendance_id");
  const month = text(formData, "month");
  if (!isUuid(attendanceId)) redirect(`/payroll?month=${month}&tab=attendance&error=attendance`);

  try {
    await withSession(session, async (db) => {
      await db.query("UPDATE work_attendance SET verified = true WHERE id = $1", [attendanceId]);
      await writeAudit(db, session, {
        action: "payroll.attendance.verify",
        entity: "work_attendance",
        entityId: attendanceId,
        summary: "출퇴근 확인 대기 건 승인",
        detail: { attendanceId },
      });
    });
  } catch {
    redirect(`/payroll?month=${month}&tab=attendance&error=attendance`);
  }

  revalidatePath("/payroll");
  redirect(`/payroll?month=${isMonthKey(month) ? month : ""}&tab=attendance&saved=verified`);
}

export async function createPayrollDispute(_prev: FormState, formData: FormData): Promise<FormState> {
  const session = await requireSession();
  if (session.role === "guardian") return { errors: { form: "권한이 없습니다." } };

  const month = text(formData, "month");
  const periodId = text(formData, "period_id");
  const eventId = text(formData, "event_id");
  const body = text(formData, "body");
  const staffId = session.role === "therapist" ? session.userId : text(formData, "staff_id") || session.userId;

  const errors: Record<string, string> = {};
  if (!isUuid(staffId)) errors.staffId = "대상 치료사를 확인해 주세요.";
  if (periodId && !isUuid(periodId)) errors.form = "급여 기간 정보를 확인해 주세요.";
  if (eventId && !isUuid(eventId)) errors.eventId = "대상 원장 행을 다시 선택해 주세요.";
  if (!body || body.length > 2000) errors.body = "이의 사유를 1~2,000자 이내로 입력해 주세요.";
  if (Object.keys(errors).length > 0) return { errors };

  try {
    await withSession(session, async (db) => {
      const inserted = await db.query<{ id: string }>(
        `INSERT INTO payroll_disputes (tenant_id, staff_id, period_id, event_id, body, status)
         VALUES ($1, $2, $3, $4, $5, 'open')
         RETURNING id`,
        [session.tenantId, staffId, periodId || null, eventId || null, body],
      );
      await writeAudit(db, session, {
        action: "payroll.dispute.create",
        entity: "payroll_dispute",
        entityId: inserted.rows[0].id,
        summary: `급여 이의 제기 (${month || "기간 미지정"})`,
        detail: { staffId, periodId: periodId || null, eventId: eventId || null },
      });
    });
  } catch (error) {
    return { errors: { form: dbErrorMessage(error, "이의 제기를 접수하지 못했습니다.") } };
  }

  revalidatePath("/payroll");
  redirect(`/payroll?month=${isMonthKey(month) ? month : ""}&tab=disputes&saved=dispute`);
}

export async function resolvePayrollDispute(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const session = await requireSession();
  if (session.role !== "owner") {
    return { errors: { form: "이의 수용·기각은 원장만 처리할 수 있습니다." } };
  }

  const disputeId = text(formData, "dispute_id");
  const decision = text(formData, "decision");
  const resolution = text(formData, "resolution");
  const adjustmentAmountRaw = text(formData, "adjustment_amount");
  const month = text(formData, "month");

  const errors: Record<string, string> = {};
  if (!isUuid(disputeId)) errors.form = "이의 건을 찾을 수 없습니다.";
  if (decision !== "accepted" && decision !== "rejected") {
    errors.decision = "수용 또는 기각을 선택해 주세요.";
  }
  if (!resolution || resolution.length > 500) {
    errors.resolution = "처리 사유를 1~500자 이내로 입력해 주세요.";
  }
  let adjustmentAmount = 0;
  if (adjustmentAmountRaw) {
    if (!/^-?\d+$/.test(adjustmentAmountRaw) || Math.abs(Number(adjustmentAmountRaw)) > 50_000_000) {
      errors.adjustmentAmount = "다음 기간 정정 금액은 정수로 입력해 주세요.";
    } else {
      adjustmentAmount = Number(adjustmentAmountRaw);
    }
  }
  if (Object.keys(errors).length > 0) return { errors };

  try {
    await withSession(session, async (db) => {
      const dispute = await db.query<{
        staff_id: string;
        period: string | null;
      }>(
        `SELECT d.staff_id, to_char(pp.period, 'YYYY-MM') AS period
         FROM payroll_disputes d
         LEFT JOIN payroll_periods pp ON pp.id = d.period_id AND pp.tenant_id = d.tenant_id
         WHERE d.id = $1`,
        [disputeId],
      );
      const row = dispute.rows[0];
      if (!row) throw new Error("NOT_FOUND");

      await db.query(
        `UPDATE payroll_disputes
         SET status = $1, resolution = $2, resolved_by = $3, resolved_at = now()
         WHERE id = $4`,
        [decision, resolution, session.userId, disputeId],
      );

      let adjustmentEventId: string | null = null;
      if (decision === "accepted" && adjustmentAmount !== 0) {
        const baseMonth = row.period && isMonthKey(row.period) ? row.period : month;
        const nextMonth = isMonthKey(baseMonth) ? shiftMonthKey(baseMonth, 1) : baseMonth;
        const nextStart = monthBounds(nextMonth).start;
        const inserted = await db.query<{ id: string }>(
          `INSERT INTO payroll_events (
             tenant_id, staff_id, kind, pay_period, attribution_period,
             quantity, unit_amount, settled_amount, policy_snapshot, explanation, created_by
           ) VALUES ($1, $2, 'adjustment', $3::date, $3::date, 1, $4, $4, $5::jsonb, $6, $7)
           RETURNING id`,
          [
            session.tenantId,
            row.staff_id,
            nextStart,
            adjustmentAmount,
            JSON.stringify({ disputeId, carriedToNextPeriod: true }),
            `이의 수용 정정(${baseMonth || "이전 기간"}): ${resolution} ${formatKrwPlain(adjustmentAmount)}`,
            session.userId,
          ],
        );
        adjustmentEventId = inserted.rows[0].id;
      }

      await writeAudit(db, session, {
        action: "payroll.dispute.resolve",
        entity: "payroll_dispute",
        entityId: disputeId,
        summary: `급여 이의 ${decision === "accepted" ? "수용" : "기각"}: ${resolution}`,
        detail: { decision, resolution, adjustmentAmount, adjustmentEventId },
      });
    });
  } catch (error) {
    return { errors: { form: dbErrorMessage(error, "이의 처리를 저장하지 못했습니다.") } };
  }

  revalidatePath("/payroll");
  redirect(`/payroll?month=${isMonthKey(month) ? month : ""}&tab=disputes&saved=resolved`);
}

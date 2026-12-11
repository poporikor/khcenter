import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import ts from "typescript";

const source = fs.readFileSync(path.resolve("src/lib/payroll-rules.ts"), "utf8");
const output = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const compiled = path.join(os.tmpdir(), `khcenter-payroll-rules-${process.pid}.mjs`);
fs.writeFileSync(compiled, output);
process.on("exit", () => fs.rmSync(compiled, { force: true }));

const {
  calculateHourlyWork,
  calculateMakeupOffset,
  calculatePeriodScheduleDates,
  calculateSessionEvent,
  formatSubstituteExplanation,
  isSameDayCancel,
  parseCustomItems,
  parseServiceRateOverrides,
  resolveStaffPayrollConfig,
  sumCustomItems,
  summarizeDualAxis,
  validatePolicyInput,
} = await import(pathToFileURL(compiled).href);

const DEFAULT_POLICY = {
  id: "pol-1",
  version: 1,
  effectiveFrom: "2026-01-01",
  payMode: "per_session",
  defaultSessionUnitAmount: 25000,
  centerSharePercent: 50,
  therapistSharePercent: 50,
  hourlyRate: 15000,
  baseMonthlySalary: 0,
  serviceRateOverrides: {},
  sameDayCancelCutoffTime: "00:00",
  cancelPayRate: 50,
  noShowPayRate: 50,
  fixedStandbyAllowance: 0,
  makeupOffsetEnabled: true,
  requireNoteApproval: false,
  closingDay: 0,
  paydayDay: 10,
  paydayMonthOffset: 1,
  defaultPeriodAxis: "attribution",
  waitingDeductionMinutes: 0,
  breakDeductionMinutes: 0,
  deductSessionOverlapFromHourly: true,
  customItems: [],
  allowManagerClose: false,
  note: "preset",
};

test("default preset computes per-session pay, PE-01 same-day cancel 50%, and note warning only when approval OFF", () => {
  const config = resolveStaffPayrollConfig(DEFAULT_POLICY, null);
  const doneEvent = calculateSessionEvent({
    config,
    appointmentStatus: "done",
    appointmentKind: "regular",
    clientName: "김하늘",
    serviceCode: "dev_rehab",
    serviceUnitPrice: 45000,
    noteApproved: false,
    sessionStartAt: new Date("2026-12-10T10:00:00+09:00"),
  });
  assert.equal(doneEvent.kind, "session");
  assert.equal(doneEvent.settledAmount, 25000);
  assert.equal(doneEvent.heldByNoteApproval, false);
  assert.match(doneEvent.noteWarning, /경고만/);

  const cancelEvent = calculateSessionEvent({
    config,
    appointmentStatus: "canceled",
    appointmentKind: "regular",
    clientName: "박서준",
    noteApproved: false,
    sessionStartAt: new Date("2026-12-10T14:00:00+09:00"),
    canceledAt: new Date("2026-12-10T09:30:00+09:00"),
  });
  assert.equal(cancelEvent.kind, "cancel");
  assert.equal(cancelEvent.settledAmount, 12500);
  assert.match(cancelEvent.explanation, /당일취소 50% 1건 12,500원/);
});

test("note approval ON holds unapproved sessions until approved", () => {
  const config = resolveStaffPayrollConfig(
    { ...DEFAULT_POLICY, requireNoteApproval: true },
    null,
  );
  const held = calculateSessionEvent({
    config,
    appointmentStatus: "done",
    appointmentKind: "regular",
    clientName: "김하늘",
    noteApproved: false,
    sessionStartAt: new Date("2026-12-10T10:00:00+09:00"),
  });
  assert.equal(held.heldByNoteApproval, true);
  assert.equal(held.settledAmount, 0);
  assert.match(held.noteWarning, /지급 보류/);

  const approved = calculateSessionEvent({
    config,
    appointmentStatus: "done",
    appointmentKind: "regular",
    clientName: "김하늘",
    noteApproved: true,
    sessionStartAt: new Date("2026-12-10T10:00:00+09:00"),
  });
  assert.equal(approved.heldByNoteApproval, false);
  assert.equal(approved.settledAmount, 25000);
  assert.equal(approved.noteWarning, null);
});

test("revenue share (50:50), service override, and staff profile override all apply accurately", () => {
  const policy = {
    ...DEFAULT_POLICY,
    payMode: "revenue_share",
    serviceRateOverrides: {
      private: { sessionUnitAmount: null, therapistSharePercent: 60 },
    },
  };
  const staffConfig = resolveStaffPayrollConfig(policy, {
    id: "sp-1",
    staffId: "u-1",
    version: 1,
    effectiveFrom: "2026-01-01",
    payMode: "revenue_share",
    sessionUnitAmount: null,
    centerSharePercent: 45,
    therapistSharePercent: 55,
    hourlyRate: null,
    baseMonthlySalary: null,
    cancelPayRate: null,
    noShowPayRate: null,
    customItems: [],
    note: "",
  });

  const devSession = calculateSessionEvent({
    config: staffConfig,
    appointmentStatus: "done",
    appointmentKind: "regular",
    clientName: "김하늘",
    serviceCode: "dev_rehab",
    serviceUnitPrice: 50000,
    noteApproved: true,
    sessionStartAt: new Date("2026-12-10T10:00:00+09:00"),
  });
  assert.equal(devSession.settledAmount, 27500); // 55% of 50,000

  const privateSession = calculateSessionEvent({
    config: staffConfig,
    appointmentStatus: "done",
    appointmentKind: "regular",
    clientName: "이지우",
    serviceCode: "private",
    serviceUnitPrice: 70000,
    noteApproved: true,
    sessionStartAt: new Date("2026-12-10T11:00:00+09:00"),
  });
  assert.equal(privateSession.settledAmount, 42000); // service override 60% of 70,000
});

test("PE-01 same-day cancel cutoff time and fixed standby allowance", () => {
  const sessionStart = new Date("2026-12-10T14:00:00+09:00");
  assert.equal(isSameDayCancel(sessionStart, new Date("2026-12-09T23:59:00+09:00"), "09:00"), false);
  assert.equal(isSameDayCancel(sessionStart, new Date("2026-12-10T08:59:00+09:00"), "09:00"), false);
  assert.equal(isSameDayCancel(sessionStart, new Date("2026-12-10T09:00:00+09:00"), "09:00"), true);

  const config = resolveStaffPayrollConfig(
    { ...DEFAULT_POLICY, sameDayCancelCutoffTime: "09:00", fixedStandbyAllowance: 15000 },
    null,
  );
  const priorCancel = calculateSessionEvent({
    config,
    appointmentStatus: "canceled",
    appointmentKind: "regular",
    clientName: "김하늘",
    noteApproved: false,
    sessionStartAt: sessionStart,
    canceledAt: new Date("2026-12-10T08:30:00+09:00"),
  });
  assert.equal(priorCancel, null);

  const standbyCancel = calculateSessionEvent({
    config,
    appointmentStatus: "canceled",
    appointmentKind: "regular",
    clientName: "김하늘",
    noteApproved: false,
    sessionStartAt: sessionStart,
    canceledAt: new Date("2026-12-10T10:00:00+09:00"),
  });
  assert.equal(standbyCancel.settledAmount, 15000);
  assert.match(standbyCancel.explanation, /대기수당 1건 15,000원/);
});

test("PE-02 makeup offset, PE-03 substitute wording, and PE-04 dual-axis totals", () => {
  const offset = calculateMakeupOffset({
    cancelEventId: "ev-cancel-1",
    cancelSettledAmount: 12500,
    makeupDateLabel: "12/12",
  });
  assert.equal(offset.kind, "adjustment");
  assert.equal(offset.settledAmount, -12500);
  assert.equal(offset.offsetOfEventId, "ev-cancel-1");
  assert.match(offset.explanation, /취소수당 상계 -12,500원\(12\/12 보강 완료\)/);

  const subText = formatSubstituteExplanation("substitute", "박치료", "최치료", 25000);
  assert.equal(subText, "대타(박치료→최치료) 귀속: 최치료 25,000원");

  const dual = summarizeDualAxis(
    [
      { kind: "session", attributionPeriod: "2026-12-01", payPeriod: "2026-12-01", settledAmount: 50000 },
      { kind: "session", attributionPeriod: "2026-12-01", payPeriod: "2027-01-01", settledAmount: 25000 },
      { kind: "cancel", attributionPeriod: "2026-11-01", payPeriod: "2026-12-01", settledAmount: 12500 },
    ],
    "2026-12",
  );
  assert.equal(dual.attributionTotal, 75000);
  assert.equal(dual.payPeriodTotal, 62500);
  assert.equal(dual.deferredToOtherPayPeriod, 25000);
  assert.equal(dual.carriedFromOtherAttribution, 12500);
});

test("hourly work deducts waiting/break and session overlap minutes and detects attendance anomalies", () => {
  const config = resolveStaffPayrollConfig(
    {
      ...DEFAULT_POLICY,
      payMode: "hourly",
      hourlyRate: 20000,
      waitingDeductionMinutes: 30,
      breakDeductionMinutes: 60,
      deductSessionOverlapFromHourly: true,
    },
    null,
  );
  // 09:00 -> 18:00 = 540 min - 90 min (waiting+break) - 90 min (session overlap) = 360 min = 6h = 120,000원
  const result = calculateHourlyWork({
    attendance: [
      {
        id: "a1",
        staffId: "u1",
        shiftId: "s1",
        kind: "in",
        occurredAt: new Date("2026-12-10T09:00:00+09:00"),
        source: "face_terminal",
        confidence: 0.62,
        verified: false,
        adjustReason: null,
      },
      {
        id: "a2",
        staffId: "u1",
        shiftId: "s1",
        kind: "out",
        occurredAt: new Date("2026-12-10T18:00:00+09:00"),
        source: "nfc",
        confidence: null,
        verified: true,
        adjustReason: null,
      },
      {
        id: "a3",
        staffId: "u1",
        shiftId: null,
        kind: "in",
        occurredAt: new Date("2026-12-11T09:00:00+09:00"),
        source: "face_terminal",
        confidence: 0.96,
        verified: true,
        adjustReason: null,
      },
    ],
    shifts: [
      {
        id: "s1",
        staffId: "u1",
        startsAt: new Date("2026-12-10T09:00:00+09:00"),
        endsAt: new Date("2026-12-10T18:00:00+09:00"),
      },
    ],
    sessionMinutesInPeriod: 90,
    config,
  });

  assert.equal(result.grossMinutes, 540);
  assert.equal(result.deductedWaitingBreakMinutes, 90);
  assert.equal(result.deductedOverlapMinutes, 90);
  assert.equal(result.netMinutes, 360);
  assert.equal(result.hours, 6);
  assert.equal(result.amount, 120000);
  assert.ok(result.anomalies.some((a) => a.type === "low_confidence"));
  assert.ok(result.anomalies.some((a) => a.type === "missing_out"));
});

test("period schedule dates handle month-end closing (0) and next-month payday across year boundary", () => {
  assert.deepEqual(calculatePeriodScheduleDates("2026-12", 0, 10, 1), {
    closingDate: "2026-12-31",
    paydayDate: "2027-01-10",
  });
  assert.deepEqual(calculatePeriodScheduleDates("2026-02", 0, 31, 0), {
    closingDate: "2026-02-28",
    paydayDate: "2026-02-28",
  });
});

test("policy validation and custom item parsing", () => {
  const ok = validatePolicyInput({
    effectiveFrom: "2027-01-01",
    payMode: "mixed",
    defaultSessionUnitAmount: "25000",
    centerSharePercent: "50",
    therapistSharePercent: "50",
    hourlyRate: "15000",
    baseMonthlySalary: "1000000",
    sameDayCancelCutoffTime: "09:00",
    cancelPayRate: "50",
    noShowPayRate: "50",
    fixedStandbyAllowance: "0",
    closingDay: "0",
    paydayDay: "10",
    paydayMonthOffset: "1",
    defaultPeriodAxis: "attribution",
    waitingDeductionMinutes: "30",
    breakDeductionMinutes: "60",
    customItems: [{ label: "교통비", kind: "earning", defaultAmount: "50000", note: "월 정액" }],
    note: "테스트",
  });
  assert.deepEqual(ok, {});

  const bad = validatePolicyInput({
    effectiveFrom: "2027-99-99",
    payMode: "invalid",
    defaultSessionUnitAmount: "-1",
    centerSharePercent: "60",
    therapistSharePercent: "60",
    hourlyRate: "15000",
    baseMonthlySalary: "0",
    sameDayCancelCutoffTime: "25:00",
    cancelPayRate: "120",
    noShowPayRate: "50",
    fixedStandbyAllowance: "0",
    closingDay: "35",
    paydayDay: "0",
    paydayMonthOffset: "2",
    defaultPeriodAxis: "bad",
    waitingDeductionMinutes: "999",
    breakDeductionMinutes: "0",
    customItems: [{ label: "", kind: "earning", defaultAmount: "1000", note: "" }],
    note: "",
  });
  assert.equal(bad.effectiveFrom, "effectiveFrom");
  assert.equal(bad.payMode, "payMode");
  assert.equal(bad.therapistSharePercent, "shareSum");
  assert.equal(bad.sameDayCancelCutoffTime, "cutoffTime");
  assert.equal(bad.cancelPayRate, "payRate");
  assert.equal(bad.closingDay, "closingDay");
  assert.equal(bad.paydayDay, "paydayDay");
  assert.equal(bad.customItems, "customItems");

  const items = parseCustomItems([
    { label: "교통비", kind: "earning", defaultAmount: "50000", note: "" },
    { label: "교구 분실 공제", kind: "deduction", defaultAmount: "10000", note: "" },
  ]);
  assert.deepEqual(sumCustomItems(items), { earnings: 50000, deductions: 10000, net: 40000 });

  const overrides = parseServiceRateOverrides([
    { code: "private", sessionUnitAmount: "35000", therapistSharePercent: "50" },
    { code: "dev_rehab", sessionUnitAmount: "", therapistSharePercent: "" },
  ]);
  assert.deepEqual(overrides, {
    private: { sessionUnitAmount: 35000, therapistSharePercent: 50 },
  });
});

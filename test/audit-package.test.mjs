import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { inflateRawSync } from "node:zlib";
import ts from "typescript";

function loadTsModule(relPath) {
  const source = fs.readFileSync(path.resolve(relPath), "utf8");
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const base = path.basename(relPath, ".ts");
  const compiled = path.join(os.tmpdir(), `khcenter-${base}-${process.pid}-${Math.random().toString(36).slice(2)}.mjs`);
  fs.writeFileSync(compiled, output);
  process.on("exit", () => fs.rmSync(compiled, { force: true }));
  return import(pathToFileURL(compiled).href);
}

const guards = await loadTsModule("src/lib/audit-guards.ts");
const templates = await loadTsModule("src/lib/audit-templates.ts");
const zip = await loadTsModule("src/lib/zip.ts");

const AG01_RULE = {
  id: "r1",
  serviceTypeId: null,
  ruleNo: "AG-01",
  code: "school_morning",
  name: "학령기 오전 경고",
  description: "",
  severity: "warn",
  enabled: true,
  params: { min_age_years: 6, weekday_only: true, start_hour: 9, end_hour: 12, require_reason: true },
  activeFrom: "2026-01-01",
  activeTo: null,
};

const AG03_RULE = {
  id: "r3",
  serviceTypeId: null,
  ruleNo: "AG-03",
  code: "price_cap",
  name: "공시 단가 상향 차단",
  description: "",
  severity: "block",
  enabled: true,
  params: { block_above_profile_price: true },
  activeFrom: "2026-01-01",
  activeTo: null,
};

const AG06_RULE = {
  id: "r6",
  serviceTypeId: null,
  ruleNo: "AG-06",
  code: "consecutive_payment",
  name: "연속결제 경고",
  description: "",
  severity: "warn",
  enabled: true,
  params: { min_gap_minutes: 5, scope: "same_therapist_next_client", require_reason: true },
  activeFrom: "2026-01-01",
  activeTo: null,
};

const AG07_RULE = {
  id: "r7",
  serviceTypeId: null,
  ruleNo: "AG-07",
  code: "retro_payment",
  name: "소급결제 사후 서류 강제 연결",
  description: "",
  severity: "warn",
  enabled: true,
  params: {
    same_day_doc_required: true,
    include_cancel_repay: true,
    require_reason_doc: true,
    require_session_note: true,
    require_owner_approval: true,
    flag_in_audit_package: true,
    max_retro_days: 14,
  },
  activeFrom: "2026-01-01",
  activeTo: null,
};

test("AG-01 school_morning flags weekday 09:00-12:00 for age >= 6 and requires reason", () => {
  // 2026-12-14 is Monday (weekday)
  const blocked = guards.evaluateAg01SchoolMorning({
    rule: AG01_RULE,
    birthDateIso: "2018-05-10",
    startAt: new Date("2026-12-14T10:00:00+09:00"),
    reason: "",
  });
  assert.ok(blocked);
  assert.equal(blocked.blocked, true);

  const allowedWithReason = guards.evaluateAg01SchoolMorning({
    rule: AG01_RULE,
    birthDateIso: "2018-05-10",
    startAt: new Date("2026-12-14T10:00:00+09:00"),
    reason: "겨울방학 기간",
  });
  assert.ok(allowedWithReason);
  assert.equal(allowedWithReason.blocked, false);

  // Under 6 years old -> no hit
  const preschool = guards.evaluateAg01SchoolMorning({
    rule: AG01_RULE,
    birthDateIso: "2022-03-01",
    startAt: new Date("2026-12-14T10:00:00+09:00"),
  });
  assert.equal(preschool, null);

  // Saturday morning -> no hit
  const weekend = guards.evaluateAg01SchoolMorning({
    rule: AG01_RULE,
    birthDateIso: "2018-05-10",
    startAt: new Date("2026-12-12T10:00:00+09:00"),
  });
  assert.equal(weekend, null);
});

test("AG-03 price_cap blocks entered amount above effective profile price", () => {
  const hit = guards.evaluateAg03PriceCap({
    rule: AG03_RULE,
    enteredAmount: 50000,
    profileUnitPrice: 45000,
  });
  assert.ok(hit);
  assert.equal(hit.blocked, true);

  const ok = guards.evaluateAg03PriceCap({
    rule: AG03_RULE,
    enteredAmount: 45000,
    profileUnitPrice: 45000,
  });
  assert.equal(ok, null);
});

test("AG-06 consecutive_payment detects <5min gap for same therapist across different clients and requires reason", () => {
  const prevSession = {
    id: "appt-1",
    clientId: "child-A",
    clientName: "김하늘",
    startAt: new Date("2026-12-14T14:00:00+09:00"),
    endAt: new Date("2026-12-14T14:40:00+09:00"),
  };

  // 3 minutes later for child-B -> blocked without reason
  const hitNoReason = guards.evaluateAg06ConsecutivePayment({
    rule: AG06_RULE,
    targetClientId: "child-B",
    targetStartAt: new Date("2026-12-14T14:43:00+09:00"),
    targetEndAt: new Date("2026-12-14T15:23:00+09:00"),
    sameTherapistOtherSessions: [prevSession],
    reason: "",
  });
  assert.ok(hitNoReason);
  assert.equal(hitNoReason.blocked, true);
  assert.equal(hitNoReason.detail.gapMinutes, 3);

  // Same 3 min gap with reason -> passes with audit detail
  const hitWithReason = guards.evaluateAg06ConsecutivePayment({
    rule: AG06_RULE,
    targetClientId: "child-B",
    targetStartAt: new Date("2026-12-14T14:43:00+09:00"),
    targetEndAt: new Date("2026-12-14T15:23:00+09:00"),
    sameTherapistOtherSessions: [prevSession],
    reason: "인접 교실 이동 없이 대기",
  });
  assert.ok(hitWithReason);
  assert.equal(hitWithReason.blocked, false);

  // Exactly 5 minutes gap -> OK (not < 5)
  const fiveMin = guards.evaluateAg06ConsecutivePayment({
    rule: AG06_RULE,
    targetClientId: "child-B",
    targetStartAt: new Date("2026-12-14T14:45:00+09:00"),
    targetEndAt: new Date("2026-12-14T15:25:00+09:00"),
    sameTherapistOtherSessions: [prevSession],
  });
  assert.equal(fiveMin, null);

  // Same child consecutive session -> ignored
  const sameChild = guards.evaluateAg06ConsecutivePayment({
    rule: AG06_RULE,
    targetClientId: "child-A",
    targetStartAt: new Date("2026-12-14T14:42:00+09:00"),
    targetEndAt: new Date("2026-12-14T15:22:00+09:00"),
    sameTherapistOtherSessions: [prevSession],
  });
  assert.equal(sameChild, null);
});

test("AG-07 retro_payment detects delayed payment and cancel-repay, and flags incomplete audit package", () => {
  const sameDay = guards.evaluateAg07RetroPayment({
    rule: AG07_RULE,
    serviceDateIso: "2026-12-13",
    paymentDateIso: "2026-12-13",
    isCancelRepay: false,
  });
  assert.equal(sameDay.isRetro, false);
  assert.equal(sameDay.packageIncompleteFlag, false);

  const delayedIncomplete = guards.evaluateAg07RetroPayment({
    rule: AG07_RULE,
    serviceDateIso: "2026-12-10",
    paymentDateIso: "2026-12-13",
    hasApprovedSessionNote: false,
    hasEvidence: false,
    isOwnerApproved: false,
  });
  assert.equal(delayedIncomplete.isRetro, true);
  assert.equal(delayedIncomplete.daysDelayed, 3);
  assert.equal(delayedIncomplete.packageIncompleteFlag, true);
  assert.ok(delayedIncomplete.hit);

  const sameDayCancelRepay = guards.evaluateAg07RetroPayment({
    rule: AG07_RULE,
    serviceDateIso: "2026-12-13",
    paymentDateIso: "2026-12-13",
    isCancelRepay: true,
    hasApprovedSessionNote: true,
    hasEvidence: true,
    isOwnerApproved: true,
  });
  assert.equal(sameDayCancelRepay.isRetro, true);
  assert.equal(sameDayCancelRepay.packageIncompleteFlag, false);
});

test("AU-08 separated accounting reconciles per-service sum == grand total (0 diff)", () => {
  const summary = guards.summarizeSeparatedAccounting([
    { serviceTypeId: "s1", serviceCode: "dev_rehab", serviceName: "발달재활", direction: "in", category: "gov_claim", amount: 520000, status: "posted", hasEvidence: true },
    { serviceTypeId: "s1", serviceCode: "dev_rehab", serviceName: "발달재활", direction: "in", category: "copay", amount: 10000, status: "posted", hasEvidence: true },
    { serviceTypeId: "s1", serviceCode: "dev_rehab", serviceName: "발달재활", direction: "out", category: "payroll", amount: 250000, status: "posted", hasEvidence: true },
    { serviceTypeId: "s2", serviceCode: "private", serviceName: "일반 자비", direction: "in", category: "private", amount: 70000, status: "posted", hasEvidence: false },
    { serviceTypeId: null, serviceCode: null, serviceName: null, direction: "out", category: "operating", amount: 85000, status: "posted", hasEvidence: true },
    // Voided entry must be excluded
    { serviceTypeId: "s2", serviceCode: "private", serviceName: "일반 자비", direction: "in", category: "private", amount: 999999, status: "voided", hasEvidence: false },
  ]);

  assert.equal(summary.reconciledZeroDiff, true);
  assert.equal(summary.grandTotalIn, 600000);
  assert.equal(summary.grandTotalOut, 335000);
  assert.equal(summary.grandNet, 265000);
  assert.equal(summary.rows.length, 3);
  assert.equal(summary.evidenceCoveragePercent, 80);
});

test("AU-04 expiry classification (D-30 / D-7 / expired) and OWN-10 D-day", () => {
  assert.equal(guards.classifyExpiryStatus("2026-12-10", "2026-12-13").level, "expired");
  assert.equal(guards.classifyExpiryStatus("2026-12-18", "2026-12-13").level, "d7");
  assert.equal(guards.classifyExpiryStatus("2027-01-05", "2026-12-13").level, "d30");
  assert.equal(guards.classifyExpiryStatus("2027-06-01", "2026-12-13").level, "ok");

  const dday = guards.computeAuditDday({
    todayIso: "2026-12-13",
    nextInspectionOn: "2027-01-27",
    qualityEvalOn: "2027-06-30",
  });
  assert.equal(dday.inspectionDaysLeft, 45);
  assert.equal(dday.qualityEvalDaysLeft, 199);
});

test("AU-03 pure ZIP builder produces valid PKZIP with UTF-8 Korean filenames", () => {
  const sampleText = "별표 2 지도점검 테스트 데이터\n".repeat(20);
  const buf = zip.createZipBuffer([
    { name: "00_목차_및_누락체크리스트/목차.csv", content: sampleText },
    { name: "manifest.json", content: JSON.stringify({ ok: true }) },
  ]);

  // Verify local file header signature (PK\x03\x04) and EOCD signature (PK\x05\x06)
  assert.equal(buf.readUInt32LE(0), 0x04034b50);
  assert.equal(buf.readUInt32LE(buf.length - 22), 0x06054b50);
  assert.equal(buf.readUInt16LE(buf.length - 12), 2); // 2 entries

  // Verify first entry name + content round-trip
  const method = buf.readUInt16LE(8);
  const compLen = buf.readUInt32LE(18);
  const nameLen = buf.readUInt16LE(26);
  const entryName = buf.subarray(30, 30 + nameLen).toString("utf8");
  assert.equal(entryName, "00_목차_및_누락체크리스트/목차.csv");
  const payload = buf.subarray(30 + nameLen, 30 + nameLen + compLen);
  const decoded = method === 8 ? inflateRawSync(payload).toString("utf8") : payload.toString("utf8");
  assert.equal(decoded, sampleText);
});

test("audit municipality template registry resolves Jeju default, Seogwipo, and MOHW standard", () => {
  assert.equal(templates.DEFAULT_AUDIT_TEMPLATE_CODE, "jeju_2026");
  assert.equal(templates.CONSENT_FORM_LABEL, "[서식 제7호]");
  assert.ok(templates.GROWTH_REPORT_FORM_LABEL.includes("11-1호"));
  assert.ok(templates.GROWTH_REPORT_FORM_LABEL.includes("제공(중간/종결) 보고서"));

  const jeju = templates.getAuditTemplate("jeju_2026");
  assert.equal(jeju.municipalityLabel, "제주특별자치도 제주시");
  assert.equal(jeju.guidelineYear, 2026);
  assert.equal(jeju.requiresDualSignaturePerSession, true);
  assert.ok(jeju.dualSignatureNotice.includes("제주지역사회서비스지원단"));

  const seogwipo = templates.getAuditTemplate("jeju_seogwipo_2026");
  assert.equal(seogwipo.municipalityLabel, "제주특별자치도 서귀포시");
  assert.equal(seogwipo.requiresDualSignaturePerSession, true);

  const standard = templates.getAuditTemplate("default_2026");
  assert.equal(standard.requiresDualSignaturePerSession, false);
  assert.equal(standard.dualSignatureNotice, null);

  assert.equal(templates.resolveTemplateCodeFromMunicipality(""), "jeju_2026");
  assert.equal(templates.resolveTemplateCodeFromMunicipality(null), "jeju_2026");
  assert.equal(templates.resolveTemplateCodeFromMunicipality("제주특별자치도 제주시"), "jeju_2026");
  assert.equal(templates.resolveTemplateCodeFromMunicipality("제주특별자치도 서귀포시"), "jeju_seogwipo_2026");
  assert.equal(templates.resolveTemplateCodeFromMunicipality("서울특별시 강남구"), "default_2026");

  // Unknown template falls back to default jeju_2026
  assert.equal(templates.getAuditTemplate("unknown_code").code, "jeju_2026");
  assert.equal(templates.isAuditTemplateCode("jeju_2026"), true);
  assert.equal(templates.isAuditTemplateCode("unknown_code"), false);

  const meta = templates.buildAuditPackageSummaryMeta(seogwipo);
  assert.equal(meta.templateCode, "jeju_seogwipo_2026");
  assert.equal(meta.municipality_label, "제주특별자치도 서귀포시");
  assert.equal(meta.guideline_year, 2026);
  assert.ok(meta.law_source.includes("장애아동 복지지원법 시행규칙"));
  assert.equal(meta.dual_signature_required, true);

  const roundTripped = templates.readSnapshotMunicipalityMeta(meta);
  assert.deepEqual(roundTripped, meta);

  const legacyFallback = templates.readSnapshotMunicipalityMeta({}, "default_2026");
  assert.equal(legacyFallback.templateCode, "default_2026");
  assert.equal(legacyFallback.municipality_label, "전국 표준 (보건복지부 기준)");
});

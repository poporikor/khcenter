import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import ts from "typescript";

const source = fs.readFileSync(path.resolve("src/lib/form11.ts"), "utf8");
const output = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const file = path.join(os.tmpdir(), `khcenter-form11-${process.pid}.mjs`);
fs.writeFileSync(file, output);
process.on("exit", () => fs.rmSync(file, { force: true }));

const {
  BLANK_BIRTH_DATE,
  AUDIT_SESSION_CSV_HEADERS,
  calcDurationMinutes,
  formatBirthDateOrBlank,
  maskBirthDateForAudit,
  resolveServiceLocation,
  isDualSignatureMissing,
  summarizeMonthlySessions,
  buildMonthlyRangeUtcBounds,
  formatKstDate,
  formatKstClock,
  buildAuditSessionCsvRow,
} = await import(pathToFileURL(file).href);

test("calcDurationMinutes calculates rounded minutes and guards invalid/negative ranges", () => {
  assert.equal(calcDurationMinutes("2026-12-10T10:00:00+09:00", "2026-12-10T10:40:00+09:00"), 40);
  assert.equal(calcDurationMinutes(new Date("2026-12-10T01:00:00Z"), new Date("2026-12-10T01:50:00Z")), 50);
  assert.equal(calcDurationMinutes("2026-12-10T10:40:00+09:00", "2026-12-10T10:00:00+09:00"), 0);
  assert.equal(calcDurationMinutes("invalid", "2026-12-10T10:00:00+09:00"), 0);
});

test("formatBirthDateOrBlank, maskBirthDateForAudit, and resolveServiceLocation handle blanks cleanly", () => {
  assert.equal(formatBirthDateOrBlank(null), BLANK_BIRTH_DATE);
  assert.equal(formatBirthDateOrBlank("   "), BLANK_BIRTH_DATE);
  assert.equal(formatBirthDateOrBlank("1991-03-15"), "1991-03-15");

  assert.equal(maskBirthDateForAudit("2018-07-22", false), "2018-07-22");
  assert.equal(maskBirthDateForAudit("2018-07-22", true), "2018-**-**");
  assert.equal(maskBirthDateForAudit(null, true), "");

  assert.equal(resolveServiceLocation("언어치료실 1", "제주시 연동 123"), "언어치료실 1");
  assert.equal(resolveServiceLocation("  ", "제주시 연동 123"), "제주시 연동 123");
  assert.equal(resolveServiceLocation(null, null), "");
});

test("summarizeMonthlySessions computes total minutes and detects missing dual signatures", () => {
  const sessions = [
    {
      appointmentId: "a1",
      startAt: "2026-12-03T14:00:00+09:00",
      endAt: "2026-12-03T14:40:00+09:00",
      signatures: {
        guardian: { signedAt: "2026-12-03T14:41:00+09:00", contentSha256: "abc" },
        provider: { signedAt: "2026-12-03T14:42:00+09:00", contentSha256: "def" },
      },
    },
    {
      appointmentId: "a2",
      startAt: "2026-12-10T14:00:00+09:00",
      endAt: "2026-12-10T14:50:00+09:00",
      signatures: {
        guardian: null,
        provider: { signedAt: "2026-12-10T14:52:00+09:00", contentSha256: "ghi" },
      },
    },
    {
      appointmentId: "a3",
      startAt: "2026-12-17T14:00:00+09:00",
      endAt: "2026-12-17T14:40:00+09:00",
      signatures: {
        guardian: null,
        provider: null,
      },
    },
  ];

  assert.equal(isDualSignatureMissing(sessions[0].signatures), false);
  assert.equal(isDualSignatureMissing(sessions[1].signatures), true);

  const summary = summarizeMonthlySessions(sessions);
  assert.equal(summary.totalSessions, 3);
  assert.equal(summary.totalMinutes, 130);
  assert.equal(summary.signedBothCount, 1);
  assert.equal(summary.signedGuardianCount, 1);
  assert.equal(summary.signedProviderCount, 2);
  assert.equal(summary.missingGuardianCount, 2);
  assert.equal(summary.missingProviderCount, 1);
  assert.equal(summary.missingAnySignatureCount, 2);
  assert.deepEqual(summary.missingSignatureSessionIds, ["a2", "a3"]);
});

test("buildMonthlyRangeUtcBounds and KST formatters handle year rollover accurately", () => {
  assert.deepEqual(buildMonthlyRangeUtcBounds("2026-12"), {
    startIso: "2026-12-01T00:00:00+09:00",
    endIso: "2027-01-01T00:00:00+09:00",
  });
  assert.equal(buildMonthlyRangeUtcBounds("2026-13"), null);

  // 2026-12-01T15:30:00Z == 2026-12-02 00:30 KST
  assert.equal(formatKstDate("2026-12-01T15:30:00Z"), "2026-12-02");
  assert.equal(formatKstClock("2026-12-01T15:30:00Z"), "00:30");
});

test("AUDIT_SESSION_CSV_HEADERS and buildAuditSessionCsvRow include all required Form 11 & signature fields", () => {
  assert.equal(AUDIT_SESSION_CSV_HEADERS.length, 18);
  assert.ok(AUDIT_SESSION_CSV_HEADERS.includes("이용자생년월일"));
  assert.ok(AUDIT_SESSION_CSV_HEADERS.includes("시작시간"));
  assert.ok(AUDIT_SESSION_CSV_HEADERS.includes("종료시간"));
  assert.ok(AUDIT_SESSION_CSV_HEADERS.includes("총제공시간(분)"));
  assert.ok(AUDIT_SESSION_CSV_HEADERS.includes("제공장소"));
  assert.ok(AUDIT_SESSION_CSV_HEADERS.includes("보호자서명여부"));
  assert.ok(AUDIT_SESSION_CSV_HEADERS.includes("보호자서명시각"));
  assert.ok(AUDIT_SESSION_CSV_HEADERS.includes("보호자서명해시"));
  assert.ok(AUDIT_SESSION_CSV_HEADERS.includes("제공인력서명여부"));
  assert.ok(AUDIT_SESSION_CSV_HEADERS.includes("제공인력서명시각"));
  assert.ok(AUDIT_SESSION_CSV_HEADERS.includes("제공인력서명해시"));

  const maskName = (name, mask) => (mask ? `${name[0]}*${name.at(-1)}` : name);
  const row = buildAuditSessionCsvRow(
    {
      serviceName: "발달재활서비스",
      clientName: "김하늘",
      clientBirthDate: "2019-05-01",
      therapistName: "이치료",
      sessionDate: "2026-12-10",
      startTime: "14:00",
      endTime: "14:40",
      durationMinutes: 40,
      room: null,
      orgAddress: "제주시 연동 100",
      status: "done",
      noteStatus: "approved",
      noteVersion: 2,
      guardianSignedAt: "2026-12-10 14:41:00",
      guardianContentSha256: "aaaa1111",
      providerSignedAt: null,
      providerContentSha256: null,
    },
    { maskPii: true, maskName },
  );

  assert.equal(row.length, AUDIT_SESSION_CSV_HEADERS.length);
  assert.equal(row[0], "발달재활서비스");
  assert.equal(row[1], "김*늘");
  assert.equal(row[2], "2019-**-**");
  assert.equal(row[5], "14:00");
  assert.equal(row[6], "14:40");
  assert.equal(row[7], 40);
  assert.equal(row[8], "제주시 연동 100");
  assert.equal(row[12], "Y");
  assert.equal(row[13], "2026-12-10 14:41:00");
  assert.equal(row[14], "aaaa1111");
  assert.equal(row[15], "N");
  assert.equal(row[16], "");
  assert.equal(row[17], "");
});

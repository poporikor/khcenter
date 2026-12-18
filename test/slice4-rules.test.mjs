import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import ts from "typescript";

// Transpile into a temp dir that keeps the "./ai/adapter" relative layout
// so the internal imports resolve (same pattern as report-rules.test.mjs).
const tmpDir = path.join(os.tmpdir(), `khcenter-slice4-${process.pid}-${Math.random().toString(36).slice(2)}`);
const loadTs = (relPath, relOut) => {
  const output = ts
    .transpileModule(fs.readFileSync(path.resolve(relPath), "utf8"), {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    })
    .outputText.replace(/from "\.\/ai\/adapter"/g, 'from "./ai/adapter.mjs"')
    .replace(/from "\.\/intelligence-rules"/g, 'from "./intelligence-rules.mjs"');
  const out = path.join(tmpDir, relOut);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, output);
  return pathToFileURL(out).href;
};
process.on("exit", () => fs.rmSync(tmpDir, { recursive: true, force: true }));

loadTs("src/lib/ai/adapter.ts", "ai/adapter.mjs");
loadTs("src/lib/intelligence-rules.ts", "intelligence-rules.mjs");
const matchingUrl = loadTs("src/lib/matching-rules.ts", "matching-rules.mjs");
const growthUrl = loadTs("src/lib/growth-rules.ts", "growth-rules.mjs");

const matching = await import(matchingUrl);
const growth = await import(growthUrl);

const KST = "+09:00";

test("suggestMakeupSlots prefers the same time of day on free days", () => {
  const sourceStartAt = new Date("2026-12-10T15:00:00" + KST);
  const suggestions = matching.suggestMakeupSlots({
    sourceStartAt,
    durationMinutes: 40,
    busy: [],
    fromDate: "2026-12-11",
    days: 14,
  });
  assert.equal(suggestions.length, 3);
  assert.equal(suggestions[0].date, "2026-12-11");
  assert.equal(suggestions[0].startTime, "15:00");
  assert.equal(suggestions[0].reason, "same_time");
  assert.equal(suggestions[1].date, "2026-12-12");
});

test("suggestMakeupSlots skips busy same-time slots and uses therapist gaps", () => {
  const sourceStartAt = new Date("2026-12-10T15:00:00" + KST);
  const busy = [
    { start: new Date("2026-12-11T14:00:00" + KST), end: new Date("2026-12-11T15:20:00" + KST) },
    { start: new Date("2026-12-11T16:20:00" + KST), end: new Date("2026-12-11T17:00:00" + KST) },
  ];
  const suggestions = matching.suggestMakeupSlots({
    sourceStartAt,
    durationMinutes: 40,
    busy,
    fromDate: "2026-12-11",
    days: 3,
  });
  // 12-11 15:00 is busy → gap 15:20–16:20 on 12-11 first, then 12-12 same time.
  assert.equal(suggestions[0].date, "2026-12-11");
  assert.equal(suggestions[0].startTime, "15:20");
  assert.equal(suggestions[0].reason, "gap");
  assert.equal(suggestions[1].date, "2026-12-12");
  assert.equal(suggestions[1].reason, "same_time");
});

test("suggestMakeupSlots never exceeds 3 candidates and ignores the past day", () => {
  const sourceStartAt = new Date("2026-12-10T15:00:00" + KST);
  const suggestions = matching.suggestMakeupSlots({
    sourceStartAt,
    durationMinutes: 40,
    busy: [],
    fromDate: "2026-12-11",
    days: 31,
    maxCandidates: 3,
  });
  assert.equal(suggestions.length, 3);
  for (const suggestion of suggestions) {
    assert.ok(suggestion.startAt.getTime() > sourceStartAt.getTime());
  }
});

test("suggestMakeupSlots skips gaps too small for the session length", () => {
  const sourceStartAt = new Date("2026-12-10T15:00:00" + KST);
  const busy = [
    { start: new Date("2026-12-11T14:00:00" + KST), end: new Date("2026-12-11T15:20:00" + KST) },
    { start: new Date("2026-12-11T15:50:00" + KST), end: new Date("2026-12-11T17:00:00" + KST) },
  ];
  const suggestions = matching.suggestMakeupSlots({
    sourceStartAt,
    durationMinutes: 40,
    busy,
    fromDate: "2026-12-11",
    days: 2,
  });
  // 30-minute gap is smaller than 40 minutes → falls through to 12-12 same time.
  assert.equal(suggestions[0].date, "2026-12-12");
});

test("growthPeriod walks 6-month cycles and flags D-30", () => {
  const period = growth.growthPeriod("2026-01-10", "2026-06-01");
  assert.equal(period.cycle, 1);
  assert.equal(period.periodStart, "2026-01-10");
  assert.equal(period.periodEnd, "2026-07-09");
  assert.equal(period.d30, "2026-06-10");
  assert.equal(period.due, false);

  const due = growth.growthPeriod("2026-01-10", "2026-06-10");
  assert.equal(due.due, true);

  const nextCycle = growth.growthPeriod("2026-01-10", "2026-07-20");
  assert.equal(nextCycle.cycle, 2);
  assert.equal(nextCycle.periodStart, "2026-07-10");
  assert.equal(nextCycle.periodEnd, "2027-01-09");
});

test("addMonthsKey clamps end of month", () => {
  assert.equal(growth.addMonthsKey("2026-08-31", 6), "2027-02-28");
  assert.equal(growth.addMonthsKey("2026-01-10", 6), "2026-07-10");
});

test("buildGrowth6mReport counts sessions, trends goal scores, and stays mock", () => {
  const period = growth.growthPeriod("2026-01-10", "2026-06-10");
  const payload = growth.buildGrowth6mReport({
    clientName: "테스트아동",
    period,
    sessions: [
      { noteId: "n1", date: "2026-02-01", goal: "어휘", goalScores: { g1: 2 } },
      { noteId: "n2", date: "2026-04-01", goal: "어휘", goalScores: { g1: 3 } },
    ],
    scheduledCount: 3,
  });
  assert.equal(payload.sessionCount, 2);
  assert.equal(payload.scheduledCount, 3);
  assert.equal(payload.model, "mock");
  assert.equal(payload.sourceNoteIds.length, 2);
  assert.equal(payload.goalSeries[0].trend, "up");
  assert.ok(payload.sentences.length > 0);
  // 변화 요약은 규칙 기반 mock 문장 — 진단·예후 단정이 없어야 한다.
  for (const sentence of payload.sentences) {
    assert.ok(!/진단|예후|완치/.test(sentence));
  }
});

test("normalizeGrowthPayload safely handles legacy/seed payloads without goalSeries or sentences", () => {
  const normalized = growth.normalizeGrowthPayload(
    { summary: "6개월 누적 언어표현 목표 달성률 82%(가짜 시드)", sessionsCount: 24, trend: "up" },
    { clientName: "하늘", periodStart: "2026-06-01", periodEnd: "2026-11-30" },
  );
  assert.equal(normalized.clientName, "하늘");
  assert.equal(normalized.sessionCount, 24);
  assert.equal(normalized.scheduledCount, 24);
  assert.deepEqual(normalized.goalSeries, []);
  assert.deepEqual(normalized.sentences, ["6개월 누적 언어표현 목표 달성률 82%(가짜 시드)"]);
});

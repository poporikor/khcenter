import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import ts from "typescript";

// Transpile report-rules.ts + ai/adapter.ts into a temp dir that keeps the
// "./ai/adapter" relative layout so the internal import resolves.
const tmpDir = path.join(os.tmpdir(), `khcenter-report-rules-${process.pid}-${Math.random().toString(36).slice(2)}`);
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

const adapterUrl = loadTs("src/lib/ai/adapter.ts", "ai/adapter.mjs");
loadTs("src/lib/intelligence-rules.ts", "intelligence-rules.mjs");
const rulesUrl = loadTs("src/lib/report-rules.ts", "report-rules.mjs");

const { TERMINOLOGY_DICTIONARY, filterForbidden, generateReport, toPlainLanguage } = await import(adapterUrl);
const { buildParentMonthlyReport, canTransition, monthLabel, validateTransition } = await import(rulesUrl);

// 1. terminology dictionary converts clinical terms to plain language
assert.equal(toPlainLanguage("조음 연습과 어휘 확장"), "말소리 내기 연습과 단어 확장");
assert.equal(toPlainLanguage("표현어휘 늘리기"), "꺼내 쓰는 단어 늘리기");
assert.ok(TERMINOLOGY_DICTIONARY["조음"]);

// 2. forbidden filter blocks diagnostic/prognosis/cure/comparison claims
const blocked = filterForbidden([
  "이번 달 8회 중 7회 참여했어요.",
  "자폐 스펙트럼 진단에 근거해 예후가 좋습니다.",
  "완치에 가까워요.",
  "또래보다 빠릅니다.",
  "말소리가 안정적으로 나와요.",
]);
assert.deepEqual(blocked.allowed, ["이번 달 8회 중 7회 참여했어요.", "말소리가 안정적으로 나와요."]);
assert.equal(blocked.blocked.length, 3);

// 3. mock adapter always labels model 'mock' and applies the filter
const report = generateReport("parent_monthly", {
  clientName: "테스트아동",
  periodLabel: "12월",
  sessionCount: 7,
  scheduledCount: 8,
  goals: [{ goalId: "g1", text: "조음 정확도", latest: 4, trend: "up" }],
  activities: ["단어 카드 활동"],
  missions: ["집에서 그림 카드 말하기"],
});
assert.equal(report.model, "mock");
assert.ok(report.sentences.some((s) => s.includes("7회에 참여")));
assert.ok(report.sentences.some((s) => s.includes("말소리 내기 정확도")));

// 4. buildParentMonthlyReport uses approved notes only (caller passes approved set)
const built = buildParentMonthlyReport({
  clientName: "테스트아동",
  monthKey: "2026-12",
  scheduledCount: 8,
  missions: [],
  sessions: [
    { noteId: "n1", date: "2026-12-03", domain: "expr", activity: "단어 카드", evaluation: "좋음", goal: "어휘", goalScores: { g1: 2 } },
    { noteId: "n2", date: "2026-12-10", domain: "expr", activity: "문장 만들기", evaluation: "보통", goal: "어휘", goalScores: { g1: 3 } },
    { noteId: "n3", date: "2026-12-17", domain: "arti", activity: "그림 설명", evaluation: "좋음", goal: "조음", goalScores: { g1: 4 } },
  ],
});
assert.equal(built.sessionCount, 3);
assert.equal(built.scheduledCount, 8);
assert.deepEqual(built.sourceNoteIds, ["n1", "n2", "n3"]);
assert.equal(built.model, "mock");
assert.equal(built.goalSeries.length, 1);
assert.equal(built.goalSeries[0].trend, "up");
assert.ok(built.sentences.every((s) => filterForbidden([s]).blocked.length === 0));

// 5. empty data still produces a valid draft
const empty = buildParentMonthlyReport({
  clientName: "빈아동",
  monthKey: "2026-11",
  scheduledCount: 0,
  missions: [],
  sessions: [],
});
assert.equal(empty.sessionCount, 0);
assert.deepEqual(empty.sourceNoteIds, []);
assert.ok(empty.sentences.length > 0);

// 6. state transitions
assert.ok(canTransition("draft", "review"));
assert.ok(canTransition("review", "approved"));
assert.ok(canTransition("review", "rejected"));
assert.ok(canTransition("approved", "published"));
assert.ok(!canTransition("draft", "approved"));
assert.ok(!canTransition("review", "published"));
assert.ok(!canTransition("published", "draft"));
assert.equal(validateTransition("review", "rejected", null), "rejected_reason_required");
assert.equal(validateTransition("review", "rejected", "  "), "rejected_reason_required");
assert.equal(validateTransition("review", "approved"), null);
assert.equal(validateTransition("draft", "approved"), "invalid report transition: draft -> approved");

assert.equal(monthLabel("2026-12"), "12월");

console.log("report-rules tests passed");

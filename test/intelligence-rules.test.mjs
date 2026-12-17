import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import ts from "typescript";

const source = fs.readFileSync(path.resolve("src/lib/intelligence-rules.ts"), "utf8");
const output = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const compiled = path.join(os.tmpdir(), `khcenter-intelligence-${process.pid}.mjs`);
fs.writeFileSync(compiled, output);
process.on("exit", () => fs.rmSync(compiled, { force: true }));

const { goalProgressSeries, weeklyMetrics, weeklyActions } = await import(
  pathToFileURL(compiled).href
);

test("goal series is empty without entries", () => {
  assert.deepEqual(goalProgressSeries([]), []);
});

test("one entry gives a single point with trend none", () => {
  const series = goalProgressSeries([{ date: "2026-12-01", scores: { g1: 2 } }]);
  assert.equal(series.length, 1);
  assert.equal(series[0].goalId, "g1");
  assert.deepEqual(series[0].points, [{ date: "2026-12-01", score: 2 }]);
  assert.equal(series[0].latest, 2);
  assert.equal(series[0].trend, "none");
});

test("three goals are capped to the first three by goal id", () => {
  const entries = [
    { date: "2026-12-01", scores: { g3: 1, g1: 2, g2: 3, g4: 4 } },
    { date: "2026-12-08", scores: { g1: 3, g2: 3, g3: 2, g4: 4 } },
  ];
  const series = goalProgressSeries(entries);
  assert.deepEqual(series.map((s) => s.goalId), ["g1", "g2", "g3"]);
});

test("trend rises when the last score beats the first and falls on decline", () => {
  const up = goalProgressSeries([
    { date: "2026-12-01", scores: { g1: 1 } },
    { date: "2026-12-08", scores: { g1: 4 } },
  ]);
  assert.equal(up[0].trend, "up");
  const down = goalProgressSeries([
    { date: "2026-12-01", scores: { g1: 4 } },
    { date: "2026-12-08", scores: { g1: 2 } },
  ]);
  assert.equal(down[0].trend, "down");
  const flat = goalProgressSeries([
    { date: "2026-12-01", scores: { g1: 2 } },
    { date: "2026-12-08", scores: { g1: 2 } },
  ]);
  assert.equal(flat[0].trend, "flat");
});

test("weekly metrics avoid NaN with zero denominators", () => {
  const empty = weeklyMetrics({
    consultScheduled: 0,
    consultTotal: 0,
    missingNotes: 0,
    expectedAmount: 0,
    paidAmount: 0,
    activeClients: 0,
    scheduledSessions: 0,
  });
  assert.equal(empty.conversionRate, 0);
  assert.equal(empty.usageRate, 0);
  assert.equal(empty.outstandingAmount, 0);

  const partial = weeklyMetrics({
    consultScheduled: 0,
    consultTotal: 0,
    missingNotes: 2,
    expectedAmount: 100000,
    paidAmount: 40000,
    activeClients: 8,
    scheduledSessions: 30,
  });
  assert.equal(partial.conversionRate, 0);
  assert.equal(partial.missingNotes, 2);
  assert.equal(partial.outstandingAmount, 60000);
  assert.equal(partial.usageRate, Math.round((30 / 8) * 100));
});

test("actions are ranked by severity and capped to three", () => {
  const metrics = weeklyMetrics({
    consultScheduled: 1,
    consultTotal: 4,
    missingNotes: 3,
    expectedAmount: 500000,
    paidAmount: 100000,
    activeClients: 10,
    scheduledSessions: 2,
  });
  const actions = weeklyActions(metrics);
  assert.deepEqual(actions.map((a) => a.kind), ["missing_notes", "outstanding", "conversion"]);
  assert.equal(actions.length, 3);
});

test("clean week returns the all_good action", () => {
  const actions = weeklyActions(
    weeklyMetrics({
      consultScheduled: 0,
      consultTotal: 0,
      missingNotes: 0,
      expectedAmount: 100,
      paidAmount: 100,
      activeClients: 0,
      scheduledSessions: 0,
    }),
  );
  assert.deepEqual(actions.map((a) => a.kind), ["all_good"]);
});

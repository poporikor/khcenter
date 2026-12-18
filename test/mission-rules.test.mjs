import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import ts from "typescript";

const source = fs.readFileSync(path.resolve("src/lib/mission-rules.ts"), "utf8");
const output = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const compiled = path.join(os.tmpdir(), `khcenter-mission-${process.pid}.mjs`);
fs.writeFileSync(compiled, output);
process.on("exit", () => fs.rmSync(compiled, { force: true }));

const { suggestMissions, validateMissionInput, canTransitionMission } = await import(
  pathToFileURL(compiled).href
);

test("suggested missions are 5 minutes or less", () => {
  for (const domain of ["speech", "language", "social", "play", "sensory", "unknown"]) {
    for (const suggestion of suggestMissions(domain, "낱말 말하기")) {
      assert.ok(suggestion.durationMinutes >= 1 && suggestion.durationMinutes <= 5);
      assert.ok(suggestion.title.length > 0);
      assert.equal(suggestion.domain, domain);
    }
  }
});

test("goal text steers the instruction", () => {
  const [first] = suggestMissions("speech", "두 음절 낱말");
  assert.ok(first.instruction.includes("두 음절 낱말"));
});

test("mission input validation rejects long titles and over-5 minutes", () => {
  assert.deepEqual(validateMissionInput({ title: "그림 카드", durationMinutes: 5 }), {});
  assert.ok(validateMissionInput({ title: "  ", durationMinutes: 3 }).title);
  assert.ok(validateMissionInput({ title: "x".repeat(201), durationMinutes: 3 }).title);
  assert.ok(validateMissionInput({ title: "ok", durationMinutes: 6 }).durationMinutes);
  assert.ok(validateMissionInput({ title: "ok", durationMinutes: 0 }).durationMinutes);
});

test("mission status transitions follow draft→approved→sent→done", () => {
  assert.ok(canTransitionMission("draft", "approved"));
  assert.ok(canTransitionMission("approved", "sent"));
  assert.ok(canTransitionMission("sent", "done"));
  assert.ok(canTransitionMission("sent", "skipped"));
  assert.equal(canTransitionMission("draft", "sent"), false);
  assert.equal(canTransitionMission("draft", "done"), false);
  assert.equal(canTransitionMission("approved", "draft"), false);
  assert.equal(canTransitionMission("done", "sent"), false);
});

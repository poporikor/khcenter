import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import ts from "typescript";

const source = fs.readFileSync(path.resolve("src/lib/service-profile-rules.ts"), "utf8");
const output = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const compiled = path.join(os.tmpdir(), `khcenter-profile-${process.pid}.mjs`);
fs.writeFileSync(compiled, output);
process.on("exit", () => fs.rmSync(compiled, { force: true }));

const {
  parseGrades,
  parseRecordItems,
  serviceBadgeClass,
  validateProfileInput,
  assertBadgeKey,
} = await import(pathToFileURL(compiled).href);

const valid = {
  unitPrice: "45000",
  effectiveFrom: "2026-12-01",
  monthlySessionLimit: "16",
  termSessionLimit: "48",
  billingCycle: "evoucher_3period",
  formSet: "발달재활 표준 서식",
  recordItems: "목표, 활동, 아동 반응",
  grades: [
    {
      code: "A",
      label: "가형",
      incomeBasis: "기준중위 70% 이하",
      governmentSupport: "40000",
      selfPay: "5000",
    },
  ],
};

test("valid service profile passes and keeps its grade code", () => {
  assert.deepEqual(validateProfileInput(valid), {});
  const grades = parseGrades(valid.grades);
  assert.equal(grades[0].code, "A");
  assert.equal(grades[0].selfPay, 5000);
  assert.deepEqual(parseRecordItems("목표, 활동\n평가"), ["목표", "활동", "평가"]);
});

test("profile rejects bad money, date, cycle and record items", () => {
  const errors = validateProfileInput({
    ...valid,
    unitPrice: "-1",
    effectiveFrom: "2026-02-30",
    billingCycle: "weekly",
    formSet: "",
    recordItems: "",
  });
  assert.ok(errors.unitPrice);
  assert.ok(errors.effectiveFrom);
  assert.ok(errors.billingCycle);
  assert.ok(errors.formSet);
  assert.ok(errors.recordItems);
});

test("profile needs at least one complete grade row", () => {
  assert.ok(validateProfileInput({ ...valid, grades: [] }).grades);
  assert.ok(
    validateProfileInput({
      ...valid,
      grades: [{ ...valid.grades[0], label: "" }],
    }).grades,
  );
  assert.ok(
    validateProfileInput({
      ...valid,
      grades: [{ ...valid.grades[0], selfPay: "오천" }],
    }).grades,
  );
});

test("badge colors stay inside the fixed six-key palette", () => {
  assert.match(serviceBadgeClass("sage"), /biz-rehab/);
  assert.match(serviceBadgeClass("amber"), /biz-school/);
  assert.match(serviceBadgeClass("unknown"), /ivory/);
  assert.equal(assertBadgeKey("coral"), true);
  assert.equal(assertBadgeKey("black"), false);
});

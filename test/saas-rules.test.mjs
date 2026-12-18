import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import ts from "typescript";

const source = fs.readFileSync(path.resolve("src/lib/saas-rules.ts"), "utf8");
const output = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const compiled = path.join(os.tmpdir(), `khcenter-saas-rules-${process.pid}.mjs`);
fs.writeFileSync(compiled, output);
process.on("exit", () => fs.rmSync(compiled, { force: true }));

const {
  PLAN_RULES,
  PLAN_ORDER,
  checkLimit,
  isFeatureEnabled,
  comparePlans,
  canChangePlan,
  nextPlan,
} = await import(pathToFileURL(compiled).href);

// checkLimit
assert.equal(checkLimit(4, 5).allowed, true);
assert.equal(checkLimit(5, 5).allowed, false);
assert.equal(checkLimit(999, null).allowed, true, "null limit = unlimited");
assert.equal(checkLimit(0, 5).limit, 5);

// isFeatureEnabled
assert.equal(isFeatureEnabled("free", "notes"), true);
assert.equal(isFeatureEnabled("free", "payroll"), false);
assert.equal(isFeatureEnabled("pro", "payroll"), true);
assert.equal(isFeatureEnabled("enterprise", "anything"), true, "enterprise = all features");

// comparePlans
assert.equal(comparePlans("pro", "free"), 1);
assert.equal(comparePlans("free", "pro"), -1);
assert.equal(comparePlans("starter", "starter"), 0);

// canChangePlan / nextPlan
assert.equal(canChangePlan("free", "pro"), true);
assert.equal(canChangePlan("pro", "pro"), false);
assert.equal(nextPlan("free"), "starter");
assert.equal(nextPlan("enterprise"), null);

// plan table sanity: limits ordered ascending, enterprise unlimited
assert.deepEqual(PLAN_ORDER, ["free", "starter", "pro", "enterprise"]);
assert.equal(PLAN_RULES.enterprise.maxChildren, null);
assert.ok(PLAN_RULES.free.maxChildren < PLAN_RULES.starter.maxChildren);
assert.ok(PLAN_RULES.starter.maxChildren < PLAN_RULES.pro.maxChildren);

console.log("saas-rules ok");

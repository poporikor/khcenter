import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import ts from "typescript";

const source = fs.readFileSync(path.resolve("src/lib/billing-rules.ts"), "utf8");
const output = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const compiled = path.join(os.tmpdir(), `khcenter-billing-${process.pid}.mjs`);
fs.writeFileSync(compiled, output);
process.on("exit", () => fs.rmSync(compiled, { force: true }));

const {
  expectedSessionAmount,
  formatWon,
  isMonthKey,
  monthBounds,
  shiftMonthKey,
  summarizeMonth,
} = await import(pathToFileURL(compiled).href);

test("private sessions use unit price, vouchers use self-pay", () => {
  assert.equal(expectedSessionAmount("private", 70000, 5000), 70000);
  assert.equal(expectedSessionAmount("voucher", 45000, 5000), 5000);
  assert.equal(expectedSessionAmount("local", 45000, null), 0);
});

test("month summary reports expected, paid, unpaid and keeps overpayments out of unpaid", () => {
  const summary = summarizeMonth(
    [
      { clientId: "a", clientName: "김하늘", expected: 15000 },
      { clientId: "b", clientName: "이지우", expected: 140000 },
      { clientId: "c", clientName: "박서준", expected: 5000 },
    ],
    [
      { clientId: "a", paid: 10000 },
      { clientId: "b", paid: 200000 },
    ],
  );
  assert.deepEqual(summary.rows, [
    { clientId: "a", clientName: "김하늘", expected: 15000, paid: 10000, unpaid: 5000 },
    { clientId: "c", clientName: "박서준", expected: 5000, paid: 0, unpaid: 5000 },
    { clientId: "b", clientName: "이지우", expected: 140000, paid: 200000, unpaid: 0 },
  ]);
  assert.equal(summary.totalExpected, 160000);
  assert.equal(summary.totalPaid, 210000);
  assert.equal(summary.totalUnpaid, 10000);
});

test("month keys and bounds", () => {
  assert.equal(isMonthKey("2026-12"), true);
  assert.equal(isMonthKey("2026-13"), false);
  assert.equal(shiftMonthKey("2026-12", 1), "2027-01");
  assert.deepEqual(monthBounds("2026-12"), { start: "2026-12-01", next: "2027-01-01" });
  assert.equal(formatWon(15000), "₩15,000");
  assert.match(formatWon(15000, "vi"), /15\.000\s₩/);
});

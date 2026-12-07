import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import ts from "typescript";

const source = fs.readFileSync(path.resolve("src/lib/voucher-rules.ts"), "utf8");
const output = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const compiled = path.join(os.tmpdir(), `khcenter-voucher-${process.pid}.mjs`);
fs.writeFileSync(compiled, output);
process.on("exit", () => fs.rmSync(compiled, { force: true }));

const { validateDeduction, validateVoucherAccountInput, voucherExpiryState } = await import(
  pathToFileURL(compiled).href
);

const account = {
  gradeCode: "A",
  periodStart: "2026-01-01",
  periodEnd: "2026-12-31",
  monthlyLimit: "16",
  remainingSessions: "2",
  expiresOn: "2026-12-27",
};

test("valid voucher account passes", () => {
  assert.deepEqual(validateVoucherAccountInput(account), {});
});

test("voucher account rejects reversed periods and bad limits", () => {
  const errors = validateVoucherAccountInput({
    ...account,
    periodEnd: "2025-12-31",
    monthlyLimit: "0",
    remainingSessions: "-1",
    expiresOn: "2025-12-31",
  });
  assert.ok(errors.periodEnd);
  assert.ok(errors.monthlyLimit);
  assert.ok(errors.remainingSessions);
  assert.ok(errors.expiresOn);
});

test("expiring balance is highlighted and empty is expired", () => {
  assert.equal(voucherExpiryState("2026-12-27", 2, "2026-12-07"), "soon");
  assert.equal(voucherExpiryState("2027-06-27", 2, "2026-12-07"), "ok");
  assert.equal(voucherExpiryState("2026-12-01", 2, "2026-12-07"), "expired");
  assert.equal(voucherExpiryState("2027-06-27", 0, "2026-12-07"), "expired");
});

test("deduction cannot exceed the remaining balance", () => {
  assert.deepEqual(validateDeduction("2", 2), {});
  assert.ok(validateDeduction("3", 2).amount);
  assert.ok(validateDeduction("0", 2).amount);
});

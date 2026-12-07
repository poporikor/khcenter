import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import ts from "typescript";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "khcenter-format-"));
for (const name of ["format", "validation"]) {
  const source = fs.readFileSync(path.resolve(`src/lib/${name}.ts`), "utf8");
  const output = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;
  fs.writeFileSync(path.join(dir, `${name}.js`), output);
}
process.on("exit", () => fs.rmSync(dir, { recursive: true, force: true }));

const require = createRequire(import.meta.url);
const {
  formatTime,
  formatDateWithYear,
  formatDateOnly,
  formatDateTime,
  formatBirthDate,
  kstDateKey,
} = require(path.join(dir, "format.js"));

const at = (iso) => new Date(iso);

test("time and date-time display is pinned to Asia/Seoul for every locale", () => {
  const lateUtc = at("2026-12-04T15:30:00Z");
  assert.equal(formatTime(lateUtc, "ko"), "00:30");
  assert.equal(formatTime(lateUtc, "en"), "00:30");
  assert.equal(formatTime(lateUtc, "vi"), "00:30");
  assert.equal(kstDateKey(lateUtc), "2026-12-05");
  assert.equal(formatDateTime(lateUtc, "en"), "12/5, 00:30");
});

test("long dates follow the requested locale, not Korean", () => {
  const date = at("2026-12-04T03:00:00Z");
  assert.match(formatDateWithYear(date, "ko"), /12월/);
  assert.match(formatDateWithYear(date, "en"), /December/);
  assert.match(formatDateWithYear(date, "ja"), /12月/);
  assert.match(formatDateWithYear(date, "vi"), /tháng 12/);
  assert.notEqual(formatDateWithYear(date, "ko"), formatDateWithYear(date, "en"));
});

test("date-only values keep their calendar day in every locale", () => {
  assert.equal(formatDateOnly("2026-12-04", "ko"), "2026. 12. 04.");
  assert.equal(formatDateOnly("2026-12-04", "en"), "12/04/2026");
  assert.equal(formatDateOnly("2026-12-04", "vi"), "04/12/2026");
  assert.equal(formatDateOnly("", "en"), "");
  assert.equal(formatBirthDate("2015-03-12", "ko"), "2015. 03. 12.");
  assert.equal(formatBirthDate("2015-03-12", "en"), "03/12/2015");
});

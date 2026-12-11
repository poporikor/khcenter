import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import ts from "typescript";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "khcenter-i18n-"));
for (const name of ["ko", "en", "ja", "vi", "tl", "index"]) {
  const source = fs.readFileSync(path.resolve(`src/lib/i18n/${name}.ts`), "utf8");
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
const { locales, getMessages, formatMessage } = require(path.join(dir, "index.js"));

const keys = (value, prefix = "") =>
  Object.entries(value).flatMap(([key, child]) => {
    const next = prefix ? `${prefix}.${key}` : key;
    return child && typeof child === "object" ? keys(child, next) : [next];
  });

test("all five locale dictionaries have the same key structure", () => {
  const expected = keys(getMessages("ko")).sort();
  assert.deepEqual(locales, ["ko", "en", "ja", "vi", "tl"]);
  for (const locale of locales) {
    assert.deepEqual(keys(getMessages(locale)).sort(), expected, `${locale} keys`);
  }
});

test("formatMessage fills named placeholders and leaves unknown keys visible", () => {
  assert.equal(formatMessage("{name} {count}회", { name: "김하늘", count: 2 }), "김하늘 2회");
  assert.equal(formatMessage("{missing}", {}), "{missing}");
});

test("new stage 5 screen keys are present in Korean", () => {
  const ko = getMessages("ko");
  assert.equal(ko.services.title, "사업 프로필");
  assert.equal(ko.voucher.title, "바우처 잔여");
  assert.equal(ko.payments.unpaid, "미수금");
  assert.equal(ko.ownerHome.title, "원장 홈");
  assert.equal(ko.ownerHome.payrollEstimate, "이번 달 급여 예상");
  assert.equal(ko.nav.services, "사업");
  assert.equal(ko.nav.payroll, "급여");
});

test("stage 6 screens carry real translations in every supported language", () => {
  const ko = getMessages("ko");
  assert.equal(ko.clients.title, "아동");
  assert.equal(ko.schedule.title, "일정");
  assert.equal(ko.noteDetail.writeTitle, "일지 작성");
  assert.equal(ko.status.appointment.done, "완료");
  assert.equal(ko.serviceReg.title, "사업 등록");

  const expected = {
    en: { clients: "Children", done: "Done", note: "Write note" },
    ja: { clients: "児童", done: "完了", note: "記録を書く" },
    vi: { clients: "Trẻ em", done: "Hoàn thành", note: "Viết ghi chú" },
    tl: { clients: "Mga bata", done: "Tapos", note: "Sumulat ng tala" },
  };
  for (const [locale, want] of Object.entries(expected)) {
    const m = getMessages(locale);
    assert.equal(m.clients.title, want.clients, `${locale} clients.title`);
    assert.equal(m.status.appointment.done, want.done, `${locale} status.done`);
    assert.equal(m.noteDetail.writeTitle, want.note, `${locale} noteDetail.writeTitle`);
  }
});

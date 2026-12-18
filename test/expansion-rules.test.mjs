import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import ts from "typescript";

const tmpDir = path.join(os.tmpdir(), `khcenter-expansion-${process.pid}`);
fs.mkdirSync(tmpDir, { recursive: true });
const out = path.join(tmpDir, "expansion-rules.mjs");
fs.writeFileSync(
  out,
  ts.transpileModule(fs.readFileSync(path.resolve("src/lib/expansion-rules.ts"), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText,
);
process.on("exit", () => fs.rmSync(tmpDir, { recursive: true, force: true }));
const rules = await import(pathToFileURL(out).href);

// --- 계좌번호 마스킹 ---
assert.equal(rules.maskAccountNumber("110-1234-567890"), "***********7890");
assert.equal(rules.maskAccountNumber("12345678"), "****5678");
assert.equal(rules.maskAccountNumber("1234"), "****");
assert.equal(rules.maskAccountNumber("123"), "***");
assert.equal(rules.maskAccountNumber("AB-12-3456"), "******3456");

// --- 대사 매칭 ---
const txn = { id: "t1", amount: 50000, txnDate: "2026-12-10", accountMasked: "***********7890" };
const candidates = [
  { id: "p1", amount: 50000, paidOn: "2026-12-10", clientAccountMasked: "***********7890" },
  { id: "p2", amount: 50000, paidOn: "2026-12-12" },
  { id: "p3", amount: 30000, paidOn: "2026-12-10" },
];

const exact = rules.matchTransaction(txn, candidates);
assert.deepEqual(exact, { matched: true, paymentId: "p1", rule: "exact" });

// 계좌 불일치 → 날짜 ±3일 window에서 가장 가까운 후보
const noAccount = rules.matchTransaction({ ...txn, accountMasked: "***********0000" }, candidates);
assert.deepEqual(noAccount, { matched: true, paymentId: "p1", rule: "date_window" });

// 금액 불일치·기간 밖 → 미매칭
assert.deepEqual(rules.matchTransaction({ ...txn, amount: 999 }, candidates), { matched: false, rule: null });
assert.deepEqual(
  rules.matchTransaction({ ...txn, txnDate: "2026-12-20" }, candidates),
  { matched: false, rule: null },
);

// 날짜 근접 우선
const near = rules.matchTransaction({ ...txn, accountMasked: "" }, [
  { id: "pa", amount: 50000, paidOn: "2026-12-13" },
  { id: "pb", amount: 50000, paidOn: "2026-12-09" },
]);
assert.equal(near.paymentId, "pb");

// --- 교육청 청구 서식 집계 ---
const claim = rules.aggregateEduClaim(
  [
    { officeCode: "SEO", periodMonth: "2026-12", clientName: "김*", sessions: 4, amount: 200000 },
    { officeCode: "SEO", periodMonth: "2026-12", clientName: "이*", sessions: 2, amount: 100000 },
    { officeCode: "BUS", periodMonth: "2026-12", clientName: "박*", sessions: 3, amount: 150000 },
    { officeCode: "SEO", periodMonth: "2026-11", clientName: "최*", sessions: 1, amount: 50000 },
  ],
  "SEO",
  "2026-12",
);
assert.equal(claim.itemCount, 2);
assert.equal(claim.totalSessions, 6);
assert.equal(claim.totalAmount, 300000);
assert.equal(claim.rows.length, 2);

assert.equal(rules.aggregateEduClaim([], "SEO", "2026-12").itemCount, 0);

// --- 아동명 마스킹 ---
assert.equal(rules.maskClientName("김하늘"), "김**");
assert.equal(rules.maskClientName("이"), "*");

console.log("expansion-rules ok");

import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import pg from "pg";
import ts from "typescript";
import { APP_URL, ADMIN_URL, loadEnv } from "../scripts/env.mjs";

loadEnv();

// --- src/lib/expansion.ts 트랜스파일 (type-only import라 next 런타임 불필요) ---
const compile = (file) => {
  const source = fs.readFileSync(path.resolve(file), "utf8");
  return ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
};
const pid = process.pid;
const files = {
  db: path.resolve("src/lib", `.khcenter-db-${pid}.mjs`),
  rules: path.resolve("src/lib", `.khcenter-expansion-rules-${pid}.mjs`),
  expansion: path.resolve("src/lib", `.khcenter-expansion-${pid}.mjs`),
};
fs.writeFileSync(files.db, compile("src/lib/db.ts"));
fs.writeFileSync(files.rules, compile("src/lib/expansion-rules.ts"));
fs.writeFileSync(
  files.expansion,
  compile("src/lib/expansion.ts")
    .replaceAll('from "./db"', `from "./.khcenter-db-${pid}.mjs"`)
    .replaceAll('from "./expansion-rules"', `from "./.khcenter-expansion-rules-${pid}.mjs"`),
);
process.on("exit", () => {
  for (const f of Object.values(files)) fs.rmSync(f, { force: true });
});
const { ingestMockTransactions, autoReconcile, createEduExport, getGuardianSummary, getReconcileView } =
  await import(pathToFileURL(files.expansion).href);

const ids = {
  tenantA: randomUUID(),
  tenantB: randomUUID(),
  ownerA: randomUUID(),
  ownerB: randomUUID(),
  therapistA: randomUUID(),
  clientA: randomUUID(),
  clientB: randomUUID(),
};

const admin = new pg.Client({ connectionString: ADMIN_URL.replace(/\/[^/]+$/, "/khcenter_mvp") });
const pool = new pg.Pool({ connectionString: APP_URL });

const as = async (identity, fn) => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [identity.tenantId]);
    await client.query("SELECT set_config('app.user_id', $1, true)", [identity.userId]);
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
};

await admin.connect();
try {
  await admin.query("BEGIN");
  await admin.query("INSERT INTO tenants (id, name) VALUES ($1,'M5 A'),($2,'M5 B')", [ids.tenantA, ids.tenantB]);
  for (const [key, role, tenantId] of [
    ["ownerA", "owner", ids.tenantA],
    ["ownerB", "owner", ids.tenantB],
    ["therapistA", "therapist", ids.tenantA],
  ]) {
    await admin.query(
      "INSERT INTO users (id, tenant_id, email, name, password_hash) VALUES ($1,$2,$3,$4,'x')",
      [ids[key], tenantId, `m5-${key}-${ids[key].slice(0, 6)}@test.example`, `M5 ${key}`],
    );
    await admin.query(
      "INSERT INTO tenant_members (tenant_id, user_id, role, status) VALUES ($1,$2,$3,'active')",
      [tenantId, ids[key], role],
    );
  }
  await admin.query(
    "INSERT INTO clients (id, tenant_id, name, birth_date) VALUES ($1,$2,'테스트아동','2020-03-01'),($3,$4,'둘째아동','2019-05-02')",
    [ids.clientA, ids.tenantA, ids.clientB, ids.tenantA],
  );
  await admin.query("COMMIT");
} catch (error) {
  await admin.query("ROLLBACK");
  throw error;
}

const ownerA = { tenantId: ids.tenantA, userId: ids.ownerA };
const ownerB = { tenantId: ids.tenantB, userId: ids.ownerB };
const therapistA = { tenantId: ids.tenantA, userId: ids.therapistA };

const sessionOf = (identity, role) => ({
  tenantId: identity.tenantId,
  userId: identity.userId,
  role,
  name: "t",
  email: "t@test.example",
});

// 결제 원장 2건 (12월): 50,000 / 30,000
await as(ownerA, async (db) => {
  await db.query(
    `INSERT INTO payments (tenant_id, client_id, billing_month, category, amount, paid_on)
     VALUES ($1,$2,'2026-12-01','copay',50000,'2026-12-10'),
            ($1,$3,'2026-12-01','copay',30000,'2026-12-12')`,
    [ids.tenantA, ids.clientA, ids.clientB],
  );
});

// 1. mock 거래 적재 — 계좌번호 자동 마스킹, provider mock 고정
const ingest = await ingestMockTransactions(sessionOf(ownerA, "owner"), [
  {
    fintechUseNum: "FU-M5-0001",
    accountNumber: "110-1234-567890",
    txnDate: "2026-12-10",
    amount: 50000,
    counterparty: "테스트아동 입금",
  },
  { fintechUseNum: "FU-M5-0002", accountNumber: "999", txnDate: "2026-12-12", amount: 30000 },
  { fintechUseNum: "", accountNumber: "x", txnDate: "2026-12-10", amount: 1 },
]);
assert.equal(ingest.ok, true);
assert.equal(ingest.inserted, 2);

const stored = await admin.query(
  "SELECT provider, account_masked, status FROM bank_sync_transactions WHERE tenant_id = $1 ORDER BY amount DESC",
  [ids.tenantA],
);
assert.ok(stored.rows.every((r) => r.provider === "mock"), "provider mock 고정");
assert.equal(stored.rows[0].account_masked, "***********7890", "계좌 마스킹 저장");
assert.equal(stored.rows[0].status, "unmatched");

// 2. 치료사 적재 거부 (RLS insert 정책: owner/manager)
const denied = await ingestMockTransactions(sessionOf(therapistA, "therapist"), [
  { fintechUseNum: "FU-X", accountNumber: "123456789", txnDate: "2026-12-10", amount: 100 },
]);
assert.equal(denied.ok, false, "치료사 mock 거래 적재 거부");

// 3. 자동 대사 확정 + verification log
const rec = await autoReconcile(sessionOf(ownerA, "owner"), "2026-12");
assert.equal(rec.ok, true);
assert.equal(rec.matched, 2, "2건 자동 대사");
const after = await admin.query(
  "SELECT status, matched_payment_id FROM bank_sync_transactions WHERE tenant_id = $1",
  [ids.tenantA],
);
assert.ok(after.rows.every((r) => r.status === "matched"), "모두 matched");
assert.ok(after.rows.every((r) => r.matched_payment_id !== null));
const logs = await admin.query(
  "SELECT count(*)::int AS n FROM payment_verification_logs WHERE tenant_id = $1 AND event_type = 'reconcile'",
  [ids.tenantA],
);
assert.equal(logs.rows[0].n, 2, "대사 승인 로그 2건");

// 4. 교육청 청구 서식 생성(업서트) + 조회
const exp1 = await createEduExport(sessionOf(ownerA, "owner"), "SEO", "2026-12");
assert.ok(exp1.ok);
assert.equal(exp1.summary.itemCount, 2);
assert.equal(exp1.summary.totalAmount, 80000);
const exp2 = await createEduExport(sessionOf(ownerA, "owner"), "SEO", "2026-12");
assert.ok(exp2.ok, "같은 월 재생성은 업서트");
const expRows = await admin.query(
  "SELECT item_count, total_sessions, total_amount FROM edu_claim_exports WHERE tenant_id = $1",
  [ids.tenantA],
);
assert.equal(expRows.rows.length, 1, "edu_claim_exports 유니크 업서트");
assert.equal(expRows.rows[0].total_amount, 80000);

// 5. 대사 화면 뷰
const view = await getReconcileView(sessionOf(ownerA, "owner"), "2026-12");
assert.equal(view.txns.length, 2);
assert.equal(view.matched, 2);
assert.equal(view.unmatched, 0);
assert.equal(view.exports.length, 1);

// 6. RLS: 타 테넌트 비가시
await as(ownerB, async (db) => {
  const txns = await db.query("SELECT tenant_id FROM bank_sync_transactions");
  assert.ok(txns.rows.every((r) => r.tenant_id === ids.tenantB), "타 테넌트 거래 비가시");
  const logs2 = await db.query("SELECT tenant_id FROM payment_verification_logs");
  assert.ok(logs2.rows.every((r) => r.tenant_id === ids.tenantB), "타 테넌트 로그 비가시");
  const exps = await db.query("SELECT tenant_id FROM edu_claim_exports");
  assert.ok(exps.rows.every((r) => r.tenant_id === ids.tenantB), "타 테넌트 서식 비가시");
});

// 7. 보호자 앱 요약 조회 (일정/리포트/미션/서명 스키마 존재 + 오류 없음)
const summary = await getGuardianSummary(sessionOf(ownerA, "owner"));
assert.ok(Array.isArray(summary.appointments));
assert.ok(Array.isArray(summary.reports));
assert.ok(Array.isArray(summary.missions));
assert.match(summary.signature.monthKey, /^\d{4}-\d{2}$/);

await pool.end();
await admin.end();
console.log("expansion-db ok");

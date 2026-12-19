import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import pg from "pg";
import ts from "typescript";
import { APP_URL, ADMIN_URL, loadEnv } from "../scripts/env.mjs";

loadEnv();

// --- src/lib/saas.ts 트랜스파일 (type-only import라 next 런타임 불필요) ---
const compile = (file, out) => {
  const source = fs.readFileSync(path.resolve(file), "utf8");
  fs.writeFileSync(
    out,
    ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    }).outputText,
  );
};
const saasCompiled = path.resolve("src/lib", `.khcenter-saas-${process.pid}.mjs`);
const dbCompiled = path.resolve("src/lib", `.khcenter-db-${process.pid}.mjs`);
compile("src/lib/db.ts", dbCompiled);
compile("src/lib/saas-rules.ts", path.resolve("src/lib", `.khcenter-saas-rules-${process.pid}.mjs`));
compile("src/lib/saas.ts", saasCompiled);
fs.writeFileSync(
  saasCompiled,
  fs
    .readFileSync(saasCompiled, "utf8")
    .replaceAll('from "./db"', `from "./.khcenter-db-${process.pid}.mjs"`)
    .replaceAll('from "./saas-rules"', `from "./.khcenter-saas-rules-${process.pid}.mjs"`),
);
process.on("exit", () => {
  for (const f of [saasCompiled, dbCompiled, path.resolve("src/lib", `.khcenter-saas-rules-${process.pid}.mjs`)]) {
    fs.rmSync(f, { force: true });
  }
});
const { selfOnboard, getSubscriptionView, changePlan, confirmSecurityDoc } = await import(
  pathToFileURL(saasCompiled).href
);

const ids = {
  tenantA: randomUUID(),
  tenantB: randomUUID(),
  ownerA: randomUUID(),
  ownerB: randomUUID(),
  therapistA: randomUUID(),
  therapistA2: randomUUID(),
  therapistB: randomUUID(),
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
  await admin.query("INSERT INTO tenants (id, name) VALUES ($1,'SaaS A'),($2,'SaaS B')", [
    ids.tenantA,
    ids.tenantB,
  ]);
  for (const [key, role, tenantId] of [
    ["ownerA", "owner", ids.tenantA],
    ["ownerB", "owner", ids.tenantB],
    ["therapistA", "therapist", ids.tenantA],
    ["therapistB", "therapist", ids.tenantB],
  ]) {
    await admin.query(
      "INSERT INTO users (id, tenant_id, email, name, password_hash) VALUES ($1,$2,$3,$4,'x')",
      [ids[key], tenantId, `saas-${key}-${ids[key].slice(0, 6)}@test.example`, `SaaS ${key}`],
    );
    await admin.query(
      "INSERT INTO tenant_members (tenant_id, user_id, role, status) VALUES ($1,$2,$3,'active')",
      [tenantId, ids[key], role],
    );
  }
  // tenantA: free 플랜 구독 (아동 5명, 직원 2명 한도 — owner+therapist로 이미 2명)
  await admin.query(
    `INSERT INTO tenant_subscriptions (tenant_id, plan_code, status, billing_provider)
     VALUES ($1, 'free', 'active', 'mock')`,
    [ids.tenantA],
  );
  for (const docType of ["privacy_policy", "subcontract", "access_control", "retention", "incident_response"]) {
    await admin.query(
      "INSERT INTO security_compliance_docs (tenant_id, doc_type, status) VALUES ($1,$2,'pending')",
      [ids.tenantA, docType],
    );
  }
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

// 1. 아동 한도 게이팅 (free = 최대 5명) — 실패 검증은 별도 트랜잭션에서.
await as(ownerA, async (db) => {
  for (let i = 0; i < 5; i++) {
    await db.query(
      "INSERT INTO clients (tenant_id, name, birth_date, status) VALUES ($1,$2,'2020-01-01','active')",
      [ids.tenantA, `한도아동${i}`],
    );
  }
});
await assert.rejects(
  () =>
    as(ownerA, (db) =>
      db.query(
        "INSERT INTO clients (tenant_id, name, birth_date, status) VALUES ($1,'초과아동','2020-01-01','active')",
        [ids.tenantA],
      ),
    ),
  /limit/,
  "free 플랜 6번째 아동 추가는 차단되어야 한다",
);

// 2. 직원 한도 게이팅 (free = 최대 2명, 이미 owner+therapist 2명)
await as(ownerA, async () => {
  await admin.query(
    "INSERT INTO users (id, tenant_id, email, name, password_hash) VALUES ($1,$2,$3,'SaaS extra','x')",
    [ids.therapistA2, ids.tenantA, `saas-extra-${ids.therapistA2.slice(0, 6)}@test.example`],
  );
});
await assert.rejects(
  () =>
    as(ownerA, (db) =>
      db.query(
        "INSERT INTO tenant_members (tenant_id, user_id, role, status) VALUES ($1,$2,'therapist','active')",
        [ids.tenantA, ids.therapistA2],
      ),
    ),
  /limit/,
  "free 플랜 3번째 직원 추가는 차단되어야 한다",
);

// 3. 유효 구독 복수 금지 (trialing/active 유니크)
await as(ownerA, async (db) => {
  await assert.rejects(
    () =>
      db.query(
        "INSERT INTO tenant_subscriptions (tenant_id, plan_code, status, billing_provider) VALUES ($1,'pro','active','mock')",
        [ids.tenantA],
      ),
    /tenant_subscriptions_active_unique|duplicate/,
    "활성 구독이 이미 있으면 새 활성 구독 생성이 차단되어야 한다",
  );
});

// 4. 플랜 전환 mock (owner OK, 치료사 거부)
const changed = await changePlan(sessionOf(ownerA, "owner"), "enterprise");
assert.equal(changed.ok, true, "owner 플랜 전환 성공");
await as(ownerA, async (db) => {
  const { rows } = await db.query(
    "SELECT plan_code, status FROM tenant_subscriptions WHERE tenant_id = $1 AND status = 'active'",
    [ids.tenantA],
  );
  assert.equal(rows[0].plan_code, "enterprise");
});
const denied = await changePlan(sessionOf(therapistA, "therapist"), "free");
assert.equal(denied.ok, false, "치료사 플랜 전환 거부");

// 5. enterprise 전환 후 아동 추가 제한 해제
await as(ownerA, async (db) => {
  await db.query(
    "INSERT INTO clients (tenant_id, name, birth_date, status) VALUES ($1,'해제아동','2020-01-01','active')",
    [ids.tenantA],
  );
});

// 6. 보안문서: owner 확인 가능, 치료사 불가
const docOk = await confirmSecurityDoc(sessionOf(ownerA, "owner"), "privacy_policy");
assert.equal(docOk.ok, true);
const docDenied = await confirmSecurityDoc(sessionOf(therapistA, "therapist"), "subcontract");
assert.equal(docDenied.ok, false, "치료사 보안문서 확인 거부");

// 7. RLS: 타 테넌트 구독·보안문서 비가시
await as(ownerB, async (db) => {
  const subs = await db.query("SELECT tenant_id FROM tenant_subscriptions");
  assert.ok(subs.rows.every((r) => r.tenant_id === ids.tenantB), "타 테넌트 구독 비가시");
  const docs = await db.query("SELECT tenant_id FROM security_compliance_docs");
  assert.ok(docs.rows.every((r) => r.tenant_id === ids.tenantB), "타 테넌트 보안문서 비가시");
});

// 8. 구독 조회 뷰
const view = await getSubscriptionView(sessionOf(ownerA, "owner"));
assert.equal(view.planCode, "enterprise");
assert.equal(view.billingProvider, "mock");
assert.equal(view.usage.children, 6);
assert.equal(view.securityDocs.length, 5);

// 9. 셀프 온보딩: 신규 테넌트 + 기본 사업 6종 + trial 구독 + 보안문서 5건
const email = `saas-onboard-${randomUUID().slice(0, 8)}@test.example`;
const onboarded = await selfOnboard({
  centerName: "온보딩센터",
  ownerName: "김온보딩",
  ownerEmail: email,
  ownerPassword: "Onboard1234!",
});
assert.ok(onboarded.ok, "온보딩 성공: " + JSON.stringify(onboarded));
const obTenant = onboarded.tenantId;
const checks = await admin.query(
  `SELECT
     (SELECT count(*) FROM service_types WHERE tenant_id = $1) AS services,
     (SELECT count(*) FROM security_compliance_docs WHERE tenant_id = $1) AS docs,
     (SELECT count(*) FROM consent_documents WHERE tenant_id = $1) AS consents,
     (SELECT count(*) FROM audit_guard_rules WHERE tenant_id = $1) AS guards,
     (SELECT count(*) FROM audit_checklist_items WHERE tenant_id = $1 AND template_code = 'jeju_2026') AS checklist,
     (SELECT title FROM audit_checklist_items WHERE tenant_id = $1 AND template_code = 'jeju_2026' AND item_code = 'AU-CON-01') AS con_title,
     (SELECT plan_code || ':' || status || ':' || billing_provider FROM tenant_subscriptions WHERE tenant_id = $1) AS sub,
     (SELECT role FROM tenant_members WHERE tenant_id = $1) AS role`,
  [obTenant],
);
assert.equal(checks.rows[0].services, "6", "기본 사업 6종");
assert.equal(checks.rows[0].docs, "5", "보안문서 5건");
assert.equal(checks.rows[0].consents, "4", "동의서 기본 문서 4건 시드");
assert.equal(checks.rows[0].guards, "7", "감사 방어 가드 AG-01~07 시드");
assert.equal(checks.rows[0].checklist, "12", "기본 제주시 체크리스트 12건 시드");
assert.ok(checks.rows[0].con_title.includes("[서식 제7호]"), "AU-CON-01 [서식 제7호] 보정 시드");
assert.equal(checks.rows[0].sub, "starter:trialing:mock", "starter trial(mock)");
assert.equal(checks.rows[0].role, "owner");

const dupe = await selfOnboard({
  centerName: "온보딩센터2",
  ownerName: "김온보딩",
  ownerEmail: email,
  ownerPassword: "Onboard1234!",
});
assert.equal(dupe.ok, false, "중복 이메일 온보딩 거부");
assert.equal(dupe.error, "email_taken");

await pool.end();
await admin.end();
console.log("saas-db ok");

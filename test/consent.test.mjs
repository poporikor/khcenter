import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { ADMIN_URL, APP_DB, APP_URL, loadEnv } from "../scripts/env.mjs";

loadEnv();

const adminUrl = new URL(ADMIN_URL);
adminUrl.pathname = `/${APP_DB}`;
const admin = new pg.Client({ connectionString: adminUrl.toString() });
const pool = new pg.Pool({ connectionString: APP_URL });

const [tenantA, tenantB] = [randomUUID(), randomUUID()];
const users = Object.fromEntries(
  [
    ["owner", "owner", tenantA],
    ["therapist", "therapist", tenantA],
    ["mother", "guardian", tenantA],
    ["father", "guardian", tenantA],
    ["adult", "guardian", tenantA],
    ["ownerB", "owner", tenantB],
  ].map(([key, role, tenantId]) => [key, { userId: randomUUID(), role, tenantId }]),
);
const id = Object.fromEntries(
  ["staff", "mother", "father", "adult", "noLogin", "child", "grown"].map((key) => [key, randomUUID()]),
);
let docs;

const as = async (who, fn) => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [who.tenantId]);
    await client.query("SELECT set_config('app.user_id', $1, true)", [who.userId]);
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

// 기본값은 어머니의 보호자 로그인 서명. conductedBy를 주면 대면 서명이 된다.
// signed_at, signer_is_legal_rep, conducted_by_name은 일부러 위조해 보낸다.
const sign = (who, fields = {}) => {
  const {
    client = id.child, guardian = id.mother, name = "모 보호자", type = "privacy", doc = docs[type],
    text = doc.body, conductedBy = null, signerUserId = who.userId, action = "sign", supersedes = null,
  } = fields;
  return as(who, async (db) =>
    (
      await db.query(
        `INSERT INTO consent_records
           (tenant_id, client_id, guardian_id, type, document_id, doc_version, signed_name, signed_text,
            method, signer_user_id, conducted_by_user_id, action, supersedes_id, signed_at,
            signer_is_legal_rep, conducted_by_name)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, '2000-01-01', true, '위조')
         RETURNING *`,
        [
          who.tenantId, client, guardian, type, doc.id, doc.doc_version, name, text,
          conductedBy ? "in_person" : "guardian_login", conductedBy ? null : signerUserId,
          conductedBy, action, supersedes,
        ],
      )
    ).rows[0],
  );
};
const denied = (promise, code, message) => assert.rejects(promise, (error) => error.code === code, message);
const count = (who, clientId) =>
  as(who, async (db) => (await db.query("SELECT 1 FROM consent_records WHERE client_id = $1", [clientId])).rowCount);

await admin.connect();
try {
  await admin.query("INSERT INTO tenants (id, name) VALUES ($1, '동의 A'), ($2, '동의 B')", [tenantA, tenantB]);
  for (const [key, who] of Object.entries(users)) {
    await admin.query("INSERT INTO users (id, tenant_id, email, name, password_hash) VALUES ($1, $2, $3, $4, 'x')", [
      who.userId, who.tenantId, `consent-${who.userId}@test.example`, `계정 ${key}`,
    ]);
    await admin.query("INSERT INTO tenant_members (tenant_id, user_id, role, status) VALUES ($1, $2, $3, 'active')", [
      who.tenantId, who.userId, who.role,
    ]);
  }
  await admin.query("INSERT INTO staff (id, tenant_id, user_id) VALUES ($1, $2, $3)", [id.staff, tenantA, users.therapist.userId]);
  await admin.query(
    `INSERT INTO guardians (id, tenant_id, user_id, name) VALUES
       ($1, $5, $6, '모 보호자'), ($2, $5, $7, '부 보호자'), ($3, $5, $8, '성인 본인'), ($4, $5, NULL, '계정 없는 보호자')`,
    [id.mother, id.father, id.adult, id.noLogin, tenantA, users.mother.userId, users.father.userId, users.adult.userId],
  );
  await admin.query(
    `INSERT INTO clients (id, tenant_id, name, birth_date, primary_staff_id) VALUES
       ($1, $3, '14세 미만', current_date - interval '7 years', $4), ($2, $3, '성인', '1990-01-01', NULL)`,
    [id.child, id.grown, tenantA, id.staff],
  );
  for (const [client, guardian, role, legalRep] of [
    [id.child, id.mother, "mother", true],
    [id.child, id.father, "father", false],
    [id.child, id.noLogin, "grandparent", true],
    [id.grown, id.adult, "self", false],
  ]) {
    await admin.query(
      `INSERT INTO client_guardians (tenant_id, client_id, guardian_id, role, is_legal_rep, is_signer)
       VALUES ($1, $2, $3, $4, $5, true)`,
      [tenantA, client, guardian, role, legalRep],
    );
  }
  await admin.query("SELECT app.seed_consent_documents($1)", [tenantA]);
  docs = Object.fromEntries(
    (await admin.query("SELECT * FROM consent_documents WHERE tenant_id = $1", [tenantA])).rows.map((row) => [row.type, row]),
  );

  // 서명 증거는 DB가 채운다.
  const first = await sign(users.mother);
  assert.ok(Math.abs(first.signed_at - Date.now()) < 60_000, "signed_at is server time");
  assert.equal(first.signed_text, docs.privacy.body);
  assert.equal(first.signer_is_legal_rep, true);
  assert.equal(first.conducted_by_name, null);

  await denied(sign(users.mother, { text: "바꾼 문구" }), "23514", "text must match the version");
  await denied(sign(users.mother, { name: "다른 이름" }), "23514", "name must match the guardian");

  // 만 14세 미만은 법정대리인만.
  const father = { guardian: id.father, name: "부 보호자" };
  await denied(sign(users.father, father), "42501", "non legal rep, guardian login");
  await denied(sign(users.owner, { ...father, conductedBy: users.owner.userId }), "42501", "non legal rep, in person");
  const grown = { client: id.grown, guardian: id.adult, name: "성인 본인" };
  await denied(sign(users.adult, { ...grown, type: "legal_rep" }), "23514", "legal rep confirmation is under-14 only");
  assert.equal((await sign(users.adult, grown)).signer_is_legal_rep, false, "caller cannot claim legal-rep capacity");

  // 대신 서명 금지, 대면 서명은 진행 직원을 남긴다.
  await denied(sign(users.adult), "42501", "a guardian cannot sign as another");
  await denied(sign(users.owner, { signerUserId: users.mother.userId }), "42501", "staff cannot pose as a guardian login");
  await denied(sign(users.therapist, { conductedBy: users.therapist.userId }), "42501", "therapist cannot conduct");
  await denied(sign(users.owner, { conductedBy: users.therapist.userId }), "42501", "conductor must be the session user");
  const inPerson = await sign(users.owner, {
    guardian: id.noLogin, name: "계정 없는 보호자", type: "legal_rep", conductedBy: users.owner.userId,
  });
  assert.equal(inPerson.signer_user_id, null);
  assert.equal(inPerson.conducted_by_name, "계정 owner");

  // 격리: 타 테넌트 0건, 보호자는 연결 대상만, 치료사는 담당 아동만.
  assert.equal(await count(users.ownerB, id.child), 0);
  assert.equal(await count(users.adult, id.child), 0);
  assert.equal(await count(users.father, id.grown), 0);
  assert.equal(await count(users.father, id.child), 2);
  assert.equal(await count(users.therapist, id.child), 2);
  assert.equal(await count(users.therapist, id.grown), 0);
  await denied(sign(users.ownerB, { conductedBy: users.ownerB.userId }), "42501", "cross-tenant insert");

  // 수정·삭제는 앱 역할도 테이블 소유자도 거부된다.
  for (const [statement, table] of [
    ["UPDATE consent_records SET signed_name = 'x'", "consent_records"],
    ["DELETE FROM consent_records", "consent_records"],
    ["UPDATE consent_documents SET body = 'x'", "consent_documents"],
    ["DELETE FROM consent_documents", "consent_documents"],
  ]) {
    await denied(as(users.owner, (db) => db.query(statement)), "42501", `app role on ${table}`);
    await denied(admin.query(`${statement} WHERE tenant_id = '${tenantA}'`), "42501", `table owner on ${table}`);
  }
  await denied(admin.query("TRUNCATE consent_records"), "42501", "truncate");
  await denied(admin.query("DELETE FROM clients WHERE id = $1", [id.child]), "23503", "signed clients stay");
  await denied(as(users.owner, (db) => db.query("SELECT app.seed_consent_documents($1)", [tenantA])), "42501", "app cannot seed");

  // 새 버전이 생겨도 이전 서명은 서명 당시 문구를 가리킨다.
  const v2 = (
    await admin.query(
      `INSERT INTO consent_documents (tenant_id, type, doc_version, title, body)
       VALUES ($1, 'privacy', 'v2-draft', 'v2', '[초안 · 확정 전] v2 문구') RETURNING *`,
      [tenantA],
    )
  ).rows[0];
  const second = await sign(users.mother, { doc: v2, supersedes: first.id });
  const old = (await admin.query("SELECT * FROM consent_records WHERE id = $1", [first.id])).rows[0];
  assert.deepEqual([old.document_id, old.doc_version, old.signed_text], [docs.privacy.id, "v1-draft", docs.privacy.body]);

  // 철회는 새 행이며 철회 대상 서명을 가리켜야 한다.
  await denied(sign(users.mother, { doc: v2, action: "revoke" }), "23514", "revoke needs a target");
  await denied(sign(users.mother, { action: "revoke", supersedes: second.id }), "23514", "revoke keeps the signed text");
  await sign(users.mother, { doc: v2, action: "revoke", supersedes: second.id });
  assert.equal(await count(users.mother, id.child), 4);
} finally {
  const tenants = [[tenantA, tenantB]];
  await admin.query("BEGIN");
  for (const table of ["consent_records", "consent_documents"]) {
    await admin.query(`ALTER TABLE ${table} DISABLE TRIGGER ${table}_append_only`);
    await admin.query(`DELETE FROM ${table} WHERE tenant_id = ANY($1)`, tenants);
    await admin.query(`ALTER TABLE ${table} ENABLE TRIGGER ${table}_append_only`);
  }
  await admin.query("DELETE FROM tenants WHERE id = ANY($1)", tenants);
  await admin.query("COMMIT");
  await admin.end();
  await pool.end();
}

console.log("Consent RLS + append-only + under-14 regression tests passed");

import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import pg from "pg";
import { APP_URL, ADMIN_URL, loadEnv } from "../scripts/env.mjs";

loadEnv();

const VALID_PNG_BUFFER = Buffer.from(
  "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c63000100000500010d0a2db40000000049454e44ae426082",
  "hex",
);
const VALID_PNG_DATA_URL = `data:image/png;base64,${VALID_PNG_BUFFER.toString("base64")}`;
const SIG_SHA = createHash("sha256").update(VALID_PNG_BUFFER).digest("hex");
const CONTENT_SHA_1 = createHash("sha256").update("content-snapshot-v1").digest("hex");
const CONTENT_SHA_2 = createHash("sha256").update("content-snapshot-v2").digest("hex");

const ids = {
  tenantA: randomUUID(),
  tenantB: randomUUID(),
  ownerA: randomUUID(),
  ownerB: randomUUID(),
  therapistA1: randomUUID(),
  therapistA2: randomUUID(),
  guardianA1: randomUUID(),
  guardianA2: randomUUID(),
  staffA1: randomUUID(),
  staffA2: randomUUID(),
  guardianRowA1: randomUUID(),
  guardianRowA2: randomUUID(),
  clientA1: randomUUID(),
  clientA2: randomUUID(),
  apptA1: randomUUID(),
  apptA2: randomUUID(),
  noteA1: randomUUID(),
};

const admin = new pg.Client({ connectionString: ADMIN_URL.replace(/\/[^/]+$/, "/khcenter_mvp") });
const pool = new pg.Pool({ connectionString: APP_URL });

const as = async (identity, fn) => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [identity.tenantId]);
    await client.query("SELECT set_config('app.user_id', $1, true)", [identity.userId]);
    await client.query("SELECT set_config('app.role', $1, true)", [identity.role]);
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
  await admin.query("INSERT INTO tenants (id, name) VALUES ($1,'SIG A'),($2,'SIG B')", [
    ids.tenantA,
    ids.tenantB,
  ]);
  for (const [key, role, tenantId] of [
    ["ownerA", "owner", ids.tenantA],
    ["ownerB", "owner", ids.tenantB],
    ["therapistA1", "therapist", ids.tenantA],
    ["therapistA2", "therapist", ids.tenantA],
    ["guardianA1", "guardian", ids.tenantA],
    ["guardianA2", "guardian", ids.tenantA],
  ]) {
    await admin.query(
      "INSERT INTO users (id, tenant_id, email, name, password_hash) VALUES ($1,$2,$3,$4,'x')",
      [ids[key], tenantId, `sig-${key}-${ids[key].slice(0, 6)}@test.example`, `SIG ${key}`],
    );
    await admin.query(
      "INSERT INTO tenant_members (tenant_id, user_id, role, status) VALUES ($1,$2,$3,'active')",
      [tenantId, ids[key], role],
    );
  }
  await admin.query(
    "INSERT INTO staff (id, tenant_id, user_id) VALUES ($1,$3,$2), ($4,$3,$5)",
    [ids.staffA1, ids.therapistA1, ids.tenantA, ids.staffA2, ids.therapistA2],
  );
  await admin.query(
    `INSERT INTO clients (id, tenant_id, name, birth_date, primary_staff_id)
     VALUES ($1,$3,'서명아동1','2019-04-01',$4), ($2,$3,'서명아동2','2019-05-01',$5)`,
    [ids.clientA1, ids.clientA2, ids.tenantA, ids.staffA1, ids.staffA2],
  );
  await admin.query(
    `INSERT INTO guardians (id, tenant_id, user_id, name, relation)
     VALUES ($1,$3,$2,'보호자1','mother'), ($4,$3,$5,'보호자2','father')`,
    [ids.guardianRowA1, ids.guardianA1, ids.tenantA, ids.guardianRowA2, ids.guardianA2],
  );
  await admin.query(
    `INSERT INTO client_guardians (tenant_id, client_id, guardian_id, role, is_legal_rep, is_signer, can_view_report)
     VALUES ($1,$2,$3,'mother',true,true,true), ($1,$4,$5,'father',true,true,true)`,
    [ids.tenantA, ids.clientA1, ids.guardianRowA1, ids.clientA2, ids.guardianRowA2],
  );
  await admin.query(
    `INSERT INTO appointments (id, tenant_id, client_id, staff_id, start_at, end_at, status)
     VALUES ($1,$3,$4,$5,'2026-12-10T10:00:00+09:00','2026-12-10T10:40:00+09:00','done'),
            ($2,$3,$6,$7,'2026-12-11T10:00:00+09:00','2026-12-11T10:40:00+09:00','done')`,
    [ids.apptA1, ids.apptA2, ids.tenantA, ids.clientA1, ids.staffA1, ids.clientA2, ids.staffA2],
  );
  await admin.query(
    `INSERT INTO session_notes (id, tenant_id, appointment_id, content, status, created_by, updated_by)
     VALUES ($1,$2,$3,$4::jsonb,'draft',$5,$5)`,
    [
      ids.noteA1,
      ids.tenantA,
      ids.apptA1,
      JSON.stringify({
        domain: "",
        domain_memo: "",
        goal: "호응",
        activity: "",
        child_response: "",
        evaluation: "",
        next_plan: "",
      }),
      ids.therapistA1,
    ],
  );
  await admin.query("COMMIT");

  const ownerA = { tenantId: ids.tenantA, userId: ids.ownerA, role: "owner" };
  const ownerB = { tenantId: ids.tenantB, userId: ids.ownerB, role: "owner" };
  const therapistA1 = { tenantId: ids.tenantA, userId: ids.therapistA1, role: "therapist" };
  const therapistA2 = { tenantId: ids.tenantA, userId: ids.therapistA2, role: "therapist" };
  const guardianA1 = { tenantId: ids.tenantA, userId: ids.guardianA1, role: "guardian" };
  const guardianA2 = { tenantId: ids.tenantA, userId: ids.guardianA2, role: "guardian" };

  // 1. guardian_signatures: PNG saved, forged signed_at overridden by server time, metadata populated
  const forgedPast = "2000-01-01T00:00:00.000Z";
  await as(guardianA1, async (db) => {
    const ins = await db.query(
      `INSERT INTO guardian_signatures (
         tenant_id, client_id, month_key, doc_version, signed_at,
         signature_data_url, signature_sha256, content_sha256,
         ip, user_agent, payload
       )
       VALUES ($1,$2,'2026-12','11ho-v1',$3::timestamptz,$4,$5,$6,'203.0.113.10'::inet,'Mozilla/5.0 Test','{"signerName":"보호자1"}'::jsonb)
       RETURNING id, signed_at, signer_user_id, signer_role, guardian_id, signer_is_legal_rep, signature_data_url, signature_sha256, content_sha256`,
      [ids.tenantA, ids.clientA1, forgedPast, VALID_PNG_DATA_URL, SIG_SHA, CONTENT_SHA_1],
    );
    const row = ins.rows[0];
    assert.ok(new Date(row.signed_at).getUTCFullYear() >= 2026, "signed_at forced to server now()");
    assert.equal(row.signer_user_id, ids.guardianA1);
    assert.equal(row.signer_role, "guardian");
    assert.equal(row.guardian_id, ids.guardianRowA1);
    assert.equal(row.signer_is_legal_rep, true);
    assert.equal(row.signature_data_url, VALID_PNG_DATA_URL);
    assert.equal(row.signature_sha256, SIG_SHA);
    assert.equal(row.content_sha256, CONTENT_SHA_1);

    // Bug fix (a): guardian can SELECT own linked client's signature
    const sel = await db.query(
      "SELECT id FROM guardian_signatures WHERE tenant_id = $1 AND client_id = $2 AND month_key = '2026-12'",
      [ids.tenantA, ids.clientA1],
    );
    assert.equal(sel.rowCount, 1, "guardian sees own child signature");
  });

  // Bug fix (b): client_id filter + guardian cannot see another child's signature
  await as(guardianA2, async (db) => {
    const selOther = await db.query(
      "SELECT id FROM guardian_signatures WHERE tenant_id = $1 AND client_id = $2 AND month_key = '2026-12'",
      [ids.tenantA, ids.clientA1],
    );
    assert.equal(selOther.rowCount, 0, "other guardian cannot see child1 signature");
  });
  await as(ownerA, async (db) => {
    const selClient2 = await db.query(
      "SELECT id FROM guardian_signatures WHERE tenant_id = $1 AND client_id = $2 AND month_key = '2026-12'",
      [ids.tenantA, ids.clientA2],
    );
    assert.equal(selClient2.rowCount, 0, "client_id filter distinguishes child2 (unsigned)");
  });

  // 2. guardian_signatures append-only: UPDATE & DELETE blocked even for owner
  await assert.rejects(
    as(ownerA, (db) =>
      db.query("UPDATE guardian_signatures SET month_key = '2026-11' WHERE client_id = $1", [ids.clientA1]),
    ),
    (err) => err.code === "42501",
    "UPDATE blocked on guardian_signatures",
  );
  await assert.rejects(
    as(ownerA, (db) =>
      db.query("DELETE FROM guardian_signatures WHERE client_id = $1", [ids.clientA1]),
    ),
    (err) => err.code === "42501",
    "DELETE blocked on guardian_signatures (owner DELETE removed)",
  );

  // 3. session_signatures: provider + in_person guardian dual signatures + audit_logs
  let providerSigId;
  await as(therapistA1, async (db) => {
    const ins = await db.query(
      `INSERT INTO session_signatures (
         tenant_id, appointment_id, session_note_id, client_id,
         signer_kind, signer_role, signer_name, method,
         signature_data_url, signature_sha256, content_sha256,
         signed_at, ip, user_agent
       )
       VALUES ($1,$2,$3,$4,'provider','therapist','박치료','provider_login',$5,$6,$7,$8::timestamptz,'198.51.100.7'::inet,'UA-Provider')
       RETURNING id, version, signed_at, staff_id, content_sha256`,
      [ids.tenantA, ids.apptA1, ids.noteA1, ids.clientA1, VALID_PNG_DATA_URL, SIG_SHA, CONTENT_SHA_1, forgedPast],
    );
    providerSigId = ins.rows[0].id;
    assert.equal(ins.rows[0].version, 1);
    assert.equal(ins.rows[0].staff_id, ids.staffA1);
    assert.equal(ins.rows[0].content_sha256, CONTENT_SHA_1);
    assert.ok(new Date(ins.rows[0].signed_at).getUTCFullYear() >= 2026, "signed_at server-enforced");
  });

  // Duplicate active provider signature without supersedes_id rejected (23505)
  await assert.rejects(
    as(therapistA1, (db) =>
      db.query(
        `INSERT INTO session_signatures (
           tenant_id, appointment_id, session_note_id, client_id,
           signer_kind, signer_role, signer_name, method,
           signature_data_url, signature_sha256, content_sha256
         )
         VALUES ($1,$2,$3,$4,'provider','therapist','박치료','provider_login',$5,$6,$7)`,
        [ids.tenantA, ids.apptA1, ids.noteA1, ids.clientA1, VALID_PNG_DATA_URL, SIG_SHA, CONTENT_SHA_1],
      ),
    ),
    (err) => err.code === "23505",
    "duplicate session signature blocked",
  );

  // Immutable correction via supersedes_id bumps version to 2
  await as(therapistA1, async (db) => {
    const corr = await db.query(
      `INSERT INTO session_signatures (
         tenant_id, appointment_id, session_note_id, client_id,
         signer_kind, signer_role, signer_name, method,
         signature_data_url, signature_sha256, content_sha256, supersedes_id
       )
       VALUES ($1,$2,$3,$4,'provider','therapist','박치료','provider_login',$5,$6,$7,$8)
       RETURNING version, supersedes_id`,
      [ids.tenantA, ids.apptA1, ids.noteA1, ids.clientA1, VALID_PNG_DATA_URL, SIG_SHA, CONTENT_SHA_2, providerSigId],
    );
    assert.equal(corr.rows[0].version, 2);
    assert.equal(corr.rows[0].supersedes_id, providerSigId);
  });

  // In-person guardian signature by therapistA1
  await as(therapistA1, async (db) => {
    const gSig = await db.query(
      `INSERT INTO session_signatures (
         tenant_id, appointment_id, session_note_id, client_id,
         signer_kind, signer_role, signer_name, method,
         signature_data_url, signature_sha256, content_sha256
       )
       VALUES ($1,$2,$3,$4,'guardian','therapist','보호자1','in_person',$5,$6,$7)
       RETURNING version, method`,
      [ids.tenantA, ids.apptA1, ids.noteA1, ids.clientA1, VALID_PNG_DATA_URL, SIG_SHA, CONTENT_SHA_2],
    );
    assert.equal(gSig.rows[0].version, 1);
    assert.equal(gSig.rows[0].method, "in_person");
  });

  // Guardian login signature on apptA2 (linked clientA2)
  await as(guardianA2, async (db) => {
    const gLogin = await db.query(
      `INSERT INTO session_signatures (
         tenant_id, appointment_id, client_id,
         signer_kind, signer_role, signer_name, method,
         signature_data_url, signature_sha256, content_sha256
       )
       VALUES ($1,$2,$3,'guardian','guardian','보호자2','guardian_login',$4,$5,$6)
       RETURNING guardian_id, method`,
      [ids.tenantA, ids.apptA2, ids.clientA2, VALID_PNG_DATA_URL, SIG_SHA, CONTENT_SHA_1],
    );
    assert.equal(gLogin.rows[0].guardian_id, ids.guardianRowA2);
    assert.equal(gLogin.rows[0].method, "guardian_login");
  });

  // Other therapist cannot sign apptA1
  await assert.rejects(
    as(therapistA2, (db) =>
      db.query(
        `INSERT INTO session_signatures (
           tenant_id, appointment_id, client_id,
           signer_kind, signer_role, signer_name, method,
           signature_data_url, signature_sha256, content_sha256
         )
         VALUES ($1,$2,$3,'provider','therapist','최치료','provider_login',$4,$5,$6)`,
        [ids.tenantA, ids.apptA1, ids.clientA1, VALID_PNG_DATA_URL, SIG_SHA, CONTENT_SHA_1],
      ),
    ),
    (err) => err.code === "42501",
    "unrelated therapist cannot sign appointment",
  );

  // Append-only: UPDATE & DELETE blocked on session_signatures
  await assert.rejects(
    as(ownerA, (db) =>
      db.query("UPDATE session_signatures SET signer_name = 'tampered' WHERE appointment_id = $1", [ids.apptA1]),
    ),
    (err) => err.code === "42501",
    "UPDATE blocked on session_signatures",
  );
  await assert.rejects(
    as(ownerA, (db) =>
      db.query("DELETE FROM session_signatures WHERE appointment_id = $1", [ids.apptA1]),
    ),
    (err) => err.code === "42501",
    "DELETE blocked on session_signatures",
  );

  // Tenant isolation: ownerB sees 0 rows
  await as(ownerB, async (db) => {
    const gs = await db.query("SELECT id FROM guardian_signatures WHERE tenant_id = $1", [ids.tenantA]);
    assert.equal(gs.rowCount, 0);
    const ss = await db.query("SELECT id FROM session_signatures WHERE tenant_id = $1", [ids.tenantA]);
    assert.equal(ss.rowCount, 0);
  });

  // 4. audit_logs entries recorded automatically via AFTER INSERT triggers
  await as(ownerA, async (db) => {
    const gsAudit = await db.query(
      "SELECT action, entity, detail FROM audit_logs WHERE tenant_id = $1 AND entity = 'guardian_signature'",
      [ids.tenantA],
    );
    assert.equal(gsAudit.rowCount, 1);
    assert.equal(gsAudit.rows[0].action, "guardian_signature.sign");
    assert.equal(gsAudit.rows[0].detail.signatureSha256, SIG_SHA);

    const ssAudit = await db.query(
      "SELECT action, entity, detail FROM audit_logs WHERE tenant_id = $1 AND entity = 'session_signature'",
      [ids.tenantA],
    );
    assert.equal(ssAudit.rowCount, 4, "4 session signature inserts logged (provider v1/v2 + guardian in_person + guardian_login)");
  });

  console.log("signature-db integrity/RLS/append-only/audit tests passed");
} finally {
  await admin.query("ROLLBACK").catch(() => {});
  await admin.query("BEGIN");
  for (const [table, trigger] of [
    ["session_signatures", "session_signatures_append_only"],
    ["guardian_signatures", "guardian_signatures_append_only"],
  ]) {
    await admin.query(`ALTER TABLE ${table} DISABLE TRIGGER ${trigger}`);
    await admin.query(`DELETE FROM ${table} WHERE tenant_id = ANY($1)`, [[ids.tenantA, ids.tenantB]]);
    await admin.query(`ALTER TABLE ${table} ENABLE TRIGGER ${trigger}`);
  }
  await admin.query("DELETE FROM tenants WHERE id = ANY($1)", [[ids.tenantA, ids.tenantB]]);
  await admin.query("COMMIT");
  await admin.end();
  await pool.end();
}

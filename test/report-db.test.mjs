import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { APP_URL, ADMIN_URL, loadEnv } from "../scripts/env.mjs";

loadEnv();

const ids = {
  tenantA: randomUUID(),
  tenantB: randomUUID(),
  ownerA: randomUUID(),
  ownerB: randomUUID(),
  managerA: randomUUID(),
  therapistA: randomUUID(),
  guardianA: randomUUID(),
  guardianB: randomUUID(),
  staffRowA: randomUUID(),
  clientA: randomUUID(),
  apptA1: randomUUID(),
  apptA2: randomUUID(),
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
  await admin.query("INSERT INTO tenants (id, name) VALUES ($1,'RPT A'),($2,'RPT B')", [
    ids.tenantA,
    ids.tenantB,
  ]);
  for (const [key, role, tenantId] of [
    ["ownerA", "owner", ids.tenantA],
    ["ownerB", "owner", ids.tenantB],
    ["managerA", "manager", ids.tenantA],
    ["therapistA", "therapist", ids.tenantA],
    ["guardianA", "guardian", ids.tenantA],
    ["guardianB", "guardian", ids.tenantA],
  ]) {
    await admin.query(
      "INSERT INTO users (id, tenant_id, email, name, password_hash) VALUES ($1,$2,$3,$4,'x')",
      [ids[key], tenantId, `rpt-${key}-${ids[key].slice(0, 6)}@test.example`, `RPT ${key}`],
    );
    await admin.query(
      "INSERT INTO tenant_members (tenant_id, user_id, role, status) VALUES ($1,$2,$3,'active')",
      [tenantId, ids[key], role],
    );
  }
  await admin.query("INSERT INTO staff (id, tenant_id, user_id) VALUES ($1,$2,$3)", [
    ids.staffRowA,
    ids.tenantA,
    ids.therapistA,
  ]);
  await admin.query(
    "INSERT INTO service_areas (tenant_id, code, label, sort_order, active) VALUES ($1,'speech','언어치료',1,true)",
    [ids.tenantA],
  );
  await admin.query(
    `INSERT INTO clients (id, tenant_id, name, birth_date, primary_staff_id)
     VALUES ($1,$2,'리포트테스트아동','2019-05-01',$3)`,
    [ids.clientA, ids.tenantA, ids.staffRowA],
  );
  for (const [key, day] of [
    ["apptA1", "2026-12-03T10:00:00+09:00"],
    ["apptA2", "2026-12-10T10:00:00+09:00"],
  ]) {
    await admin.query(
      `INSERT INTO appointments (id, tenant_id, client_id, staff_id, start_at, end_at, status)
       VALUES ($1,$2,$3,$4,$5::timestamptz,$5::timestamptz + interval '40 minutes','done')`,
      [ids[key], ids.tenantA, ids.clientA, ids.staffRowA, day],
    );
  }
  await admin.query("COMMIT");
} catch (error) {
  await admin.query("ROLLBACK");
  throw error;
}

try {
  const ownerA = { tenantId: ids.tenantA, userId: ids.ownerA };
  const ownerB = { tenantId: ids.tenantB, userId: ids.ownerB };
  const managerA = { tenantId: ids.tenantA, userId: ids.managerA };
  const therapistA = { tenantId: ids.tenantA, userId: ids.therapistA };
  const guardianA = { tenantId: ids.tenantA, userId: ids.guardianA };

  let noteId;
  await as(therapistA, async (db) => {
    const ins = await db.query(
      `INSERT INTO session_notes (tenant_id, appointment_id, content, status, goal_scores, created_by, updated_by)
       VALUES ($1,$2,$3::jsonb,'approved',$4::jsonb,$5,$5) RETURNING id`,
      [
        ids.tenantA,
        ids.apptA1,
        JSON.stringify({ domain: "speech", domain_memo: "", goal: "어휘", activity: "단어 카드", child_response: "", evaluation: "좋음", next_plan: "" }),
        JSON.stringify({ g1: 3 }),
        ids.therapistA,
      ],
    );
    noteId = ins.rows[0].id;
  });

  let reportId;
  // 1. Therapist creates a draft for an accessible client; insert must be draft-only
  await as(therapistA, async (db) => {
    const ins = await db.query(
      `INSERT INTO report_documents
         (tenant_id, client_id, kind, period_start, period_end, payload, source_note_ids, created_by)
       VALUES ($1,$2,'parent_monthly','2026-12-01','2026-12-31',$3::jsonb,ARRAY[$4::uuid],$5)
       RETURNING id, status, model`,
      [ids.tenantA, ids.clientA, JSON.stringify({ sentences: ["이번 달 2회 중 1회 참여"] }), noteId, ids.therapistA],
    );
    reportId = ins.rows[0].id;
    assert.equal(ins.rows[0].status, "draft");
    assert.equal(ins.rows[0].model, "mock");
  });

  await assert.rejects(
    as(therapistA, (db) =>
      db.query("UPDATE report_documents SET status = 'approved' WHERE id = $1", [reportId]),
    ),
    (err) => err.code === "23514",
    "therapist cannot approve reports (invalid transition)",
  );

  // 2. draft → review (therapist ok) → approved requires owner/manager; reject needs a reason
  await as(therapistA, (db) =>
    db.query("UPDATE report_documents SET status = 'review' WHERE id = $1", [reportId]),
  );

  await as(managerA, (db) =>
    db.query(
      "UPDATE report_documents SET status = 'rejected', rejected_reason = '문장 확인 필요' WHERE id = $1",
      [reportId],
    ),
  );
  // rejected → review re-open (manager-only: therapist policy is draft-scoped)
  await as(managerA, (db) =>
    db.query("UPDATE report_documents SET status = 'review' WHERE id = $1", [reportId]),
  );

  // body immutable after draft
  await assert.rejects(
    as(managerA, (db) =>
      db.query("UPDATE report_documents SET payload = '{\"sentences\":[]}'::jsonb WHERE id = $1", [reportId]),
    ),
    (err) => err.code === "42501",
    "report body immutable after draft",
  );

  await as(managerA, (db) =>
    db.query("UPDATE report_documents SET status = 'approved' WHERE id = $1", [reportId]),
  );

  // invalid transition: approved → review
  await assert.rejects(
    as(managerA, (db) =>
      db.query("UPDATE report_documents SET status = 'review' WHERE id = $1", [reportId]),
    ),
    (err) => err.code === "23514",
    "approved → review is not allowed",
  );

  // 3. guardian cannot see an approved (unpublished) report
  await as(guardianA, async (db) => {
    const res = await db.query("SELECT id FROM report_documents WHERE id = $1", [reportId]);
    assert.equal(res.rowCount, 0);
  });

  // 4. publish as manager; guardian linked with can_view_report sees it, unlinked does not
  const guardianRowA = randomUUID();
  await admin.query(
    `INSERT INTO guardians (id, tenant_id, name, relation, user_id)
     VALUES ($1,$2,'보호자A','mother',$3)`,
    [guardianRowA, ids.tenantA, ids.guardianA],
  );
  await admin.query(
    `INSERT INTO client_guardians (tenant_id, client_id, guardian_id, role, can_view_report)
     VALUES ($1,$2,$3,'mother',true)`,
    [ids.tenantA, ids.clientA, guardianRowA],
  );

  await as(managerA, async (db) => {
    await db.query("UPDATE report_documents SET status = 'published' WHERE id = $1", [reportId]);
    // publish enqueues a pending outbox row per linked guardian
    const outbox = await db.query(
      `SELECT channel, status, category FROM notification_outbox
       WHERE category = 'parent_report' AND payload->>'reportId' = $1`,
      [reportId],
    );
    assert.equal(outbox.rowCount, 1);
    assert.equal(outbox.rows[0].channel, "sms");
    assert.equal(outbox.rows[0].status, "pending");
  });

  await as(guardianA, async (db) => {
    const res = await db.query("SELECT status FROM report_documents WHERE id = $1", [reportId]);
    assert.equal(res.rowCount, 1);
    assert.equal(res.rows[0].status, "published");
  });
  const guardianBIdentity = { tenantId: ids.tenantA, userId: ids.guardianB };
  await as(guardianBIdentity, async (db) => {
    const res = await db.query("SELECT id FROM report_documents WHERE id = $1", [reportId]);
    assert.equal(res.rowCount, 0);
  });

  // 5. published is immutable
  await assert.rejects(
    as(managerA, (db) =>
      db.query("UPDATE report_documents SET status = 'draft' WHERE id = $1", [reportId]),
    ),
    (err) => err.code === "42501",
    "published report is immutable",
  );

  // 6. model CHECK blocks any non-mock value (schema-enforced no-paid-LLM policy)
  await assert.rejects(
    as(ownerA, (db) =>
      db.query(
        `INSERT INTO report_documents
           (tenant_id, client_id, kind, period_start, period_end, payload, model, created_by)
         VALUES ($1,$2,'parent_monthly','2026-11-01','2026-11-30','{}'::jsonb,'gpt-4o',$3)`,
        [ids.tenantA, ids.clientA, ids.ownerA],
      ),
    ),
    (err) => err.code === "23514",
    "model must be mock",
  );

  // 7. kind CHECK and ai_drafts kind extension
  await assert.rejects(
    as(ownerA, (db) =>
      db.query(
        `INSERT INTO report_documents (tenant_id, kind, period_start, period_end, created_by)
         VALUES ($1,'bogus','2026-01-01','2026-01-31',$2)`,
        [ids.tenantA, ids.ownerA],
      ),
    ),
    (err) => err.code === "23514",
  );
  await as(ownerA, async (db) => {
    const res = await db.query(
      `SELECT count(*)::int AS n FROM pg_constraint
       WHERE conrelid = 'ai_drafts'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%growth_report%'`,
    );
    assert.equal(res.rows[0].n, 1, "ai_drafts kind CHECK extended");
  });

  // 8. play_missions: therapist drafts, only owner/manager approve; duration ≤ 5
  let missionId;
  await as(therapistA, async (db) => {
    const ins = await db.query(
      `INSERT INTO play_missions (tenant_id, client_id, appointment_id, title, duration_minutes, created_by)
       VALUES ($1,$2,$3,'그림 카드 5분 말하기',5,$4) RETURNING id`,
      [ids.tenantA, ids.clientA, ids.apptA1, ids.therapistA],
    );
    missionId = ins.rows[0].id;
  });
  await assert.rejects(
    as(therapistA, (db) =>
      db.query("UPDATE play_missions SET status = 'approved' WHERE id = $1", [missionId]),
    ),
    (err) => err.code === "42501",
    "therapist cannot approve play missions",
  );
  await as(managerA, (db) =>
    db.query("UPDATE play_missions SET status = 'approved' WHERE id = $1", [missionId]),
  );

  // 9. guardian_signatures: linked guardian can insert once per (client, month)
  const sigIdentity = { tenantId: ids.tenantA, userId: ids.guardianA };
  await as(sigIdentity, (db) =>
    db.query(
      `INSERT INTO guardian_signatures (tenant_id, client_id, month_key, doc_version)
       VALUES ($1,$2,'2026-12','11ho-v1')`,
      [ids.tenantA, ids.clientA],
    ),
  );
  await assert.rejects(
    as(sigIdentity, (db) =>
      db.query(
        `INSERT INTO guardian_signatures (tenant_id, client_id, month_key)
         VALUES ($1,$2,'2026-12')`,
        [ids.tenantA, ids.clientA],
      ),
    ),
    (err) => err.code === "23505",
    "signature unique per (client, month)",
  );

  // 10. tenant isolation
  await as(ownerB, async (db) => {
    const res = await db.query("SELECT id FROM report_documents WHERE id = $1", [reportId]);
    assert.equal(res.rowCount, 0);
  });

  console.log("report-db migration/RLS/workflow tests passed");
} finally {
  await admin.query("BEGIN");
  for (const [table, trigger] of [
    ["report_documents", "report_documents_guard"],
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

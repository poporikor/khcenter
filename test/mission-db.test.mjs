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
  staffRowA: randomUUID(),
  clientA: randomUUID(),
  apptA1: randomUUID(),
  apptA2: randomUUID(),
  apptA3: randomUUID(),
};

const admin = new pg.Client({ connectionString: ADMIN_URL.replace(/\/[^/]+$/, "/khcenter_mvp") });
const pool = new pg.Pool({ connectionString: APP_URL });

const as = async (identity, fn) => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [identity.tenantId]);
    await client.query("SELECT set_config('app.user_id', $1, true)", [identity.userId]);
    await client.query("SELECT set_config('app.role', $1, true)", [identity.role ?? null]);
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
  await admin.query("INSERT INTO tenants (id, name) VALUES ($1,'MSN A'),($2,'MSN B')", [
    ids.tenantA,
    ids.tenantB,
  ]);
  for (const [key, role, tenantId] of [
    ["ownerA", "owner", ids.tenantA],
    ["ownerB", "owner", ids.tenantB],
    ["managerA", "manager", ids.tenantA],
    ["therapistA", "therapist", ids.tenantA],
    ["guardianA", "guardian", ids.tenantA],
  ]) {
    await admin.query(
      "INSERT INTO users (id, tenant_id, email, name, password_hash) VALUES ($1,$2,$3,$4,'x')",
      [ids[key], tenantId, `msn-${key}-${ids[key].slice(0, 6)}@test.example`, `MSN ${key}`],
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
     VALUES ($1,$2,'미션테스트아동','2019-05-01',$3)`,
    [ids.clientA, ids.tenantA, ids.staffRowA],
  );
  for (const [key, day] of [
    ["apptA1", "2026-12-03T10:00:00+09:00"],
    ["apptA2", "2026-12-10T10:00:00+09:00"],
    ["apptA3", "2026-12-17T10:00:00+09:00"],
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
  const managerA = { tenantId: ids.tenantA, userId: ids.managerA };
  const therapistA = { tenantId: ids.tenantA, userId: ids.therapistA };
  const guardianA = { tenantId: ids.tenantA, userId: ids.guardianA, role: "guardian" };
  const ownerB = { tenantId: ids.tenantB, userId: ids.ownerB };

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

  // 1. Mission lifecycle: therapist drafts; duration CHECK caps at 5
  let missionId;
  await as(therapistA, async (db) => {
    const ins = await db.query(
      `INSERT INTO play_missions (tenant_id, client_id, appointment_id, title, instruction, domain, duration_minutes, created_by)
       VALUES ($1,$2,$3,'그림 카드 말하기','그림 카드 3장 낱말 말하기','speech',5,$4) RETURNING id, status`,
      [ids.tenantA, ids.clientA, ids.apptA1, ids.therapistA],
    );
    missionId = ins.rows[0].id;
    assert.equal(ins.rows[0].status, "draft");
  });
  await assert.rejects(
    as(therapistA, (db) =>
      db.query(
        "UPDATE play_missions SET duration_minutes = 6 WHERE id = $1",
        [missionId],
      ),
    ),
    (err) => err.code === "23514",
    "duration_minutes must stay <= 5",
  );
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
  await as(managerA, (db) =>
    db.query("UPDATE play_missions SET status = 'sent' WHERE id = $1", [missionId]),
  );
  // done: completion time + link to the next session's note (apptA2)
  let noteA2;
  await as(therapistA, async (db) => {
    const ins = await db.query(
      `INSERT INTO session_notes (tenant_id, appointment_id, content, status, created_by, updated_by)
       VALUES ($1,$2,$3::jsonb,'approved',$4,$4) RETURNING id`,
      [ids.tenantA, ids.apptA2, JSON.stringify({ domain: "speech", domain_memo: "", goal: "", activity: "", child_response: "", evaluation: "", next_plan: "" }), ids.therapistA],
    );
    noteA2 = ins.rows[0].id;
  });
  await as(managerA, async (db) => {
    await db.query(
      "UPDATE play_missions SET status = 'done', completed_at = now(), linked_note_id = $2 WHERE id = $1",
      [missionId, noteA2],
    );
    const row = await db.query("SELECT linked_note_id FROM play_missions WHERE id = $1", [missionId]);
    assert.equal(row.rows[0].linked_note_id, noteA2);
  });

  // 2. guardian_package publish with no signature → unsigned reminder outbox row
  let packageId;
  await as(managerA, async (db) => {
    const ins = await db.query(
      `INSERT INTO report_documents
         (tenant_id, client_id, kind, period_start, period_end, payload, created_by)
       VALUES ($1,$2,'guardian_package','2026-12-01','2026-12-31',$3::jsonb,$4)
       RETURNING id`,
      [ids.tenantA, ids.clientA, JSON.stringify({ monthKey: "2026-12" }), ids.managerA],
    );
    packageId = ins.rows[0].id;
    await db.query("UPDATE report_documents SET status = 'review' WHERE id = $1", [packageId]);
    await db.query("UPDATE report_documents SET status = 'approved' WHERE id = $1", [packageId]);
    await db.query("UPDATE report_documents SET status = 'published' WHERE id = $1", [packageId]);
    const outbox = await db.query(
      `SELECT channel, status, category FROM notification_outbox
       WHERE category = 'guardian_package_unsigned' AND payload->>'clientId' = $1`,
      [ids.clientA],
    );
    assert.equal(outbox.rowCount, 1);
    assert.equal(outbox.rows[0].channel, "sms");
    assert.equal(outbox.rows[0].status, "pending");
  });

  // 3. guardian sees the published package; signs [서식 11호] once
  await as(guardianA, async (db) => {
    const res = await db.query(
      "SELECT id FROM report_documents WHERE id = $1 AND kind = 'guardian_package' AND status = 'published'",
      [packageId],
    );
    assert.equal(res.rowCount, 1);
  });
  await as(guardianA, (db) =>
    db.query(
      `INSERT INTO guardian_signatures (tenant_id, client_id, month_key, doc_version)
       VALUES ($1,$2,'2026-12','11ho-v1')`,
      [ids.tenantA, ids.clientA],
    ),
  );
  await assert.rejects(
    as(guardianA, (db) =>
      db.query(
        `INSERT INTO guardian_signatures (tenant_id, client_id, month_key)
         VALUES ($1,$2,'2026-12')`,
        [ids.tenantA, ids.clientA],
      ),
    ),
    (err) => err.code === "23505",
    "signature unique per (client, month)",
  );
  // staff cannot write signatures; rows are append-only
  await assert.rejects(
    as(therapistA, (db) =>
      db.query(
        `INSERT INTO guardian_signatures (tenant_id, client_id, month_key)
         VALUES ($1,$2,'2026-11')`,
        [ids.tenantA, ids.clientA],
      ),
    ),
    (err) => err.code === "42501",
    "staff cannot insert guardian signatures",
  );
  await assert.rejects(
    as(guardianA, (db) =>
      db.query(
        "UPDATE guardian_signatures SET month_key = '2026-11' WHERE client_id = $1",
        [ids.clientA],
      ),
    ),
    (err) => err.code === "42501",
    "signatures are append-only",
  );

  // 4. signed month republish does not enqueue a second reminder (dedupe + signed)
  await as(managerA, async (db) => {
    const outboxBefore = await db.query(
      "SELECT count(*)::int AS n FROM notification_outbox WHERE category = 'guardian_package_unsigned'",
    );
    const ins = await db.query(
      `INSERT INTO report_documents
         (tenant_id, client_id, kind, period_start, period_end, payload, created_by)
       VALUES ($1,$2,'guardian_package','2026-12-01','2026-12-31','{}'::jsonb,$3)
       RETURNING id`,
      [ids.tenantA, ids.clientA, ids.managerA],
    );
    await db.query("UPDATE report_documents SET status = 'review' WHERE id = $1", [ins.rows[0].id]);
    await db.query("UPDATE report_documents SET status = 'approved' WHERE id = $1", [ins.rows[0].id]);
    await db.query("UPDATE report_documents SET status = 'published' WHERE id = $1", [ins.rows[0].id]);
    const outboxAfter = await db.query(
      "SELECT count(*)::int AS n FROM notification_outbox WHERE category = 'guardian_package_unsigned'",
    );
    assert.equal(outboxAfter.rows[0].n, outboxBefore.rows[0].n, "signed month enqueues no reminder");
  });

  // 5. tenant isolation
  await as(ownerB, async (db) => {
    const res = await db.query("SELECT id FROM play_missions WHERE id = $1", [missionId]);
    assert.equal(res.rowCount, 0);
  });

  console.log("mission/package DB tests passed");
} finally {
  await admin.query("BEGIN");
  await admin.query("ALTER TABLE report_documents DISABLE TRIGGER report_documents_guard");
  await admin.query("DELETE FROM report_documents WHERE tenant_id = ANY($1)", [[ids.tenantA, ids.tenantB]]);
  await admin.query("ALTER TABLE report_documents ENABLE TRIGGER report_documents_guard");
  await admin.query("ALTER TABLE guardian_signatures DISABLE TRIGGER guardian_signatures_append_only");
  await admin.query("DELETE FROM guardian_signatures WHERE tenant_id = ANY($1)", [[ids.tenantA, ids.tenantB]]);
  await admin.query("ALTER TABLE guardian_signatures ENABLE TRIGGER guardian_signatures_append_only");
  await admin.query("DELETE FROM tenants WHERE id = ANY($1)", [[ids.tenantA, ids.tenantB]]);
  await admin.query("COMMIT");
  await admin.end();
  await pool.end();
}

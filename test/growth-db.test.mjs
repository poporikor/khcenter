import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { APP_URL, ADMIN_URL, loadEnv } from "../scripts/env.mjs";

loadEnv();

// Slice 4 (AI-12/CH-17): growth_6m 리포트 승인·발행 워크플로 + D-30 outbox stub 테스트.
const ids = {
  tenantA: randomUUID(),
  ownerA: randomUUID(),
  managerA: randomUUID(),
  therapistA: randomUUID(),
  guardianA: randomUUID(),
  staffRowA: randomUUID(),
  clientA: randomUUID(),
  apptOld: randomUUID(),
  apptRecent: randomUUID(),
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
  await admin.query("INSERT INTO tenants (id, name) VALUES ($1,'GRO A')", [ids.tenantA]);
  for (const [key, role] of [
    ["ownerA", "owner"],
    ["managerA", "manager"],
    ["therapistA", "therapist"],
    ["guardianA", "guardian"],
  ]) {
    await admin.query(
      "INSERT INTO users (id, tenant_id, email, name, password_hash) VALUES ($1,$2,$3,$4,'x')",
      [ids[key], ids.tenantA, `gro-${key}-${ids[key].slice(0, 6)}@test.example`, `GRO ${key}`],
    );
    await admin.query(
      "INSERT INTO tenant_members (tenant_id, user_id, role, status) VALUES ($1,$2,$3,'active')",
      [ids.tenantA, ids[key], role],
    );
  }
  await admin.query("INSERT INTO staff (id, tenant_id, user_id) VALUES ($1,$2,$3)", [
    ids.staffRowA,
    ids.tenantA,
    ids.therapistA,
  ]);
  await admin.query(
    `INSERT INTO clients (id, tenant_id, name, birth_date, primary_staff_id)
     VALUES ($1,$2,'성장테스트아동','2019-05-01',$3)`,
    [ids.clientA, ids.tenantA, ids.staffRowA],
  );
  // 첫 회기(7개월 전)와 최근 회기 — 6개월 주기 도래 상태를 만든다.
  await admin.query(
    `INSERT INTO appointments (id, tenant_id, client_id, staff_id, start_at, end_at, status)
     VALUES ($1,$2,$3,$4, now() - interval '7 months', now() - interval '7 months' + interval '40 minutes','done')`,
    [ids.apptOld, ids.tenantA, ids.clientA, ids.staffRowA],
  );
  await admin.query(
    `INSERT INTO appointments (id, tenant_id, client_id, staff_id, start_at, end_at, status)
     VALUES ($1,$2,$3,$4, now() - interval '1 month', now() - interval '1 month' + interval '40 minutes','done')`,
    [ids.apptRecent, ids.tenantA, ids.clientA, ids.staffRowA],
  );
  await admin.query("COMMIT");
} catch (error) {
  await admin.query("ROLLBACK");
  throw error;
}

try {
  const ownerA = { tenantId: ids.tenantA, userId: ids.ownerA };
  const managerA = { tenantId: ids.tenantA, userId: ids.managerA };
  const therapistA = { tenantId: ids.tenantA, userId: ids.therapistA };
  const guardianA = { tenantId: ids.tenantA, userId: ids.guardianA };

  // 0. D-30 outbox stub: owner가 도래 알림을 적재하면 dedupe로 한 번만 쌓인다.
  const period = await as(ownerA, async (db) => {
    const first = await db.query(
      `SELECT to_char(min(start_at) AT TIME ZONE 'Asia/Seoul', 'YYYY-MM-DD') AS first_session
       FROM appointments WHERE client_id = $1`,
      [ids.clientA],
    );
    return first.rows[0].first_session;
  });
  assert.ok(period, "first session exists");

  // 1. growth_6m draft insert works (therapist-created), must start as draft
  let reportId;
  await as(therapistA, async (db) => {
    const ins = await db.query(
      `INSERT INTO report_documents
         (tenant_id, client_id, kind, period_start, period_end, payload, created_by)
       VALUES ($1,$2,'growth_6m', $3::date, ($3::date + interval '6 months' - interval '1 day')::date,
               $4::jsonb, $5)
       RETURNING id, status`,
      [
        ids.tenantA,
        ids.clientA,
        period,
        JSON.stringify({ sentences: ["6개월 동안 2회 참여했어요."], sessionCount: 2, scheduledCount: 2, goalSeries: [] }),
        ids.therapistA,
      ],
    );
    reportId = ins.rows[0].id;
    assert.equal(ins.rows[0].status, "draft");
  });

  // 2. invalid transition rejected: draft → published
  await assert.rejects(
    as(managerA, (db) => db.query("UPDATE report_documents SET status = 'published' WHERE id = $1", [reportId])),
    (err) => err.code === "23514",
    "draft → published is not allowed",
  );

  // 3. therapist cannot approve; manager approves → publishes; guardian sees it only after publish
  await assert.rejects(
    as(therapistA, (db) => db.query("UPDATE report_documents SET status = 'approved' WHERE id = $1", [reportId])),
    (err) => err.code === "23514",
    "therapist cannot approve growth reports (invalid transition)",
  );
  await as(therapistA, (db) =>
    db.query("UPDATE report_documents SET status = 'review' WHERE id = $1", [reportId]),
  );
  await as(managerA, (db) => db.query("UPDATE report_documents SET status = 'approved' WHERE id = $1", [reportId]));

  await as(guardianA, async (db) => {
    const res = await db.query("SELECT id FROM report_documents WHERE id = $1", [reportId]);
    assert.equal(res.rowCount, 0, "unpublished growth report is hidden from guardians");
  });

  // guardian link (can_access_client) before publish visibility check
  const guardianRowA = randomUUID();
  await admin.query(
    `INSERT INTO guardians (id, tenant_id, name, relation, user_id)
     VALUES ($1,$2,'성장보호자A','mother',$3)`,
    [guardianRowA, ids.tenantA, ids.guardianA],
  );
  await admin.query(
    `INSERT INTO client_guardians (tenant_id, client_id, guardian_id, role, can_view_report)
     VALUES ($1,$2,$3,'mother',true)`,
    [ids.tenantA, ids.clientA, guardianRowA],
  );

  await as(managerA, (db) => db.query("UPDATE report_documents SET status = 'published' WHERE id = $1", [reportId]));
  await as(guardianA, async (db) => {
    const res = await db.query("SELECT status FROM report_documents WHERE id = $1", [reportId]);
    assert.equal(res.rowCount, 1);
    assert.equal(res.rows[0].status, "published");
  });

  // 4. kind stays constrained: bogus growth kind value rejected
  await assert.rejects(
    as(ownerA, (db) =>
      db.query(
        `INSERT INTO report_documents (tenant_id, client_id, kind, period_start, period_end, created_by)
         VALUES ($1,$2,'growth_12m','2026-01-01','2026-06-30',$3)`,
        [ids.tenantA, ids.clientA, ids.ownerA],
      ),
    ),
    (err) => err.code === "23514",
  );

  // 5. outbox stub: D-30 도래 알림 적재 (growth_6m_due, dedupe로 중복 없음)
  const dedupeKey = `growth_6m_due:${ids.clientA}:${period}`;
  await as(ownerA, async (db) => {
    const first = await db.query(
      `INSERT INTO notification_outbox
         (tenant_id, recipient_guardian_id, channel, category, dedupe_key, payload, status)
       VALUES ($1, NULL, 'sms', 'growth_6m_due', $2, $3::jsonb, 'pending')
       ON CONFLICT (tenant_id, dedupe_key) DO NOTHING
       RETURNING id`,
      [
        ids.tenantA,
        dedupeKey,
        JSON.stringify({ clientId: ids.clientA, periodStart: period, channelHint: "sms|kakao" }),
      ],
    );
    assert.equal(first.rowCount, 1);
    const second = await db.query(
      `INSERT INTO notification_outbox
         (tenant_id, recipient_guardian_id, channel, category, dedupe_key, payload, status)
       VALUES ($1, NULL, 'sms', 'growth_6m_due', $2, $3::jsonb, 'pending')
       ON CONFLICT (tenant_id, dedupe_key) DO NOTHING
       RETURNING id`,
      [
        ids.tenantA,
        dedupeKey,
        JSON.stringify({ clientId: ids.clientA, periodStart: period, channelHint: "sms|kakao" }),
      ],
    );
    assert.equal(second.rowCount, 0, "dedupe key blocks duplicate growth due notifications");
    const rows = await db.query(
      `SELECT status, channel FROM notification_outbox WHERE category = 'growth_6m_due' AND dedupe_key = $1`,
      [dedupeKey],
    );
    assert.equal(rows.rows[0].status, "pending");
    assert.equal(rows.rows[0].channel, "sms");
  });

  console.log("growth-db workflow/outbox tests passed");
} finally {
  await admin.query("BEGIN");
  for (const table of ["report_documents", "notification_outbox"]) {
    await admin.query(`ALTER TABLE ${table} DISABLE TRIGGER ALL`);
    await admin.query(`DELETE FROM ${table} WHERE tenant_id = $1`, [ids.tenantA]);
    await admin.query(`ALTER TABLE ${table} ENABLE TRIGGER ALL`);
  }
  await admin.query("DELETE FROM tenants WHERE id = $1", [ids.tenantA]);
  await admin.query("COMMIT");
  await admin.end();
  await pool.end();
}

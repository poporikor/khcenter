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
  therapist1: randomUUID(),
  therapist2: randomUUID(),
  guardianA: randomUUID(),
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
  await admin.query("INSERT INTO tenants (id, name) VALUES ($1,'PR A'),($2,'PR B')", [
    ids.tenantA,
    ids.tenantB,
  ]);
  for (const [key, role, tenantId] of [
    ["ownerA", "owner", ids.tenantA],
    ["ownerB", "owner", ids.tenantB],
    ["managerA", "manager", ids.tenantA],
    ["therapist1", "therapist", ids.tenantA],
    ["therapist2", "therapist", ids.tenantA],
    ["guardianA", "guardian", ids.tenantA],
  ]) {
    await admin.query(
      "INSERT INTO users (id, tenant_id, email, name, password_hash) VALUES ($1,$2,$3,$4,'x')",
      [ids[key], tenantId, `pr-${key}-${ids[key].slice(0, 6)}@test.example`, `PR ${key}`],
    );
    await admin.query(
      "INSERT INTO tenant_members (tenant_id, user_id, role, status) VALUES ($1,$2,$3,'active')",
      [tenantId, ids[key], role],
    );
  }
  await admin.query("SELECT app.seed_payroll_policy_defaults(id) FROM tenants WHERE id = ANY($1)", [
    [ids.tenantA, ids.tenantB],
  ]);
  await admin.query("COMMIT");
} catch (error) {
  await admin.query("ROLLBACK");
  throw error;
}

try {
  const ownerA = { tenantId: ids.tenantA, userId: ids.ownerA };
  const ownerB = { tenantId: ids.tenantB, userId: ids.ownerB };
  const managerA = { tenantId: ids.tenantA, userId: ids.managerA };
  const therapist1 = { tenantId: ids.tenantA, userId: ids.therapist1 };
  const therapist2 = { tenantId: ids.tenantA, userId: ids.therapist2 };
  const guardianA = { tenantId: ids.tenantA, userId: ids.guardianA };

  let periodId;
  let cancelEventId;
  let t2EventId;

  // 1. Default preset exists and is append-only (UPDATE/DELETE rejected)
  await as(ownerA, async (db) => {
    const pol = await db.query("SELECT * FROM payroll_policy_versions");
    assert.equal(pol.rowCount, 1, "preset seeded for tenant A");
    assert.equal(pol.rows[0].pay_mode, "per_session");
    assert.equal(pol.rows[0].center_share_percent, 50);
    assert.equal(pol.rows[0].therapist_share_percent, 50);
    assert.equal(pol.rows[0].cancel_pay_rate, 50);
    assert.equal(pol.rows[0].require_note_approval, false);
    assert.equal(pol.rows[0].closing_day, 0);
    assert.equal(pol.rows[0].payday_day, 10);
    assert.equal(pol.rows[0].payday_month_offset, 1);
  });

  await assert.rejects(
    as(ownerA, (db) =>
      db.query("UPDATE payroll_policy_versions SET cancel_pay_rate = 100"),
    ),
    (err) => err.code === "42501",
    "payroll_policy_versions is append-only (UPDATE rejected)",
  );

  // 2. Owner/manager can create open period and events, PE-02 offset enforced once
  await as(ownerA, async (db) => {
    const pp = await db.query(
      `INSERT INTO payroll_periods (tenant_id, period, status)
       VALUES ($1, '2026-11-01', 'open') RETURNING id`,
      [ids.tenantA],
    );
    periodId = pp.rows[0].id;

    const ev1 = await db.query(
      `INSERT INTO payroll_events
         (tenant_id, staff_id, kind, pay_period, attribution_period, quantity, unit_amount,
          settled_amount, policy_snapshot, explanation, created_by)
       VALUES ($1,$2,'cancel','2026-11-01','2026-11-01',1,25000,12500,'{}'::jsonb,'당일취소 50% 1건 12,500원',$3)
       RETURNING id`,
      [ids.tenantA, ids.therapist1, ids.ownerA],
    );
    cancelEventId = ev1.rows[0].id;

    // Offset once succeeds
    await db.query(
      `INSERT INTO payroll_events
         (tenant_id, staff_id, kind, pay_period, attribution_period, quantity, unit_amount,
          settled_amount, offset_of_event_id, policy_snapshot, explanation, created_by)
       VALUES ($1,$2,'adjustment','2026-11-01','2026-11-01',1,-12500,-12500,$3,'{}'::jsonb,'취소수당 상계 -12,500원',$4)`,
      [ids.tenantA, ids.therapist1, cancelEventId, ids.ownerA],
    );

    const ev2 = await db.query(
      `INSERT INTO payroll_events
         (tenant_id, staff_id, kind, pay_period, attribution_period, quantity, unit_amount,
          settled_amount, policy_snapshot, explanation, created_by)
       VALUES ($1,$2,'session','2026-11-01','2026-11-01',1,35000,35000,'{}'::jsonb,'정규 회기 1건 35,000원',$3)
       RETURNING id`,
      [ids.tenantA, ids.therapist2, ids.ownerA],
    );
    t2EventId = ev2.rows[0].id;

    // Owner CAN edit an open-period event
    await db.query(
      "UPDATE payroll_events SET settled_amount = 36000, explanation = '수정됨' WHERE id = $1",
      [t2EventId],
    );
  });

  // Duplicate offset on the same cancel event MUST fail (23505)
  await assert.rejects(
    as(ownerA, (db) =>
      db.query(
        `INSERT INTO payroll_events
           (tenant_id, staff_id, kind, pay_period, attribution_period, quantity, unit_amount,
            settled_amount, offset_of_event_id, policy_snapshot, explanation, created_by)
         VALUES ($1,$2,'adjustment','2026-11-01','2026-11-01',1,-12500,-12500,$3,'{}'::jsonb,'중복 상계',$4)`,
        [ids.tenantA, ids.therapist1, cancelEventId, ids.ownerA],
      ),
    ),
    (err) => err.code === "23505",
    "PE-02 offset is allowed at most once per cancel event",
  );

  // 3. Manager CANNOT close period when allow_manager_close = false
  await assert.rejects(
    as(managerA, (db) =>
      db.query("UPDATE payroll_periods SET status = 'closed' WHERE id = $1", [periodId]),
    ),
    (err) => err.code === "42501",
    "manager cannot close period without delegation",
  );

  // 4. Owner closes period & issues statements; closed period events become IMMUTABLE
  await as(ownerA, async (db) => {
    await db.query(
      "UPDATE payroll_periods SET status = 'closed', closed_by = $1, closed_at = now() WHERE id = $2",
      [ids.ownerA, periodId],
    );
    await db.query(
      `INSERT INTO payroll_statements
         (tenant_id, period_id, staff_id, total_amount, gross_amount, net_reference_amount, breakdown, issued_by)
       VALUES
         ($1,$2,$3,0,0,0,'{}'::jsonb,$5),
         ($1,$2,$4,36000,36000,36000,'{}'::jsonb,$5)`,
      [ids.tenantA, periodId, ids.therapist1, ids.therapist2, ids.ownerA],
    );
  });

  // Closed period UPDATE rejected by trigger!
  await assert.rejects(
    as(ownerA, (db) =>
      db.query("UPDATE payroll_events SET settled_amount = 99999 WHERE id = $1", [t2EventId]),
    ),
    (err) => err.code === "42501",
    "closed payroll period events cannot be updated",
  );

  // DELETE on payroll_events rejected!
  await assert.rejects(
    as(ownerA, (db) => db.query("DELETE FROM payroll_events WHERE id = $1", [t2EventId])),
    (err) => err.code === "42501",
    "payroll_events cannot be deleted",
  );

  // Non-adjustment INSERT into closed period rejected!
  await assert.rejects(
    as(ownerA, (db) =>
      db.query(
        `INSERT INTO payroll_events
           (tenant_id, staff_id, kind, pay_period, attribution_period, quantity, unit_amount,
            settled_amount, policy_snapshot, explanation, created_by)
         VALUES ($1,$2,'session','2026-11-01','2026-11-01',1,25000,25000,'{}'::jsonb,'마감 후 회기 추가 시도',$3)`,
        [ids.tenantA, ids.therapist1, ids.ownerA],
      ),
    ),
    (err) => err.code === "42501",
    "non-adjustment insert into closed period is rejected",
  );

  // Post-close adjustment INSERT by owner IS allowed!
  await as(ownerA, async (db) => {
    const adj = await db.query(
      `INSERT INTO payroll_events
         (tenant_id, staff_id, kind, pay_period, attribution_period, quantity, unit_amount,
          settled_amount, policy_snapshot, explanation, created_by)
       VALUES ($1,$2,'adjustment','2026-11-01','2026-11-01',1,5000,5000,'{}'::jsonb,'마감 후 누락 정정 +5,000원',$3)
       RETURNING id`,
      [ids.tenantA, ids.therapist1, ids.ownerA],
    );
    assert.equal(adj.rowCount, 1, "owner can add adjustment to closed period");
  });

  // 5. RLS: Therapist 1 sees ONLY own events/statements, NOT Therapist 2; CAN file dispute & audit view
  await as(therapist1, async (db) => {
    const events = await db.query("SELECT staff_id FROM payroll_events");
    assert.ok(events.rowCount >= 2);
    assert.ok(events.rows.every((r) => r.staff_id === ids.therapist1), "therapist sees only own events");

    const stmts = await db.query("SELECT staff_id FROM payroll_statements");
    assert.equal(stmts.rowCount, 1);
    assert.equal(stmts.rows[0].staff_id, ids.therapist1, "therapist sees only own statement");

    const dispute = await db.query(
      `INSERT INTO payroll_disputes (tenant_id, staff_id, period_id, event_id, body)
       VALUES ($1,$2,$3,$4,'확인 요청합니다') RETURNING id`,
      [ids.tenantA, ids.therapist1, periodId, cancelEventId],
    );
    assert.equal(dispute.rowCount, 1, "therapist can file own dispute");

    await db.query(
      `INSERT INTO audit_logs (tenant_id, actor_id, actor_name, action, entity, summary)
       VALUES ($1,$2,'PR therapist1','payroll.statement.view','payroll_statement','열람')`,
      [ids.tenantA, ids.therapist1],
    );
  });

  // Therapist 2 sees 0 disputes from therapist 1
  await as(therapist2, async (db) => {
    const disputes = await db.query("SELECT id FROM payroll_disputes");
    assert.equal(disputes.rowCount, 0, "therapist2 cannot see therapist1 disputes");
  });

  // 6. RLS: Guardian sees 0 rows across all payroll tables and cannot write
  await as(guardianA, async (db) => {
    assert.equal((await db.query("SELECT id FROM payroll_policy_versions")).rowCount, 0);
    assert.equal((await db.query("SELECT id FROM payroll_events")).rowCount, 0);
    assert.equal((await db.query("SELECT id FROM payroll_statements")).rowCount, 0);
    assert.equal((await db.query("SELECT id FROM payroll_disputes")).rowCount, 0);
  });

  // 7. RLS: Cross-tenant isolation (Tenant B owner sees 0 rows of Tenant A)
  await as(ownerB, async (db) => {
    assert.equal((await db.query("SELECT id FROM payroll_events")).rowCount, 0);
    assert.equal((await db.query("SELECT id FROM payroll_statements")).rowCount, 0);
    assert.equal((await db.query("SELECT id FROM payroll_disputes")).rowCount, 0);
  });

  // 8. Manual attendance without adjust_reason MUST be rejected (23514)
  await assert.rejects(
    as(ownerA, (db) =>
      db.query(
        `INSERT INTO work_attendance
           (tenant_id, staff_id, kind, occurred_at, source, adjusted_by, adjust_reason)
         VALUES ($1,$2,'in',now(),'manual',$3,'   ')`,
        [ids.tenantA, ids.therapist1, ids.ownerA],
      ),
    ),
    (err) => err.code === "23514",
    "manual attendance requires non-empty adjust_reason",
  );
} finally {
  // Disable append-only triggers only for test tenant cleanup
  for (const [table, trigger] of [
    ["payroll_events", "payroll_events_guard"],
    ["staff_payroll_profiles", "staff_payroll_profiles_append_only"],
    ["payroll_policy_versions", "payroll_policy_versions_append_only"],
  ]) {
    await admin.query(`ALTER TABLE ${table} DISABLE TRIGGER ${trigger}`);
    await admin.query(`DELETE FROM ${table} WHERE tenant_id = ANY($1)`, [[ids.tenantA, ids.tenantB]]);
    await admin.query(`ALTER TABLE ${table} ENABLE TRIGGER ${trigger}`);
  }
  await admin.query("DELETE FROM tenants WHERE id = ANY($1)", [[ids.tenantA, ids.tenantB]]);
  await admin.end();
  await pool.end();
}

console.log("Payroll RLS + immutability + PE-02 + attendance guard DB tests passed");

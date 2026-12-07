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
  staffA: randomUUID(),
  clientA: randomUUID(),
  clientA2: randomUUID(),
  clientB: randomUUID(),
  svcA: randomUUID(),
  svcB: randomUUID(),
  versionA: randomUUID(),
  registrationA: randomUUID(),
  appointmentA: randomUUID(),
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
  await admin.query("INSERT INTO tenants (id, name) VALUES ($1,'S5 A'),($2,'S5 B')", [
    ids.tenantA,
    ids.tenantB,
  ]);
  for (const [key, role, tenantId] of [
    ["ownerA", "owner", ids.tenantA],
    ["ownerB", "owner", ids.tenantB],
    ["managerA", "manager", ids.tenantA],
  ]) {
    await admin.query(
      "INSERT INTO users (id, tenant_id, email, name, password_hash) VALUES ($1,$2,$3,$4,'x')",
      [ids[key], tenantId, `s5-${key}-${key}@test.example`, `S5 ${key}`],
    );
    await admin.query(
      "INSERT INTO tenant_members (tenant_id, user_id, role, status) VALUES ($1,$2,$3,'active')",
      [tenantId, ids[key], role],
    );
  }
  await admin.query("INSERT INTO staff (id, tenant_id, user_id) VALUES ($1,$2,$3)", [
    ids.staffA,
    ids.tenantA,
    ids.ownerA,
  ]);
  await admin.query(
    `INSERT INTO clients (id, tenant_id, name, birth_date) VALUES
     ($1,$3,'S5 Child A','2019-01-01'), ($2,$4,'S5 Child B','2019-01-02'),
     ($5,$3,'S5 Child A2','2019-01-03')`,
    [ids.clientA, ids.clientB, ids.tenantA, ids.tenantB, ids.clientA2],
  );
  await admin.query(
    `INSERT INTO service_types (id, tenant_id, code, name, category, billing_cycle, badge_key, sort_order)
     VALUES ($1,$3,'s5_a','S5 사업 A','voucher','monthly','sage',1),
            ($2,$4,'s5_b','S5 사업 B','voucher','monthly','blue',1)`,
    [ids.svcA, ids.svcB, ids.tenantA, ids.tenantB],
  );
  await admin.query(
    `INSERT INTO service_profile_versions
       (id, tenant_id, service_type_id, version, effective_from, unit_price, grade_table,
        monthly_session_limit, term_session_limit, billing_cycle, form_set, record_items)
     VALUES ($1,$2,$3,1,'2026-01-01',45000,
             '[{"code":"A","label":"가형","incomeBasis":"70% 이하","governmentSupport":40000,"selfPay":5000}]',
             16,48,'monthly','기본 서식',ARRAY['목표','평가'])`,
    [ids.versionA, ids.tenantA, ids.svcA],
  );
  await admin.query(
    `INSERT INTO client_service_registrations
       (id, tenant_id, client_id, service_type_id, status, exception_status, created_by)
     VALUES ($1,$2,$3,$4,'active','none',$5)`,
    [ids.registrationA, ids.tenantA, ids.clientA, ids.svcA, ids.ownerA],
  );
  await admin.query(
    `INSERT INTO appointments (id, tenant_id, client_id, staff_id, start_at, end_at, status, service_registration_id)
     VALUES ($1,$2,$3,$4,now(),now()+interval '40 minutes','done',$5)`,
    [ids.appointmentA, ids.tenantA, ids.clientA, ids.staffA, ids.registrationA],
  );
  await admin.query("COMMIT");
} catch (error) {
  await admin.query("ROLLBACK");
  throw error;
}

try {
  await as({ tenantId: ids.tenantA, userId: ids.ownerA }, async (db) => {
    const account = await db.query(
      `INSERT INTO voucher_accounts
         (tenant_id, registration_id, profile_version_id, grade_code, grade_label, income_basis,
          government_support, self_pay, period_start, period_end, monthly_limit, term_limit,
          remaining_sessions, expires_on, created_by)
       VALUES ($1,$2,$3,'A','가형','70% 이하',40000,5000,'2026-01-01','2026-12-31',16,48,1,'2026-12-27',$4)
       RETURNING id, remaining_sessions`,
      [ids.tenantA, ids.registrationA, ids.versionA, ids.ownerA],
    );
    assert.equal(account.rows[0].remaining_sessions, 1, "voucher balance seeds from input");

    await db.query("UPDATE voucher_accounts SET remaining_sessions = 0 WHERE id = $1", [
      account.rows[0].id,
    ]);
    await db.query(
      `INSERT INTO audit_logs (tenant_id, actor_id, actor_name, action, entity, entity_id, summary)
       VALUES ($1,$2,'S5 ownerA','voucher.deduct','voucher_account',$3,'1회 차감')`,
      [ids.tenantA, ids.ownerA, account.rows[0].id],
    );
    assert.equal((await db.query("SELECT id FROM audit_logs")).rowCount, 1, "owner reads audit log");

    await db.query(
      `INSERT INTO payments
         (tenant_id, client_id, appointment_id, billing_month, category, amount, paid_on, created_by)
       VALUES ($1,$2,$3,$4::date,'copay',5000,current_date,$5)`,
      [ids.tenantA, ids.clientA, ids.appointmentA, "2026-12-01", ids.ownerA],
    );
    const payment = await db.query("SELECT service_registration_id FROM payments");
    assert.equal(
      payment.rows[0].service_registration_id,
      ids.registrationA,
      "payment inherits the session's service",
    );
  });

  await assert.rejects(
    as({ tenantId: ids.tenantA, userId: ids.ownerA }, (db) =>
      db.query(
        `INSERT INTO payments
           (tenant_id, client_id, appointment_id, billing_month, category, amount, paid_on)
         VALUES ($1,$2,$3,'2026-12-01','copay',5000,current_date)`,
        [ids.tenantA, ids.clientA2, ids.appointmentA],
      ),
    ),
    (error) => error.code === "42501" || error.code === "23514",
    "payment for another child is rejected",
  );

  await assert.rejects(
    as({ tenantId: ids.tenantA, userId: ids.ownerA }, (db) =>
      db.query("UPDATE service_profile_versions SET unit_price = 1 WHERE id = $1", [ids.versionA]),
    ),
    (error) => error.code === "42501",
    "profile versions cannot be edited",
  );

  await assert.rejects(
    as({ tenantId: ids.tenantA, userId: ids.ownerA }, (db) =>
      db.query("DELETE FROM service_profile_versions WHERE id = $1", [ids.versionA]),
    ),
    (error) => error.code === "42501",
    "profile versions cannot be deleted",
  );

  await assert.rejects(
    as({ tenantId: ids.tenantA, userId: ids.ownerA }, (db) =>
      db.query(
        `INSERT INTO service_profile_versions
           (tenant_id, service_type_id, version, effective_from, unit_price, billing_cycle, form_set)
         VALUES ($1,$2,2,'2026-12-01',1,'monthly','x')`,
        [ids.tenantB, ids.svcB],
      ),
    ),
    (error) => error.code === "42501",
    "cross-tenant profile insert is rejected",
  );

  await as({ tenantId: ids.tenantA, userId: ids.managerA }, async (db) => {
    await db.query(
      `INSERT INTO service_profile_versions
         (tenant_id, service_type_id, version, effective_from, unit_price, billing_cycle, form_set)
       VALUES ($1,$2,2,'2026-12-01',46000,'monthly','수정 서식')`,
      [ids.tenantA, ids.svcA],
    );
    assert.equal(
      (await db.query("SELECT id FROM service_profile_versions")).rowCount,
      2,
      "manager adds a new version; old version stays",
    );
  });
} finally {
  await admin.query("DELETE FROM tenants WHERE id = ANY($1)", [[ids.tenantA, ids.tenantB]]);
  await admin.end();
  await pool.end();
}

console.log("Stage 5 profile/voucher/payment/audit DB tests passed");

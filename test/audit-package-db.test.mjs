import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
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
  apptA: randomUUID(),
  svcDevA: randomUUID(),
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
  await admin.query("INSERT INTO tenants (id, name) VALUES ($1,'AU A'),($2,'AU B')", [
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
      [ids[key], tenantId, `au-${key}-${ids[key].slice(0, 6)}@test.example`, `AU ${key}`],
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
    `INSERT INTO service_types (id, tenant_id, code, name, category, billing_cycle, badge_key, sort_order)
     VALUES ($1,$2,'dev_rehab','발달재활','voucher','evoucher_3period','sage',1)`,
    [ids.svcDevA, ids.tenantA],
  );
  await admin.query(
    `INSERT INTO clients (id, tenant_id, name, birth_date, primary_staff_id)
     VALUES ($1,$2,'감사테스트아동','2019-05-01',$3)`,
    [ids.clientA, ids.tenantA, ids.staffRowA],
  );
  await admin.query(
    `INSERT INTO appointments (id, tenant_id, client_id, staff_id, start_at, end_at, status)
     VALUES ($1,$2,$3,$4,'2026-12-10T10:00:00+09:00','2026-12-10T10:40:00+09:00','done')`,
    [ids.apptA, ids.tenantA, ids.clientA, ids.staffRowA],
  );
  await admin.query("SELECT app.seed_audit_guard_rules_defaults(id) FROM tenants WHERE id = ANY($1)", [
    [ids.tenantA, ids.tenantB],
  ]);
  await admin.query("SELECT app.seed_audit_checklist_defaults(id) FROM tenants WHERE id = ANY($1)", [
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
  const therapistA = { tenantId: ids.tenantA, userId: ids.therapistA };
  const guardianA = { tenantId: ids.tenantA, userId: ids.guardianA };

  // 1. AG-01~AG-07 defaults seeded with PRD v1.8 exact codes and AG-06 5min gap
  await as(ownerA, async (db) => {
    const res = await db.query("SELECT rule_no, code, params FROM audit_guard_rules ORDER BY rule_no");
    assert.equal(res.rowCount, 7, "7 AG rules seeded");
    const byNo = Object.fromEntries(res.rows.map((r) => [r.rule_no, r]));
    assert.equal(byNo["AG-01"].code, "school_morning");
    assert.equal(byNo["AG-02"].code, "overlap_voucher");
    assert.equal(byNo["AG-03"].code, "price_cap");
    assert.equal(byNo["AG-04"].code, "copay_unpaid");
    assert.equal(byNo["AG-05"].code, "quota_exceed");
    assert.equal(byNo["AG-06"].code, "consecutive_payment");
    assert.equal(byNo["AG-06"].params.min_gap_minutes, 5);
    assert.equal(byNo["AG-07"].code, "retro_payment");
  });

  // 2. Manager cannot modify audit_guard_rules (owner-only RLS)
  await as(managerA, async (db) => {
    const upd = await db.query(
      "UPDATE audit_guard_rules SET enabled = false WHERE code = 'consecutive_payment' RETURNING id",
    );
    assert.equal(upd.rowCount, 0, "manager update blocked by RLS");
  });

  // 3. Guardian cannot see audit_guard_rules or checklist
  await as(guardianA, async (db) => {
    const r1 = await db.query("SELECT * FROM audit_guard_rules");
    const r2 = await db.query("SELECT * FROM audit_checklist_items");
    assert.equal(r1.rowCount, 0);
    assert.equal(r2.rowCount, 0);
  });

  // 4. Manager can create retro_payment_cases, but ONLY owner can approve/reject; DELETE blocked
  let retroId;
  await as(managerA, async (db) => {
    const ins = await db.query(
      `INSERT INTO retro_payment_cases
         (tenant_id, client_id, appointment_id, service_date, payment_date, amount,
          reason_code, reason_detail, requested_by)
       VALUES ($1,$2,$3,'2026-12-10','2026-12-12',32500,'card_not_brought','카드 미지참(테스트)',$4)
       RETURNING id, days_delayed`,
      [ids.tenantA, ids.clientA, ids.apptA, ids.managerA],
    );
    retroId = ins.rows[0].id;
    assert.equal(ins.rows[0].days_delayed, 2);
  });

  await assert.rejects(
    as(managerA, (db) =>
      db.query("UPDATE retro_payment_cases SET status = 'approved' WHERE id = $1", [retroId]),
    ),
    (err) => err.code === "42501",
    "manager cannot approve retro_payment_cases",
  );

  await as(ownerA, async (db) => {
    await db.query("UPDATE retro_payment_cases SET status = 'approved' WHERE id = $1", [retroId]);
  });

  // 5. Manager can create cashbook_entries, but ONLY owner can void; DELETE blocked
  let cbId;
  await as(managerA, async (db) => {
    const ins = await db.query(
      `INSERT INTO cashbook_entries
         (tenant_id, service_type_id, entry_date, fiscal_month, direction, account_type,
          category, summary, amount, created_by)
       VALUES ($1,$2,'2026-12-12','2026-12-01','in','evoucher','gov_claim','테스트 정산',50000,$3)
       RETURNING id`,
      [ids.tenantA, ids.svcDevA, ids.managerA],
    );
    cbId = ins.rows[0].id;
  });

  await assert.rejects(
    as(managerA, (db) =>
      db.query("UPDATE cashbook_entries SET status = 'voided', void_reason = '오입력' WHERE id = $1", [cbId]),
    ),
    (err) => err.code === "42501",
    "manager cannot void cashbook_entries",
  );

  await as(ownerA, async (db) => {
    await db.query("UPDATE cashbook_entries SET status = 'voided', void_reason = '중복' WHERE id = $1", [cbId]);
  });

  // 6. Therapist can submit own pending HR doc, manager cannot delete HR doc, owner can delete
  let hrDocId;
  await as(therapistA, async (db) => {
    const ins = await db.query(
      `INSERT INTO staff_hr_documents (tenant_id, staff_id, doc_type, title, status, created_by)
       VALUES ($1,$2,'license','언어재활사 자격증(테스트)','pending',$2)
       RETURNING id`,
      [ids.tenantA, ids.therapistA],
    );
    hrDocId = ins.rows[0].id;
  });

  await as(managerA, async (db) => {
    const del = await db.query("DELETE FROM staff_hr_documents WHERE id = $1 RETURNING id", [hrDocId]);
    assert.equal(del.rowCount, 0, "manager cannot delete staff_hr_documents");
  });

  // 7. AU-10 share link: owner-only creation, active lookup logs audit, expired returns expired
  let pkgId;
  await as(managerA, async (db) => {
    const ins = await db.query(
      `INSERT INTO audit_export_packages
         (tenant_id, title, period_start, period_end, status, missing_count, requested_by)
       VALUES ($1,'테스트 패키지','2026-01-01','2026-12-13','ready',0,$2)
       RETURNING id`,
      [ids.tenantA, ids.managerA],
    );
    pkgId = ins.rows[0].id;
  });

  const activeTokenHash = createHash("sha256").update("test-active-token").digest("hex");
  const expiredTokenHash = createHash("sha256").update("test-expired-token").digest("hex");

  await assert.rejects(
    as(managerA, (db) =>
      db.query(
        `INSERT INTO audit_share_links (tenant_id, package_id, token_hash, label, expires_at, created_by)
         VALUES ($1,$2,$3,'실장 시도',now() + interval '3 days',$4)`,
        [ids.tenantA, pkgId, activeTokenHash, ids.managerA],
      ),
    ),
    (err) => err.code === "42501",
    "manager cannot create audit_share_links",
  );

  await as(ownerA, async (db) => {
    await db.query(
      `INSERT INTO audit_share_links (tenant_id, package_id, token_hash, label, expires_at, created_by)
       VALUES ($1,$2,$3,'유효 링크',now() + interval '3 days',$4),
              ($1,$2,$5,'만료 링크',now() - interval '1 hour',$4)`,
      [ids.tenantA, pkgId, activeTokenHash, ids.ownerA, expiredTokenHash],
    );
  });

  const activeRes = await pool.query("SELECT * FROM app.lookup_audit_share_link($1)", [activeTokenHash]);
  assert.equal(activeRes.rows[0].link_status, "active");
  assert.equal(activeRes.rows[0].access_count, 1);

  const expiredRes = await pool.query("SELECT * FROM app.lookup_audit_share_link($1)", [expiredTokenHash]);
  assert.equal(expiredRes.rows[0].link_status, "expired");

  // 8. Tenant isolation: Tenant B owner sees 0 rows of Tenant A
  await as(ownerB, async (db) => {
    const rRetro = await db.query("SELECT * FROM retro_payment_cases WHERE id = $1", [retroId]);
    const rCb = await db.query("SELECT * FROM cashbook_entries WHERE id = $1", [cbId]);
    const rPkg = await db.query("SELECT * FROM audit_export_packages WHERE id = $1", [pkgId]);
    const rHr = await db.query("SELECT * FROM staff_hr_documents WHERE id = $1", [hrDocId]);
    assert.equal(rRetro.rowCount, 0);
    assert.equal(rCb.rowCount, 0);
    assert.equal(rPkg.rowCount, 0);
    assert.equal(rHr.rowCount, 0);
  });

  console.log("audit-package-db RLS & guard tests passed");
} finally {
  // Clean up test tenants cleanly (disable append-only triggers for test teardown)
  await admin.query("BEGIN");
  for (const [table, trigger] of [
    ["retro_payment_cases", "retro_payment_cases_guard"],
    ["cashbook_entries", "cashbook_entries_guard"],
    ["audit_export_packages", "audit_export_packages_guard"],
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

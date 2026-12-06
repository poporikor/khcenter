import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { ADMIN_URL, APP_DB, APP_URL, loadEnv } from "../scripts/env.mjs";

// 보강 회기의 사업 연결·길이 규칙, 치료사·치료실 겹침, 치료사 권한, 테넌트 격리.
loadEnv();
const adminUrl = new URL(ADMIN_URL);
adminUrl.pathname = `/${APP_DB}`;
const admin = new pg.Client({ connectionString: adminUrl.toString() });
const pool = new pg.Pool({ connectionString: APP_URL });

const [tenantA, tenantB] = [randomUUID(), randomUUID()];
const users = {
  manager: { userId: randomUUID(), role: "manager", tenantId: tenantA },
  therapist: { userId: randomUUID(), role: "therapist", tenantId: tenantA },
  therapist2: { userId: randomUUID(), role: "therapist", tenantId: tenantA },
  managerB: { userId: randomUUID(), role: "manager", tenantId: tenantB },
};
const id = Object.fromEntries(
  ["staff1", "staff2", "child1", "child2", "svcA", "svcB", "regA", "regB", "regOther"].map((k) => [k, randomUUID()]),
);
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
const denied = (promise, code, message) => assert.rejects(promise, (e) => e.code === code, message);
const day = (offsetDays, hour, minutes = 40) => {
  const start = new Date(Date.UTC(2031, 0, 6 + offsetDays, hour));
  return [start.toISOString(), new Date(start.getTime() + minutes * 60000).toISOString()];
};
const insert = (who, f) =>
  as(who, async (db) =>
    (
      await db.query(
        `INSERT INTO appointments
           (tenant_id, client_id, staff_id, room, start_at, end_at, kind, status, makeup_for_id, service_registration_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
        [who.tenantId, f.client ?? id.child1, f.staff ?? id.staff1, f.room ?? null, f.start, f.end,
          f.kind ?? "single", f.status ?? "scheduled", f.makeupFor ?? null, f.reg ?? null],
      )
    ).rows[0],
  );

await admin.connect();
try {
  await admin.query("INSERT INTO tenants (id, name) VALUES ($1,'일정 A'),($2,'일정 B')", [tenantA, tenantB]);
  for (const [key, who] of Object.entries(users)) {
    await admin.query("INSERT INTO users (id, tenant_id, email, name, password_hash) VALUES ($1,$2,$3,$4,'x')", [
      who.userId, who.tenantId, `sched-${who.userId}@test.example`, `계정 ${key}`,
    ]);
    await admin.query("INSERT INTO tenant_members (tenant_id, user_id, role, status) VALUES ($1,$2,$3,'active')", [
      who.tenantId, who.userId, who.role,
    ]);
  }
  await admin.query("INSERT INTO staff (id, tenant_id, user_id) VALUES ($1,$3,$4),($2,$3,$5)", [
    id.staff1, id.staff2, tenantA, users.therapist.userId, users.therapist2.userId,
  ]);
  await admin.query(
    "INSERT INTO clients (id, tenant_id, name, birth_date, primary_staff_id) VALUES ($1,$3,'일정 아동1','2020-01-01',$4),($2,$3,'일정 아동2','2020-01-02',$4)",
    [id.child1, id.child2, tenantA, id.staff1],
  );
  await admin.query(
    `INSERT INTO service_types (id, tenant_id, code, name, category, billing_cycle) VALUES
     ($1,$3,'sched_a','사업 A','voucher','evoucher_3period'), ($2,$3,'sched_b','사업 B','private','immediate')`,
    [id.svcA, id.svcB, tenantA],
  );
  await admin.query(
    `INSERT INTO client_service_registrations (id, tenant_id, client_id, service_type_id) VALUES
     ($1,$4,$5,$6), ($2,$4,$5,$7), ($3,$4,$8,$6)`,
    [id.regA, id.regB, id.regOther, tenantA, id.child1, id.svcA, id.svcB, id.child2],
  );

  const [s1, e1] = day(0, 1);
  const source = await insert(users.manager, { start: s1, end: e1, status: "no_show", kind: "regular", reg: id.regA, room: "R1" });
  assert.equal(source.service_registration_id, id.regA);

  // 보강은 원회기의 사업을 물려받는다. 호출자가 다른 값을 보내도 덮어쓴다.
  const [s2, e2] = day(3, 1);
  const makeup = await insert(users.manager, { start: s2, end: e2, kind: "makeup", makeupFor: source.id, reg: id.regB });
  assert.equal(makeup.service_registration_id, id.regA, "makeup inherits the missed session service");

  // 길이·아동이 다르면 거부.
  const [s3, e3] = day(4, 1, 60);
  await denied(insert(users.manager, { start: s3, end: e3, kind: "makeup", makeupFor: source.id }), "23514", "makeup keeps the length");
  const [s4, e4] = day(4, 3);
  await denied(insert(users.manager, { start: s4, end: e4, kind: "makeup", makeupFor: source.id, client: id.child2 }), "23514", "makeup keeps the child");
  // 다른 아동의 등록은 연결할 수 없다.
  await denied(insert(users.manager, { start: s4, end: e4, reg: id.regOther }), "23514", "registration must belong to the child");
  // 보강 한 건만.
  await denied(insert(users.manager, { start: s4, end: e4, kind: "makeup", makeupFor: source.id }), "23505", "one makeup per source");

  // 치료사·치료실 겹침은 그대로 차단 (취소 회기는 자리를 비운다).
  const [s5, e5] = day(5, 1);
  const first = await insert(users.manager, { start: s5, end: e5, staff: id.staff1, room: "R2" });
  await denied(insert(users.manager, { start: s5, end: e5, staff: id.staff1, client: id.child2 }), "23P01", "therapist overlap");
  await denied(insert(users.manager, { start: s5, end: e5, staff: id.staff2, room: "R2", client: id.child2 }), "23P01", "room overlap");
  await as(users.manager, (db) => db.query("UPDATE appointments SET status='canceled' WHERE id=$1", [first.id]));
  await insert(users.manager, { start: s5, end: e5, staff: id.staff1, client: id.child2 });

  // 치료사는 출결만: 사업 연결을 바꿀 수 없다.
  await as(users.therapist, async (db) => {
    await db.query("UPDATE appointments SET status='done' WHERE id=$1", [makeup.id]);
  });
  await denied(
    as(users.therapist, (db) =>
      db.query("UPDATE appointments SET service_registration_id=$2 WHERE id=$1", [source.id, id.regB]),
    ),
    "42501",
    "therapist cannot relink the service",
  );
  // 보강은 어떤 값을 보내도 원회기 연결로 되돌아온다.
  await as(users.manager, (db) =>
    db.query("UPDATE appointments SET service_registration_id=$2 WHERE id=$1", [makeup.id, id.regB]),
  );
  assert.equal(
    (await admin.query("SELECT service_registration_id FROM appointments WHERE id=$1", [makeup.id])).rows[0].service_registration_id,
    id.regA,
    "makeup link follows the source",
  );

  // 다른 테넌트는 보지도 만들지도 못한다.
  assert.equal(await as(users.managerB, async (db) => (await db.query("SELECT 1 FROM appointments")).rowCount), 0);
  await assert.rejects(
    insert(users.managerB, { start: s4, end: e4, client: id.child1, staff: id.staff1 }),
    (e) => ["23503", "42501"].includes(e.code),
    "cross-tenant child",
  );
} finally {
  await admin.query("DELETE FROM tenants WHERE id = ANY($1)", [[tenantA, tenantB]]);
  await admin.end();
  await pool.end();
}

console.log("Schedule makeup inheritance + overlap + RLS tests passed");

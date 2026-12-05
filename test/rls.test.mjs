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
  therapistA1: randomUUID(),
  therapistA2: randomUUID(),
  guardianA: randomUUID(),
  guardianOther: randomUUID(),
};
const entity = Object.fromEntries(
  ["staffA1", "staffA2", "staffB", "clientA1", "clientA2", "clientB", "guardianA", "guardianOther", "apptA1", "apptA1Draft", "apptA2", "apptB", "noteA1", "noteA1Draft", "noteA2", "noteB"].map(
    (key) => [key, randomUUID()],
  ),
);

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

const selectIds = (result) => result.rows.map((row) => row.id).sort();

await admin.connect();
try {
  await admin.query("BEGIN");
  await admin.query("INSERT INTO tenants (id, name) VALUES ($1,'RLS A'),($2,'RLS B')", [ids.tenantA, ids.tenantB]);
  for (const [key, role, tenantId] of [
    ["ownerA", "owner", ids.tenantA],
    ["ownerB", "owner", ids.tenantB],
    ["therapistA1", "therapist", ids.tenantA],
    ["therapistA2", "therapist", ids.tenantA],
    ["guardianA", "guardian", ids.tenantA],
    ["guardianOther", "guardian", ids.tenantA],
  ]) {
    await admin.query(
      "INSERT INTO users (id, tenant_id, email, name, password_hash, role) VALUES ($1,$2,$3,$4,'x',$5)",
      [ids[key], tenantId, `rls-${key}-${key}@test.example`, `RLS ${key}`, role],
    );
  }
  await admin.query("INSERT INTO staff (id, tenant_id, user_id) VALUES ($1,$4,$5),($2,$4,$6),($3,$7,$8)", [
    entity.staffA1, entity.staffA2, entity.staffB, ids.tenantA, ids.therapistA1, ids.therapistA2, ids.tenantB, ids.ownerB,
  ]);
  await admin.query("INSERT INTO guardians (id, tenant_id, user_id, name) VALUES ($1,$3,$4,'RLS Guardian A'),($2,$3,NULL,'RLS Guardian other')", [
    entity.guardianA, entity.guardianOther, ids.tenantA, ids.guardianA,
  ]);
  await admin.query(
    `INSERT INTO clients (id, tenant_id, name, birth_date, primary_staff_id) VALUES
     ($1,$4,'RLS Child A1','2019-01-01',$6),
     ($2,$4,'RLS Child A2','2019-01-02',$7),
     ($3,$5,'RLS Child B','2019-01-03',$8)`,
    [entity.clientA1, entity.clientA2, entity.clientB, ids.tenantA, ids.tenantB, entity.staffA1, entity.staffA2, entity.staffB],
  );
  await admin.query(
    `INSERT INTO client_guardians (tenant_id, client_id, guardian_id, role, can_view_report) VALUES
     ($1,$2,$3,'mother',true), ($1,$4,$3,'mother',false), ($1,$5,$6,'mother',true)`,
    [ids.tenantA, entity.clientA1, entity.guardianA, entity.clientA2, entity.clientA2, entity.guardianOther],
  );
  await admin.query(
    `INSERT INTO appointments (id, tenant_id, client_id, staff_id, start_at, end_at, status) VALUES
     ($1,$5,$7,$10,now()-interval '2 hours',now()-interval '1 hour','done'),
     ($2,$5,$7,$10,now()-interval '1 day',now()-interval '23 hours','done'),
     ($3,$5,$8,$11,now()-interval '2 hours',now()-interval '1 hour','done'),
     ($4,$6,$9,$12,now()-interval '2 hours',now()-interval '1 hour','done')`,
    [entity.apptA1, entity.apptA1Draft, entity.apptA2, entity.apptB, ids.tenantA, ids.tenantB, entity.clientA1, entity.clientA2, entity.clientB, entity.staffA1, entity.staffA2, entity.staffB],
  );
  for (const [key, apptKey, status] of [
    ["noteA1", "apptA1", "approved"],
    ["noteA1Draft", "apptA1Draft", "draft"],
    ["noteA2", "apptA2", "approved"],
    ["noteB", "apptB", "approved"],
  ]) {
    await admin.query(
      "INSERT INTO session_notes (id, tenant_id, appointment_id, content, status, approved_by, approved_at, created_by, updated_by) VALUES ($1,$2,$3,$4,$5,$6,now(),$6,$6)",
      [entity[key], key === "noteB" ? ids.tenantB : ids.tenantA, entity[apptKey], `note ${key}`, status, key === "noteB" ? ids.ownerB : ids.ownerA],
    );
  }
  await admin.query("COMMIT");
} catch (error) {
  await admin.query("ROLLBACK");
  throw error;
}

const identities = {
  ownerA: { tenantId: ids.tenantA, userId: ids.ownerA, role: "owner" },
  ownerB: { tenantId: ids.tenantB, userId: ids.ownerB, role: "owner" },
  therapistA1: { tenantId: ids.tenantA, userId: ids.therapistA1, role: "therapist" },
  guardianA: { tenantId: ids.tenantA, userId: ids.guardianA, role: "guardian" },
};

try {
  await as(identities.ownerA, async (db) => {
    const clients = await db.query("SELECT id FROM clients WHERE name LIKE 'RLS Child%'");
    assert.deepEqual(selectIds(clients), [entity.clientA1, entity.clientA2].sort(), "owner A sees only tenant A clients");

    const other = await db.query("SELECT id FROM clients WHERE id = $1", [entity.clientB]);
    assert.equal(other.rowCount, 0, "tenant A token cannot read tenant B client");

    const appts = await db.query("SELECT id FROM appointments");
    assert.equal(appts.rowCount, 3, "owner A sees only tenant A appointments");

    assert.equal((await db.query("SELECT id FROM notification_outbox")).rowCount, 0);
    await db.query(
      "INSERT INTO notification_outbox (tenant_id, channel, category, dedupe_key) VALUES ($1,'push','test','rls-a')",
      [ids.tenantA],
    );
  });

  await assert.rejects(
    as(identities.ownerA, (db) =>
      db.query(
        "INSERT INTO notification_outbox (tenant_id, channel, category, dedupe_key) VALUES ($1,'push','test','rls-cross')",
        [ids.tenantB],
      ),
    ),
    (error) => error.code === "42501",
    "cross-tenant insert is rejected by WITH CHECK",
  );

  await as(identities.therapistA1, async (db) => {
    assert.deepEqual(selectIds(await db.query("SELECT id FROM clients WHERE name LIKE 'RLS Child%'")), [entity.clientA1], "therapist sees own client");
    assert.deepEqual(selectIds(await db.query("SELECT id FROM appointments")), [entity.apptA1, entity.apptA1Draft].sort(), "therapist sees own appointments");
    assert.equal((await db.query("SELECT id FROM session_notes")).rowCount, 2, "therapist sees own notes");
    assert.equal((await db.query("SELECT id FROM clients WHERE id = $1", [entity.clientA2])).rowCount, 0, "therapist cannot read another therapist's client");
  });

  await as(identities.guardianA, async (db) => {
    assert.deepEqual(selectIds(await db.query("SELECT id FROM clients WHERE name LIKE 'RLS Child%'")), [entity.clientA1], "guardian sees only linked, report-visible client");
    assert.deepEqual(selectIds(await db.query("SELECT id FROM appointments")), [entity.apptA1, entity.apptA1Draft].sort(), "guardian sees linked client's appointments");
    assert.deepEqual(selectIds(await db.query("SELECT id FROM session_notes")), [entity.noteA1], "guardian sees approved notes only");
    assert.equal((await db.query("SELECT id FROM clients WHERE id = $1", [entity.clientB])).rowCount, 0, "guardian cannot read tenant B client");
    assert.equal((await db.query("SELECT id FROM users")).rowCount, 1, "guardian sees only own user row");
  });

  await as(identities.ownerB, async (db) => {
    assert.deepEqual(selectIds(await db.query("SELECT id FROM clients WHERE name LIKE 'RLS Child%'")), [entity.clientB], "tenant B sees only tenant B");
  });

  await as(identities.ownerA, async (db) => {
    await db.query("UPDATE session_notes SET content = 'note A1 revised', updated_by = $1 WHERE id = $2", [ids.ownerA, entity.noteA1]);
    const note = await db.query("SELECT version FROM session_notes WHERE id = $1", [entity.noteA1]);
    assert.equal(note.rows[0].version, 2, "note update bumps version");
    const revisions = await db.query("SELECT version, content FROM session_note_revisions WHERE session_note_id = $1", [entity.noteA1]);
    assert.deepEqual(revisions.rows, [{ version: 1, content: "note noteA1" }], "old note version is preserved");
  });

  const login = await pool.query("SELECT name FROM auth_lookup_user($1)", ["owner@khcenter.test"]);
  assert.equal(login.rowCount, 1, "auth lookup returns seeded user");
} finally {
  await admin.query("DELETE FROM tenants WHERE id = ANY($1)", [[ids.tenantA, ids.tenantB]]);
  await admin.end();
  await pool.end();
}

console.log("RLS + note version regression tests passed");

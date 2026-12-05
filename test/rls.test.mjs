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
  therapistA1: randomUUID(),
  therapistA2: randomUUID(),
  guardianA: randomUUID(),
  guardianOther: randomUUID(),
};
const entity = Object.fromEntries(
  ["staffA1", "staffA2", "staffB", "clientA1", "clientA2", "clientB", "guardianA", "guardianOther", "apptA1", "apptA1Draft", "apptA1Review", "apptA2", "apptB", "apptExtra", "noteA1", "noteA1Draft", "noteA1Review", "noteA2", "noteB"].map(
    (key) => [key, randomUUID()],
  ),
);

const content = (goal) => ({
  domain: "표현언어",
  goal,
  activity: "그림카드 분류",
  child_response: "스스로 3회 시도",
  evaluation: "3회 중 2회 성공",
  next_plan: "다음 회기 반복",
});

const emptyContent = {
  domain: "",
  goal: "",
  activity: "",
  child_response: "",
  evaluation: "",
  next_plan: "",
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

const selectIds = (result) => result.rows.map((row) => row.id).sort();

await admin.connect();
try {
  await admin.query("BEGIN");
  await admin.query("INSERT INTO tenants (id, name) VALUES ($1,'RLS A'),($2,'RLS B')", [ids.tenantA, ids.tenantB]);
  for (const [key, role, tenantId] of [
    ["ownerA", "owner", ids.tenantA],
    ["ownerB", "owner", ids.tenantB],
    ["managerA", "manager", ids.tenantA],
    ["therapistA1", "therapist", ids.tenantA],
    ["therapistA2", "therapist", ids.tenantA],
    ["guardianA", "guardian", ids.tenantA],
    ["guardianOther", "guardian", ids.tenantA],
  ]) {
    await admin.query(
      "INSERT INTO users (id, tenant_id, email, name, password_hash) VALUES ($1,$2,$3,$4,'x')",
      [ids[key], tenantId, `rls-${key}-${key}@test.example`, `RLS ${key}`],
    );
    await admin.query(
      "INSERT INTO tenant_members (tenant_id, user_id, role, status) VALUES ($1,$2,$3,'active')",
      [tenantId, ids[key], role],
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
     ($14,$5,$7,$10,now()-interval '3 hours',now()-interval '2 hours 30 minutes','done'),
     ($3,$5,$8,$11,now()-interval '2 hours',now()-interval '1 hour','done'),
     ($4,$6,$9,$12,now()-interval '2 hours',now()-interval '1 hour','done'),
     ($13,$5,$7,$10,now()+interval '1 day',now()+interval '1 day 40 minutes','scheduled')`,
    [entity.apptA1, entity.apptA1Draft, entity.apptA2, entity.apptB, ids.tenantA, ids.tenantB, entity.clientA1, entity.clientA2, entity.clientB, entity.staffA1, entity.staffA2, entity.staffB, entity.apptExtra, entity.apptA1Review],
  );
  for (const [key, apptKey, status] of [
    ["noteA1", "apptA1", "approved"],
    ["noteA1Draft", "apptA1Draft", "draft"],
    ["noteA1Review", "apptA1Review", "review"],
    ["noteA2", "apptA2", "approved"],
    ["noteB", "apptB", "approved"],
  ]) {
    await admin.query(
      "INSERT INTO session_notes (id, tenant_id, appointment_id, content, status, approved_by, approved_at, created_by, updated_by) VALUES ($1,$2,$3,$4::jsonb,$5,$6,now(),$6,$6)",
      [
        entity[key],
        key === "noteB" ? ids.tenantB : ids.tenantA,
        entity[apptKey],
        JSON.stringify(content(`note ${key}`)),
        status,
        key === "noteB" ? ids.ownerB : ids.ownerA,
      ],
    );
  }
  await admin.query("COMMIT");
} catch (error) {
  await admin.query("ROLLBACK");
  throw error;
}

const identities = {
  ownerA: { tenantId: ids.tenantA, userId: ids.ownerA },
  ownerB: { tenantId: ids.tenantB, userId: ids.ownerB },
  managerA: { tenantId: ids.tenantA, userId: ids.managerA },
  therapistA1: { tenantId: ids.tenantA, userId: ids.therapistA1 },
  guardianA: { tenantId: ids.tenantA, userId: ids.guardianA },
};

try {
  const roleColumn = await admin.query(
    "SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='users' AND column_name='role'",
  );
  assert.equal(roleColumn.rowCount, 0, "users.role is removed; tenant_members is the role source");

  await as(identities.ownerA, async (db) => {
    const clients = await db.query("SELECT id FROM clients WHERE name LIKE 'RLS Child%'");
    assert.deepEqual(selectIds(clients), [entity.clientA1, entity.clientA2].sort(), "owner A sees only tenant A clients");

    const other = await db.query("SELECT id FROM clients WHERE id = $1", [entity.clientB]);
    assert.equal(other.rowCount, 0, "tenant A token cannot read tenant B client");

    const appts = await db.query("SELECT id FROM appointments");
    assert.equal(appts.rowCount, 5, "owner A sees only tenant A appointments");

    assert.equal((await db.query("SELECT id FROM tenant_members")).rowCount, 6, "owner A sees tenant A members");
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
    assert.deepEqual(selectIds(await db.query("SELECT id FROM appointments")), [entity.apptA1, entity.apptA1Draft, entity.apptA1Review, entity.apptExtra].sort(), "therapist sees own appointments");
    assert.equal((await db.query("SELECT id FROM session_notes")).rowCount, 3, "therapist sees own notes");
    assert.equal((await db.query("SELECT id FROM clients WHERE id = $1", [entity.clientA2])).rowCount, 0, "therapist cannot read another therapist's client");

    const status = await db.query(
      "UPDATE appointments SET status = 'done' WHERE id = $1",
      [entity.apptExtra],
    );
    assert.equal(status.rowCount, 1, "therapist can record attendance on own appointment");
    assert.equal(
      (
        await db.query("UPDATE appointments SET status = 'done' WHERE id = $1", [
          entity.apptA2,
        ])
      ).rowCount,
      0,
      "therapist cannot record attendance on another therapist's appointment",
    );
  });

  await assert.rejects(
    as(identities.therapistA1, (db) =>
      db.query("UPDATE appointments SET start_at = start_at + interval '1 hour' WHERE id = $1", [
        entity.apptExtra,
      ]),
    ),
    (error) => error.code === "42501",
    "therapist cannot move an appointment",
  );

  await as(identities.guardianA, async (db) => {
    // A forged session claim must not change the role; RLS reads tenant_members.
    await db.query("SELECT set_config('app.role', 'owner', true)");
    assert.deepEqual(selectIds(await db.query("SELECT id FROM clients WHERE name LIKE 'RLS Child%'")), [entity.clientA1], "guardian sees only linked, report-visible client");
    assert.deepEqual(selectIds(await db.query("SELECT id FROM appointments")), [entity.apptA1, entity.apptA1Draft, entity.apptA1Review, entity.apptExtra].sort(), "guardian sees linked client's appointments");
    assert.deepEqual(selectIds(await db.query("SELECT id FROM session_notes")), [entity.noteA1], "guardian sees approved notes only");
    assert.equal((await db.query("SELECT id FROM session_notes WHERE id = $1", [entity.noteA1Review])).rowCount, 0, "guardian cannot read review note");
    assert.equal((await db.query("SELECT id FROM session_notes WHERE id = $1", [entity.noteA1Draft])).rowCount, 0, "guardian cannot read draft note");
    assert.equal(
      (
        await db.query("UPDATE session_notes SET status = 'approved' WHERE id = $1", [
          entity.noteA1Draft,
        ])
      ).rowCount,
      0,
      "guardian cannot approve a draft note",
    );
    assert.equal((await db.query("SELECT id FROM clients WHERE id = $1", [entity.clientB])).rowCount, 0, "guardian cannot read tenant B client");
    assert.equal((await db.query("SELECT id FROM users")).rowCount, 1, "guardian sees only own user row");
    assert.equal((await db.query("SELECT id FROM tenant_members")).rowCount, 1, "guardian sees only own membership");
    assert.equal(
      (
        await db.query("UPDATE appointments SET status = 'done' WHERE id = $1", [
          entity.apptA1,
        ])
      ).rowCount,
      0,
      "guardian cannot change attendance",
    );
  });

  await as(identities.ownerB, async (db) => {
    assert.deepEqual(selectIds(await db.query("SELECT id FROM clients WHERE name LIKE 'RLS Child%'")), [entity.clientB], "tenant B sees only tenant B");
    assert.equal((await db.query("SELECT id FROM tenant_members")).rowCount, 1, "tenant B sees only tenant B members");
  });

  await assert.rejects(
    as(identities.ownerA, (db) =>
      db.query(
        `INSERT INTO appointments (tenant_id, client_id, staff_id, start_at, end_at, status)
         VALUES ($1, $2, $3, now() + interval '1 day', now() + interval '1 day 20 minutes', 'scheduled')`,
        [ids.tenantA, entity.clientA1, entity.staffA1],
      ),
    ),
    (error) => error.code === "23P01",
    "server/DB rejects overlapping therapist slots",
  );

  await assert.rejects(
    as(identities.ownerA, (db) =>
      db.query(
        `INSERT INTO appointments (tenant_id, client_id, staff_id, start_at, end_at, status)
         VALUES ($1, $2, $3, now(), now() + interval '30 minutes', 'scheduled')`,
        [ids.tenantB, entity.clientB, entity.staffB],
      ),
    ),
    (error) => error.code === "42501",
    "cross-tenant appointment insert is rejected",
  );

  await as(identities.ownerA, async (db) => {
    const inserted = await db.query(
      `INSERT INTO appointments (tenant_id, client_id, staff_id, room, start_at, end_at, status)
       VALUES ($1, $2, $3, 'RLS Room X', now() + interval '3 days', now() + interval '3 days 40 minutes', 'scheduled')
       RETURNING id`,
      [ids.tenantA, entity.clientA2, entity.staffA2],
    );
    assert.equal(inserted.rowCount, 1, "owner can book a free room slot");
  });

  await assert.rejects(
    as(identities.ownerA, (db) =>
      db.query(
        `INSERT INTO appointments (tenant_id, client_id, staff_id, room, start_at, end_at, status)
         VALUES ($1, $2, $3, 'RLS Room X', now() + interval '3 days 20 minutes', now() + interval '3 days 50 minutes', 'scheduled')`,
        [ids.tenantA, entity.clientA1, entity.staffA1],
      ),
    ),
    (error) => error.code === "23P01",
    "server/DB rejects overlapping room slots",
  );

  await as(identities.ownerA, async (db) => {
    const canceled = await db.query(
      `INSERT INTO appointments (tenant_id, client_id, staff_id, room, start_at, end_at, status)
       VALUES ($1, $2, $3, 'RLS Room X', now() + interval '3 days 20 minutes', now() + interval '3 days 50 minutes', 'canceled')`,
      [ids.tenantA, entity.clientA1, entity.staffA1],
    );
    assert.equal(canceled.rowCount, 1, "cancelled sessions do not hold a slot");
  });

  await as(identities.managerA, async (db) => {
    const inserted = await db.query(
      "INSERT INTO clients (tenant_id, name, birth_date) VALUES ($1,'Manager Child','2020-01-01') RETURNING id",
      [ids.tenantA],
    );
    assert.equal(inserted.rowCount, 1, "manager can register a client");
    const updated = await db.query("UPDATE clients SET name = 'Manager Child 2' WHERE id = $1", [
      inserted.rows[0].id,
    ]);
    assert.equal(updated.rowCount, 1, "manager can update a client");
  });

  await as(identities.ownerA, async (db) => {
    const guardian = await db.query(
      "INSERT INTO guardians (tenant_id, name, relation) VALUES ($1,'Owner New Guardian','other') RETURNING id",
      [ids.tenantA],
    );
    assert.equal(guardian.rowCount, 1, "owner can register a guardian");
    const link = await db.query(
      "INSERT INTO client_guardians (tenant_id, client_id, guardian_id, role, is_legal_rep) VALUES ($1,$2,$3,'mother',true)",
      [ids.tenantA, entity.clientA1, guardian.rows[0].id],
    );
    assert.equal(link.rowCount, 1, "owner can link a guardian to a client");
  });

  for (const [identity, label] of [
    [identities.therapistA1, "therapist"],
    [identities.guardianA, "guardian"],
  ]) {
    await assert.rejects(
      as(identity, (db) =>
        db.query(
          "INSERT INTO clients (tenant_id, name, birth_date) VALUES ($1,'Blocked Child','2020-01-01')",
          [ids.tenantA],
        ),
      ),
      (error) => error.code === "42501",
      `${label} cannot insert clients`,
    );
    await assert.rejects(
      as(identity, (db) =>
        db.query("INSERT INTO guardians (tenant_id, name, relation) VALUES ($1,'Blocked Guardian','other')", [
          ids.tenantA,
        ]),
      ),
      (error) => error.code === "42501",
      `${label} cannot insert guardians`,
    );
    await assert.rejects(
      as(identity, (db) =>
        db.query(
          "INSERT INTO client_guardians (tenant_id, client_id, guardian_id, role) VALUES ($1,$2,$3,'mother')",
          [ids.tenantA, entity.clientA1, entity.guardianOther],
        ),
      ),
      (error) => error.code === "42501",
      `${label} cannot insert client_guardians`,
    );

    await as(identity, async (db) => {
      assert.equal(
        (await db.query("UPDATE clients SET name = 'Changed' WHERE id = $1", [entity.clientA1])).rowCount,
        0,
        `${label} cannot update clients`,
      );
      assert.equal(
        (
          await db.query("UPDATE guardians SET name = 'Changed' WHERE id = $1", [entity.guardianA])
        ).rowCount,
        0,
        `${label} cannot update guardians`,
      );
      assert.equal(
        (
          await db.query("UPDATE client_guardians SET is_legal_rep = false WHERE client_id = $1", [
            entity.clientA1,
          ])
        ).rowCount,
        0,
        `${label} cannot update client_guardians`,
      );
    });
  }

  await as(identities.ownerA, async (db) => {
    await db.query("UPDATE session_notes SET content = $1::jsonb, updated_by = $2 WHERE id = $3", [
      JSON.stringify(content("note A1 revised")),
      ids.ownerA,
      entity.noteA1,
    ]);
    const note = await db.query("SELECT version, content FROM session_notes WHERE id = $1", [entity.noteA1]);
    assert.equal(note.rows[0].version, 2, "note update bumps version");
    assert.deepEqual(note.rows[0].content, content("note A1 revised"), "note body is jsonb");
    const revisions = await db.query("SELECT version, content FROM session_note_revisions WHERE session_note_id = $1", [entity.noteA1]);
    assert.deepEqual(revisions.rows, [{ version: 1, content: content("note noteA1") }], "old six-field note version is preserved");
  });

  await assert.rejects(
    as(identities.ownerA, (db) =>
      db.query(
        "INSERT INTO session_notes (tenant_id, appointment_id, content, status, created_by, updated_by) VALUES ($1,$2,$3::jsonb,'approved',$4,$4)",
        [ids.tenantA, entity.apptExtra, JSON.stringify({ ...emptyContent, next_plan: undefined }), ids.ownerA],
      ),
    ),
    (error) => error.code === "23514",
    "approved note requires all six jsonb keys",
  );

  await as(identities.ownerA, async (db) => {
    await db.query(
      "INSERT INTO session_notes (tenant_id, appointment_id, content, status, created_by, updated_by) VALUES ($1,$2,$3::jsonb,'draft',$4,$4)",
      [ids.tenantA, entity.apptExtra, JSON.stringify(emptyContent), ids.ownerA],
    );
    await db.query("UPDATE session_notes SET status = 'review', updated_by = $1 WHERE appointment_id = $2", [
      ids.ownerA,
      entity.apptExtra,
    ]);
    const review = await db.query("SELECT status FROM session_notes WHERE appointment_id = $1", [entity.apptExtra]);
    assert.equal(review.rows[0].status, "review", "draft can move to review");
  });

  const login = await pool.query("SELECT name, role FROM auth_lookup_user($1)", ["rls-ownerA-ownerA@test.example"]);
  assert.equal(login.rowCount, 1, "auth lookup returns a member user");
  assert.equal(login.rows[0].role, "owner", "login role comes from tenant_members");
} finally {
  await admin.query("DELETE FROM tenants WHERE id = ANY($1)", [[ids.tenantA, ids.tenantB]]);
  await admin.end();
  await pool.end();
}

console.log("RLS + note jsonb/version + tenant_members regression tests passed");

import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import pg from "pg";
import { ADMIN_URL, APP_URL, loadEnv } from "../scripts/env.mjs";

loadEnv();

const VALID_PNG_BUFFER = Buffer.from(
  "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c63000100000500010d0a2db40000000049454e44ae426082",
  "hex",
);
const VALID_PNG_DATA_URL = `data:image/png;base64,${VALID_PNG_BUFFER.toString("base64")}`;
const VALID_PNG_SHA = createHash("sha256").update(VALID_PNG_BUFFER).digest("hex");
const CONTENT_SHA_G = createHash("sha256").update("form11-guardian-test").digest("hex");
const CONTENT_SHA_P = createHash("sha256").update("form11-provider-test").digest("hex");

const ids = {
  tenantA: randomUUID(),
  ownerA: randomUUID(),
  therapist1User: randomUUID(),
  therapist2User: randomUUID(),
  staff1: randomUUID(),
  staff2: randomUUID(),
  clientA: randomUUID(),
  serviceTypeA: randomUUID(),
  regA: randomUUID(),
  appt1: randomUUID(),
  appt2: randomUUID(),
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
  await admin.query("INSERT INTO tenants (id, name) VALUES ($1, '서식11 테스트기관')", [ids.tenantA]);
  for (const [key, role] of [
    ["ownerA", "owner"],
    ["therapist1User", "therapist"],
    ["therapist2User", "therapist"],
  ]) {
    await admin.query(
      "INSERT INTO users (id, tenant_id, email, name, password_hash, role) VALUES ($1,$2,$3,$4,'x',$5)",
      [ids[key], ids.tenantA, `f11-${key}-${ids[key].slice(0, 6)}@test.example`, `F11 ${key}`, role],
    );
    await admin.query(
      "INSERT INTO tenant_members (tenant_id, user_id, role, status) VALUES ($1,$2,$3,'active')",
      [ids.tenantA, ids[key], role],
    );
  }

  // staff1 has birth_date set; staff2 has NULL birth_date (optional)
  await admin.query(
    "INSERT INTO staff (id, tenant_id, user_id, birth_date) VALUES ($1,$2,$3,'1990-04-12'), ($4,$2,$5,NULL)",
    [ids.staff1, ids.tenantA, ids.therapist1User, ids.staff2, ids.therapist2User],
  );

  await admin.query(
    `INSERT INTO org_profile (tenant_id, org_name, address, designated_municipality, checklist_template_code, updated_by)
     VALUES ($1, '제주동적기관명', '제주특별자치도 제주시 연동 1', '제주특별자치도 제주시', 'jeju_2026', $2)`,
    [ids.tenantA, ids.ownerA],
  );

  await admin.query(
    `INSERT INTO service_types (id, tenant_id, code, name, category, billing_cycle, badge_key, sort_order)
     VALUES ($1,$2,'dev_rehab','발달재활서비스','voucher','evoucher_3period','sage',1)`,
    [ids.serviceTypeA, ids.tenantA],
  );
  await admin.query(
    `INSERT INTO clients (id, tenant_id, name, birth_date, primary_staff_id)
     VALUES ($1,$2,'서식아동','2019-06-15',$3)`,
    [ids.clientA, ids.tenantA, ids.staff1],
  );
  await admin.query(
    `INSERT INTO client_service_registrations (id, tenant_id, client_id, service_type_id)
     VALUES ($1,$2,$3,$4)`,
    [ids.regA, ids.tenantA, ids.clientA, ids.serviceTypeA],
  );

  // appt1: linked service + room + both signatures
  // appt2: NULL service_registration_id + NULL room + NULL staff.birth_date + missing guardian signature
  await admin.query(
    `INSERT INTO appointments (id, tenant_id, client_id, staff_id, service_registration_id, room, start_at, end_at, status)
     VALUES
       ($1,$2,$3,$4,$5,'언어치료실 2','2026-12-05T10:00:00+09:00','2026-12-05T10:40:00+09:00','done'),
       ($6,$2,$3,$7,NULL,NULL,'2026-12-12T11:00:00+09:00','2026-12-12T11:50:00+09:00','done')`,
    [ids.appt1, ids.tenantA, ids.clientA, ids.staff1, ids.regA, ids.appt2, ids.staff2],
  );
  await admin.query("COMMIT");
} catch (error) {
  await admin.query("ROLLBACK");
  throw error;
}

try {
  const ownerA = { tenantId: ids.tenantA, userId: ids.ownerA };

  // 1. staff.birth_date range check constraint rejects out-of-range dates
  await assert.rejects(
    as(ownerA, (db) =>
      db.query("UPDATE staff SET birth_date = '1850-01-01' WHERE id = $1", [ids.staff2]),
    ),
    (err) => err.code === "23514",
    "staff.birth_date rejects dates before 1900-01-01",
  );

  // 2. Insert dual signatures on appt1 and provider-only signature on appt2
  await as(ownerA, async (db) => {
    await db.query(
      `INSERT INTO session_signatures (
         tenant_id, appointment_id, client_id, signer_kind, signer_role, signer_name,
         method, signature_data_url, signature_sha256, content_sha256, doc_version
       ) VALUES
         ($1,$2,$3,'guardian','owner','김보호','in_person',$4,$5,$6,'11ho-session-v1'),
         ($1,$2,$3,'provider','owner','이치료','provider_login',$4,$5,$7,'11ho-session-v1'),
         ($1,$8,$3,'provider','owner','박치료','provider_login',$4,$5,$7,'11ho-session-v1')`,
      [
        ids.tenantA,
        ids.appt1,
        ids.clientA,
        VALID_PNG_DATA_URL,
        VALID_PNG_SHA,
        CONTENT_SHA_G,
        CONTENT_SHA_P,
        ids.appt2,
      ],
    );
  });

  // 3. Verify extended Form 11 + audit CSV SQL join works with NULL service/room/birth_date safely
  await as(ownerA, async (db) => {
    const res = await db.query(
      `SELECT
         a.id,
         coalesce(st.name, '미배정') AS service_name,
         to_char(c.birth_date, 'YYYY-MM-DD') AS client_birth_date,
         to_char(stf.birth_date, 'YYYY-MM-DD') AS therapist_birth_date,
         to_char(a.start_at AT TIME ZONE 'Asia/Seoul', 'HH24:MI') AS start_time,
         to_char(a.end_at AT TIME ZONE 'Asia/Seoul', 'HH24:MI') AS end_time,
         greatest(0, round(extract(epoch FROM (a.end_at - a.start_at)) / 60.0))::int AS duration_minutes,
         a.room,
         gsig.content_sha256 AS guardian_sha,
         psig.content_sha256 AS provider_sha
       FROM appointments a
       JOIN clients c ON c.id = a.client_id AND c.tenant_id = a.tenant_id
       LEFT JOIN staff stf ON stf.id = a.staff_id AND stf.tenant_id = a.tenant_id
       LEFT JOIN client_service_registrations r
         ON r.id = a.service_registration_id AND r.tenant_id = a.tenant_id
       LEFT JOIN service_types st ON st.id = r.service_type_id AND st.tenant_id = a.tenant_id
       LEFT JOIN LATERAL (
         SELECT ss.content_sha256 FROM session_signatures ss
         WHERE ss.tenant_id = a.tenant_id AND ss.appointment_id = a.id AND ss.signer_kind = 'guardian'
         ORDER BY ss.version DESC, ss.signed_at DESC LIMIT 1
       ) gsig ON true
       LEFT JOIN LATERAL (
         SELECT ss.content_sha256 FROM session_signatures ss
         WHERE ss.tenant_id = a.tenant_id AND ss.appointment_id = a.id AND ss.signer_kind = 'provider'
         ORDER BY ss.version DESC, ss.signed_at DESC LIMIT 1
       ) psig ON true
       WHERE a.client_id = $1
       ORDER BY a.start_at ASC`,
      [ids.clientA],
    );

    assert.equal(res.rowCount, 2);
    const [r1, r2] = res.rows;

    assert.equal(r1.service_name, "발달재활서비스");
    assert.equal(r1.client_birth_date, "2019-06-15");
    assert.equal(r1.therapist_birth_date, "1990-04-12");
    assert.equal(r1.start_time, "10:00");
    assert.equal(r1.end_time, "10:40");
    assert.equal(r1.duration_minutes, 40);
    assert.equal(r1.room, "언어치료실 2");
    assert.equal(r1.guardian_sha, CONTENT_SHA_G);
    assert.equal(r1.provider_sha, CONTENT_SHA_P);

    assert.equal(r2.service_name, "미배정");
    assert.equal(r2.therapist_birth_date, null);
    assert.equal(r2.start_time, "11:00");
    assert.equal(r2.end_time, "11:50");
    assert.equal(r2.duration_minutes, 50);
    assert.equal(r2.room, null);
    assert.equal(r2.guardian_sha, null);
    assert.equal(r2.provider_sha, CONTENT_SHA_P);
  });

  // 4. Verify org_profile returns dynamic org_name (no hardcoding)
  await as(ownerA, async (db) => {
    const org = await db.query("SELECT org_name FROM org_profile WHERE tenant_id = $1", [ids.tenantA]);
    assert.equal(org.rows[0].org_name, "제주동적기관명");
  });

  console.log("form11-db tests passed");
} finally {
  await admin.query("BEGIN");
  await admin.query("ALTER TABLE session_signatures DISABLE TRIGGER session_signatures_append_only");
  await admin.query("DELETE FROM session_signatures WHERE tenant_id = $1", [ids.tenantA]);
  await admin.query("ALTER TABLE session_signatures ENABLE TRIGGER session_signatures_append_only");
  await admin.query("DELETE FROM tenants WHERE id = $1", [ids.tenantA]);
  await admin.query("COMMIT");
  await admin.end();
  await pool.end();
}

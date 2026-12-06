import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import pg from "pg";
import { ADMIN_URL, APP_DB, APP_URL, loadEnv } from "../scripts/env.mjs";

// audio_assets / ai_drafts: tenant isolation, assigned therapist + owner/manager only,
// guardians never, append-only for the app role, and the manual purge script.
loadEnv();
const adminUrl = new URL(ADMIN_URL);
adminUrl.pathname = `/${APP_DB}`;
const admin = new pg.Client({ connectionString: adminUrl.toString() });
const pool = new pg.Pool({ connectionString: APP_URL });

const [tenantA, tenantB] = [randomUUID(), randomUUID()];
const mk = (role, tenantId) => ({ userId: randomUUID(), role, tenantId });
const users = {
  owner: mk("owner", tenantA), manager: mk("manager", tenantA),
  therapist: mk("therapist", tenantA), therapist2: mk("therapist", tenantA),
  guardian: mk("guardian", tenantA), ownerB: mk("owner", tenantB),
};
const id = Object.fromEntries(["staff1", "staff2", "child", "appt"].map((k) => [k, randomUUID()]));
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
const denied = (promise, codes, message) =>
  assert.rejects(promise, (e) => [].concat(codes).includes(e.code), message);
const sha = (n) => String(n).padStart(64, "0");
const addAsset = (who, n, extra = {}) =>
  as(who, async (db) =>
    (
      await db.query(
        `INSERT INTO audio_assets (tenant_id, appointment_id, source, mime_type, size_bytes, storage_key, sha256, created_by)
         VALUES ($1,$2,'recording','audio/webm',100,$3,$4,$5) RETURNING *`,
        [who.tenantId, id.appt, extra.key ?? `${who.tenantId}/${n}.webm`, sha(n), extra.by ?? who.userId],
      )
    ).rows[0],
  );
const addDraft = (who, assetId = null, model = "mock") =>
  as(who, (db) =>
    db.query(
      `INSERT INTO ai_drafts (tenant_id, appointment_id, audio_asset_id, transcript, model, created_by)
       VALUES ($1,$2,$3,'예시 문장',$4,$5) RETURNING id`,
      [who.tenantId, id.appt, assetId, model, who.userId],
    ),
  );
const visible = (who, table) => as(who, async (db) => (await db.query(`SELECT 1 FROM ${table}`)).rowCount);

const audioDir = fs.mkdtempSync(path.join(os.tmpdir(), "khcenter-audio-"));
await admin.connect();
try {
  await admin.query("INSERT INTO tenants (id, name) VALUES ($1,'음성 A'),($2,'음성 B')", [tenantA, tenantB]);
  for (const [key, who] of Object.entries(users)) {
    await admin.query("INSERT INTO users (id, tenant_id, email, name, password_hash) VALUES ($1,$2,$3,$4,'x')", [
      who.userId, who.tenantId, `voice-${who.userId}@test.example`, `계정 ${key}`,
    ]);
    await admin.query("INSERT INTO tenant_members (tenant_id, user_id, role, status) VALUES ($1,$2,$3,'active')", [
      who.tenantId, who.userId, who.role,
    ]);
  }
  await admin.query("INSERT INTO staff (id, tenant_id, user_id) VALUES ($1,$3,$4),($2,$3,$5)", [
    id.staff1, id.staff2, tenantA, users.therapist.userId, users.therapist2.userId,
  ]);
  await admin.query("INSERT INTO clients (id, tenant_id, name, birth_date, primary_staff_id) VALUES ($1,$2,'음성 아동','2020-01-01',$3)", [
    id.child, tenantA, id.staff1,
  ]);
  await admin.query(
    "INSERT INTO appointments (id, tenant_id, client_id, staff_id, start_at, end_at, status) VALUES ($1,$2,$3,$4,now()-interval '2 hours',now()-interval '1 hour','done')",
    [id.appt, tenantA, id.child, id.staff1],
  );

  // 담당 치료사·원장·실장은 쓰고 읽는다.
  const asset = await addAsset(users.therapist, 1);
  assert.equal(asset.created_by, users.therapist.userId);
  assert.ok(asset.expires_at > new Date(), "expiry is in the future by default");
  assert.equal(asset.purged_at, null);
  await addDraft(users.therapist, asset.id, "browser");
  await addAsset(users.manager, 2);
  await addDraft(users.owner, null, "manual");
  assert.equal(await visible(users.owner, "audio_assets"), 2);
  assert.equal(await visible(users.manager, "ai_drafts"), 2);

  // 다른 치료사·보호자·다른 테넌트는 읽지도 쓰지도 못한다.
  for (const who of [users.therapist2, users.guardian, users.ownerB]) {
    assert.equal(await visible(who, "audio_assets"), 0);
    assert.equal(await visible(who, "ai_drafts"), 0);
  }
  await denied(addAsset(users.therapist2, 3), "42501", "unassigned therapist cannot add audio");
  await denied(addAsset(users.guardian, 4), "42501", "guardian cannot add audio");
  await denied(addDraft(users.guardian), "42501", "guardian cannot add drafts");
  await denied(addAsset({ ...users.ownerB }, 5), "42501", "other tenant cannot add audio to this appointment");
  await denied(addAsset(users.therapist, 6, { by: users.owner.userId }), "42501", "created_by must be the caller");

  // 형식 제약: 모델, 경로, 해시, 중복.
  await denied(addDraft(users.therapist, null, "gpt"), "23514", "model is mock/browser/manual");
  await denied(addAsset(users.therapist, 7, { key: "../escape.webm" }), "23514", "storage key stays inside the folder");
  await denied(addAsset(users.therapist, 1), "23505", "same file twice for one session is rejected");

  // 앱 역할은 수정·삭제 불가(만료 처리는 관리자 스크립트만).
  await denied(as(users.owner, (db) => db.query("UPDATE audio_assets SET purged_at = now()")), "42501", "no update");
  await denied(as(users.owner, (db) => db.query("DELETE FROM ai_drafts")), "42501", "no delete");

  // 정리 스크립트: 만료된 것만, dry-run은 아무것도 지우지 않는다.
  const tenantDir = path.join(audioDir, tenantA);
  fs.mkdirSync(tenantDir, { recursive: true });
  const expired = path.join(tenantDir, "expired.webm");
  const fresh = path.join(tenantDir, "fresh.webm");
  fs.writeFileSync(expired, "x");
  fs.writeFileSync(fresh, "x");
  await admin.query("UPDATE audio_assets SET storage_key = $1, expires_at = now() - interval '1 day' WHERE sha256 = $2", [`${tenantA}/expired.webm`, sha(1)]);
  await admin.query("UPDATE audio_assets SET storage_key = $1 WHERE sha256 = $2", [`${tenantA}/fresh.webm`, sha(2)]);
  const run = (...args) =>
    spawnSync(process.execPath, ["scripts/purge-expired-audio.mjs", ...args], {
      env: { ...process.env, AUDIO_DIR: audioDir }, encoding: "utf8",
    });
  const dry = run("--dry-run");
  assert.equal(dry.status, 0, dry.stderr);
  assert.ok(fs.existsSync(expired), "dry run keeps the file");
  assert.equal(run().status, 0);
  assert.ok(!fs.existsSync(expired), "expired file deleted");
  assert.ok(fs.existsSync(fresh), "unexpired file kept");
  const purged = (await admin.query("SELECT sha256, purged_at FROM audio_assets WHERE tenant_id = $1", [tenantA])).rows;
  assert.ok(purged.find((row) => row.sha256 === sha(1)).purged_at, "expired row marked purged");
  assert.equal(purged.find((row) => row.sha256 === sha(2)).purged_at, null);
} finally {
  await admin.query("DELETE FROM tenants WHERE id = ANY($1)", [[tenantA, tenantB]]);
  await admin.end();
  await pool.end();
  fs.rmSync(audioDir, { recursive: true, force: true });
}

console.log("Voice memo RLS + purge script tests passed");

import fs from "node:fs";
import path from "node:path";
import pg from "pg";
import { ADMIN_URL, APP_DB, APP_ROLE, loadEnv } from "./env.mjs";

loadEnv();

const admin = new pg.Client({ connectionString: ADMIN_URL });
await admin.connect();

try {
  const role = await admin.query("SELECT 1 FROM pg_roles WHERE rolname = $1", [APP_ROLE]);
  if (role.rowCount === 0) {
    await admin.query(`CREATE ROLE ${APP_ROLE} LOGIN PASSWORD 'khcenter_app'`);
  } else {
    await admin.query(`ALTER ROLE ${APP_ROLE} PASSWORD 'khcenter_app'`);
  }

  const db = await admin.query("SELECT 1 FROM pg_database WHERE datname = $1", [APP_DB]);
  if (db.rowCount === 0) {
    await admin.query(`CREATE DATABASE ${APP_DB}`);
  }
} finally {
  await admin.end();
}

const target = new pg.Client({
  connectionString: new URL(ADMIN_URL).toString().replace(/\/[^/]+$/, `/${APP_DB}`),
});
await target.connect();

try {
  await target.query(
    `CREATE TABLE IF NOT EXISTS schema_migrations (
       version text PRIMARY KEY,
       applied_at timestamptz NOT NULL DEFAULT now()
     )`,
  );

  const migrationDir = path.join("db", "migrations");
  const files = fs
    .readdirSync(migrationDir)
    .filter((file) => file.endsWith(".sql"))
    .sort();

  // Bootstrap: the pre-002 database was built without a migration ledger.
  const existingSchema = await target.query("SELECT to_regclass('public.tenants') AS table_name");
  const applied = await target.query("SELECT version FROM schema_migrations");
  if (applied.rowCount === 0 && existingSchema.rows[0]?.table_name) {
    await target.query("INSERT INTO schema_migrations (version) VALUES ('001_init.sql') ON CONFLICT DO NOTHING");
  }

  for (const file of files) {
    const done = await target.query("SELECT 1 FROM schema_migrations WHERE version = $1", [file]);
    if (done.rowCount > 0) continue;

    const sql = fs.readFileSync(path.join(migrationDir, file), "utf8");
    await target.query("BEGIN");
    try {
      await target.query(sql);
      await target.query("INSERT INTO schema_migrations (version) VALUES ($1)", [file]);
      await target.query("COMMIT");
      console.log(`migration applied: ${file}`);
    } catch (error) {
      await target.query("ROLLBACK");
      throw error;
    }
  }

  await target.query(`GRANT CREATE ON DATABASE ${APP_DB} TO ${APP_ROLE}`);
  await target.query(`CREATE SCHEMA IF NOT EXISTS pgboss AUTHORIZATION ${APP_ROLE}`);
  console.log(`schema ready: ${APP_DB}`);
} finally {
  await target.end();
}

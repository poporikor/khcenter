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
  const sql = fs.readFileSync(path.join("db", "migrations", "001_init.sql"), "utf8");
  await target.query(sql);
  await target.query(`GRANT CREATE ON DATABASE ${APP_DB} TO ${APP_ROLE}`);
  await target.query(`CREATE SCHEMA IF NOT EXISTS pgboss AUTHORIZATION ${APP_ROLE}`);
  console.log(`schema ready: ${APP_DB}`);
} finally {
  await target.end();
}

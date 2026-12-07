import fs from "node:fs";

export function loadEnv() {
  for (const file of [".env.local", ".env"]) {
    if (fs.existsSync(file)) process.loadEnvFile(file);
  }
}

export const ADMIN_URL =
  process.env.ADMIN_DATABASE_URL ??
  "postgres://postgres:postgres@localhost:5432/postgres";
export const APP_URL =
  process.env.DATABASE_URL ??
  "postgres://khcenter_app:khcenter_app@localhost:5432/khcenter_mvp";
export const APP_ROLE = process.env.APP_ROLE ?? "khcenter_app";
export const APP_DB = process.env.APP_DB ?? "khcenter_mvp";

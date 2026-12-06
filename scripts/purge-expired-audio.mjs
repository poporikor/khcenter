// Deletes expired voice-memo files and marks them purged. Run by hand; nothing schedules it.
//   npm run audio:purge            delete expired files
//   npm run audio:purge -- --dry-run   only list them
import fs from "node:fs";
import path from "node:path";
import pg from "pg";
import { ADMIN_URL, APP_DB, loadEnv } from "./env.mjs";

loadEnv();
const dryRun = process.argv.includes("--dry-run");
const dir = process.env.AUDIO_DIR ?? path.join(process.cwd(), "storage", "audio");
const adminUrl = new URL(ADMIN_URL);
adminUrl.pathname = `/${APP_DB}`;
const db = new pg.Client({ connectionString: adminUrl.toString() });
await db.connect();

try {
  const { rows } = await db.query(
    "SELECT id, storage_key FROM audio_assets WHERE purged_at IS NULL AND expires_at < now() ORDER BY expires_at",
  );
  let purged = 0;
  let failed = 0;
  for (const row of rows) {
    if (dryRun) {
      console.log(`would purge ${row.id}`);
      continue;
    }
    try {
      const file = path.resolve(dir, row.storage_key);
      if (!file.startsWith(path.resolve(dir) + path.sep)) throw new Error("key escapes the audio folder");
      fs.rmSync(file, { force: true });
      await db.query("UPDATE audio_assets SET purged_at = now() WHERE id = $1", [row.id]);
      purged += 1;
    } catch (error) {
      failed += 1;
      console.error(`failed ${row.id}: ${error.message}`);
    }
  }
  console.log(`${dryRun ? "expired" : "purged"}: ${dryRun ? rows.length : purged}, failed: ${failed}`);
  process.exitCode = failed ? 1 : 0;
} finally {
  await db.end();
}

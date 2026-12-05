import { loadEnv } from "../scripts/env.mjs";

loadEnv();

const { PgBoss } = await import("pg-boss");

const connectionString =
  process.env.DATABASE_URL ??
  "postgres://khcenter_app:khcenter_app@localhost:5432/khcenter_mvp";

const boss = new PgBoss({ connectionString, schema: "pgboss", supervise: false });

boss.on("error", (error) => console.error("[worker] pg-boss error", error));

await boss.start();
await boss.createQueue("notification-outbox");

// Minimum worker entry: drains the outbox queue and logs only. No real
// delivery (SMS/push) is wired in the skeleton.
await boss.work("notification-outbox", async ([job]) => {
  console.log(`[worker] outbox job ${job.id} (no delivery in MVP skeleton)`);
});

console.log("[worker] notification-outbox worker started (no external delivery)");

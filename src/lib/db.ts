import { Pool, type PoolClient } from "pg";
import type { Session } from "./auth";

const globalForPg = globalThis as unknown as { khcenterPool?: Pool };

export const pool =
  globalForPg.khcenterPool ??
  new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 5,
  });

if (process.env.NODE_ENV !== "production") globalForPg.khcenterPool = pool;

export type Db = Pick<PoolClient, "query">;

export async function withSession<T>(session: Session, fn: (db: Db) => Promise<T>) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [session.tenantId]);
    await client.query("SELECT set_config('app.user_id', $1, true)", [session.userId]);
    await client.query("SELECT set_config('app.role', $1, true)", [session.role]);
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

import type { Session } from "./auth";
import { withSession, type Db } from "./db";

export type AuditEntry = {
  action: string;
  entity: string;
  entityId: string | null;
  summary?: string;
  detail?: Record<string, unknown>;
};

export async function writeAudit(db: Db, session: Session, entry: AuditEntry) {
  await db.query(
    `INSERT INTO audit_logs
       (tenant_id, actor_id, actor_name, action, entity, entity_id, summary, detail)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)`,
    [
      session.tenantId,
      session.userId,
      session.name,
      entry.action,
      entry.entity,
      entry.entityId,
      entry.summary ?? "",
      JSON.stringify(entry.detail ?? {}),
    ],
  );
}

// A rejected write rolled its transaction back, so its audit row needs its own.
export async function recordAudit(session: Session, entry: AuditEntry) {
  await withSession(session, (db) => writeAudit(db, session, entry));
}

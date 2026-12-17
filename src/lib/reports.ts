import type { Session } from "@/lib/auth";
import { withSession } from "@/lib/db";
import {
  buildParentMonthlyReport,
  validateTransition,
  type ParentMonthlyReport,
  type ReportStatus,
} from "@/lib/report-rules";

export type ReportRow = {
  id: string;
  client_id: string | null;
  client_name: string | null;
  kind: string;
  period_start: string;
  period_end: string;
  status: ReportStatus;
  rejected_reason: string | null;
  model: string;
  created_at: string;
  published_at: string | null;
};

export type ReportDetail = ReportRow & {
  payload: ParentMonthlyReport;
};

export async function listReports(session: Session): Promise<ReportRow[]> {
  return withSession(session, async (db) => {
    const result = await db.query<ReportRow & { payload: unknown }>(
      `SELECT r.id, r.client_id, c.name AS client_name, r.kind, r.period_start::text,
              r.period_end::text, r.status, r.rejected_reason, r.model,
              r.created_at::text, r.published_at::text, r.payload
       FROM report_documents r
       LEFT JOIN clients c ON c.id = r.client_id AND c.tenant_id = r.tenant_id
       WHERE r.kind = 'parent_monthly'
       ORDER BY r.period_start DESC, r.created_at DESC
       LIMIT 100`,
    );
    return result.rows;
  });
}

export async function getReport(session: Session, id: string): Promise<ReportDetail | null> {
  return withSession(session, async (db) => {
    const result = await db.query<ReportRow & { payload: ParentMonthlyReport }>(
      `SELECT r.id, r.client_id, c.name AS client_name, r.kind, r.period_start::text,
              r.period_end::text, r.status, r.rejected_reason, r.model,
              r.created_at::text, r.published_at::text, r.payload
       FROM report_documents r
       LEFT JOIN clients c ON c.id = r.client_id AND c.tenant_id = r.tenant_id
       WHERE r.id = $1`,
      [id],
    );
    const row = result.rows[0];
    if (!row) return null;
    return { ...row, payload: row.payload as ParentMonthlyReport };
  });
}

type MonthSessionRow = {
  note_id: string;
  date: string;
  domain: string;
  activity: string;
  evaluation: string;
  goal: string;
  goal_scores: Record<string, number>;
};

export async function generateParentReportDraft(
  session: Session,
  clientId: string,
  monthKey: string,
): Promise<string> {
  return withSession(session, async (db) => {
    const client = await db.query<{ name: string }>(
      "SELECT name FROM clients WHERE id = $1",
      [clientId],
    );
    const clientName = client.rows[0]?.name ?? "";

    // AI-03 uses approved session notes only (PRD §5.4).
    const notes = await db.query<MonthSessionRow>(
      `SELECT n.id AS note_id, to_char(a.start_at AT TIME ZONE 'Asia/Seoul', 'YYYY-MM-DD') AS date,
              n.content->>'domain' AS domain,
              n.content->>'activity' AS activity,
              n.content->>'evaluation' AS evaluation,
              n.content->>'goal' AS goal,
              n.goal_scores
       FROM session_notes n
       JOIN appointments a ON a.id = n.appointment_id AND a.tenant_id = n.tenant_id
       WHERE a.client_id = $1
         AND n.status = 'approved'
         AND to_char(a.start_at AT TIME ZONE 'Asia/Seoul', 'YYYY-MM') = $2
       ORDER BY a.start_at`,
      [clientId, monthKey],
    );

    const scheduled = await db.query<{ count: string }>(
      `SELECT count(*)::text AS count
       FROM appointments
       WHERE client_id = $1
         AND to_char(start_at AT TIME ZONE 'Asia/Seoul', 'YYYY-MM') = $2`,
      [clientId, monthKey],
    );

    const report = buildParentMonthlyReport({
      clientName,
      monthKey,
      scheduledCount: Number(scheduled.rows[0]?.count ?? 0),
      sessions: notes.rows.map((row) => ({
        noteId: row.note_id,
        date: row.date,
        domain: row.domain ?? "",
        activity: row.activity ?? "",
        evaluation: row.evaluation ?? "",
        goal: row.goal ?? "",
        goalScores: row.goal_scores ?? {},
      })),
      missions: [],
    });

    const periodStart = `${monthKey}-01`;
    const periodEnd = new Date(
      Number(monthKey.slice(0, 4)),
      Number(monthKey.slice(5, 7)),
      0,
    )
      .toISOString()
      .slice(0, 10);

    const inserted = await db.query<{ id: string }>(
      `INSERT INTO report_documents
         (tenant_id, client_id, kind, period_start, period_end, payload, source_note_ids, created_by)
       VALUES ($1, $2, 'parent_monthly', $3::date, $4::date, $5::jsonb, $6::uuid[], $7)
       RETURNING id`,
      [
        session.tenantId,
        clientId,
        periodStart,
        periodEnd,
        JSON.stringify(report),
        report.sourceNoteIds,
        session.userId,
      ],
    );
    return inserted.rows[0].id;
  });
}

export type ReportAction = "submit" | "approve" | "reject" | "publish";

export async function transitionReport(
  session: Session,
  id: string,
  action: ReportAction,
  rejectedReason?: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  return withSession(session, async (db) => {
    const current = await db.query<{ status: ReportStatus; client_id: string | null }>(
      "SELECT status, client_id FROM report_documents WHERE id = $1",
      [id],
    );
    const row = current.rows[0];
    if (!row) return { ok: false, error: "not_found" };

    const target: ReportStatus | null =
      action === "submit"
        ? "review"
        : action === "approve"
          ? "approved"
          : action === "reject"
            ? "rejected"
            : action === "publish"
              ? "published"
              : null;
    if (!target) return { ok: false, error: "invalid_action" };

    const invalid = validateTransition(row.status, target, rejectedReason);
    if (invalid) return { ok: false, error: invalid };

    const result = await db.query<{ id: string }>(
      `UPDATE report_documents SET
         status = $2,
         rejected_reason = CASE WHEN $2 = 'rejected' THEN $3 ELSE NULL END
       WHERE id = $1
       RETURNING id`,
      [id, target, rejectedReason?.trim() ?? null],
    );
    if (result.rowCount === 0) return { ok: false, error: "forbidden" };
    return { ok: true };
  });
}

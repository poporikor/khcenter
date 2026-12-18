// AI-12/CH-17 6개월 성장 리포트 DB 계층 (docs/m3-intelligence-design.md §4).
// 규칙 계산 + mock 어댑터만 사용 — 유료 LLM 호출 없음 (report_documents.model CHECK로 스키마 차단).

import type { Session } from "./auth";
import { withSession } from "./db";
import {
  buildGrowth6mReport,
  growthPeriod,
  normalizeGrowthPayload,
  type Growth6mPayload,
} from "./growth-rules";
export { normalizeGrowthPayload };
import { kstTodayKey } from "./schedule";

export type GrowthReportRow = {
  id: string;
  client_id: string | null;
  client_name: string | null;
  period_start: string;
  period_end: string;
  status: string;
  model: string;
  created_at: string;
  published_at: string | null;
};

export async function listGrowthReports(session: Session): Promise<GrowthReportRow[]> {
  return withSession(session, async (db) => {
    const result = await db.query<GrowthReportRow>(
      `SELECT r.id, r.client_id, c.name AS client_name, r.period_start::text,
              r.period_end::text, r.status, r.model, r.created_at::text, r.published_at::text
       FROM report_documents r
       LEFT JOIN clients c ON c.id = r.client_id AND c.tenant_id = r.tenant_id
       WHERE r.kind = 'growth_6m'
       ORDER BY r.period_start DESC, r.created_at DESC
       LIMIT 100`,
    );
    return result.rows;
  });
}

export async function getGrowthReport(
  session: Session,
  id: string,
): Promise<{ row: GrowthReportRow; payload: Growth6mPayload } | null> {
  return withSession(session, async (db) => {
    const result = await db.query<GrowthReportRow & { payload: unknown }>(
      `SELECT r.id, r.client_id, c.name AS client_name, r.period_start::text,
              r.period_end::text, r.status, r.model, r.created_at::text, r.published_at::text, r.payload
       FROM report_documents r
       LEFT JOIN clients c ON c.id = r.client_id AND c.tenant_id = r.tenant_id
       WHERE r.id = $1 AND r.kind = 'growth_6m'`,
      [id],
    );
    const row = result.rows[0];
    if (!row) return null;
    const payload = normalizeGrowthPayload(row.payload, {
      clientName: row.client_name,
      periodStart: row.period_start,
      periodEnd: row.period_end,
    });
    return { row, payload };
  });
}

type GrowthOverviewClient = {
  clientId: string;
  clientName: string;
  firstSessionDate: string | null;
  /** 현재 6개월 주기에 이미 초안이라도 있는지. */
  hasCurrentDraft: boolean;
};

// 아동별 6개월 도래 현황 — D-30 알림과 /reports/growth 목록의 입력.
export async function getGrowthOverview(
  session: Session,
): Promise<(GrowthOverviewClient & { due: boolean; periodStart: string; periodEnd: string; d30: string })[]> {
  return withSession(session, async (db) => {
    const clients = await db.query<{
      client_id: string;
      client_name: string;
      first_session: string | null;
    }>(
      `SELECT c.id AS client_id, c.name AS client_name,
              to_char(min(a.start_at) AT TIME ZONE 'Asia/Seoul', 'YYYY-MM-DD') AS first_session
       FROM clients c
       JOIN appointments a ON a.client_id = c.id AND a.tenant_id = c.tenant_id
       WHERE c.status = 'active'
       GROUP BY c.id, c.name
       ORDER BY c.name`,
    );
    const drafts = await db.query<{ client_id: string | null; period_start: string }>(
      `SELECT client_id, to_char(period_start, 'YYYY-MM-DD') AS period_start
       FROM report_documents WHERE kind = 'growth_6m' AND client_id IS NOT NULL`,
    );
    const today = kstTodayKey();
    return clients.rows
      .filter((row) => row.first_session !== null)
      .map((row) => {
        const period = growthPeriod(row.first_session!, today);
        const hasCurrentDraft = drafts.rows.some(
          (draft) => draft.client_id === row.client_id && draft.period_start === period.periodStart,
        );
        return {
          clientId: row.client_id,
          clientName: row.client_name,
          firstSessionDate: row.first_session!,
          hasCurrentDraft,
          due: period.due,
          periodStart: period.periodStart,
          periodEnd: period.periodEnd,
          d30: period.d30,
        };
      });
  });
}

// D-30 도래 stub 알림: outbox에 pending 행 적재 (실제 발송은 outbox worker 다음 단계).
export async function enqueueGrowthDueNotifications(session: Session): Promise<number> {
  if (session.role === "guardian" || session.role === "therapist") return 0;
  return withSession(session, async (db) => {
    const overview = await getGrowthOverview(session);
    let inserted = 0;
    for (const item of overview) {
      if (!item.due || item.hasCurrentDraft) continue;
      const result = await db.query(
        `INSERT INTO notification_outbox
           (tenant_id, recipient_guardian_id, channel, category, dedupe_key, payload, status)
         VALUES ($1, NULL, 'sms', 'growth_6m_due', $2, $3::jsonb, 'pending')
         ON CONFLICT (tenant_id, dedupe_key) DO NOTHING`,
        [
          session.tenantId,
          `growth_6m_due:${item.clientId}:${item.periodStart}`,
          JSON.stringify({
            clientId: item.clientId,
            periodStart: item.periodStart,
            periodEnd: item.periodEnd,
            channelHint: "sms|kakao",
          }),
        ],
      );
      inserted += result.rowCount ?? 0;
    }
    return inserted;
  });
}

// 초안 생성: 현재 6개월 주기의 승인된 일지로 성장 리포트 draft를 만든다.
export async function generateGrowthReportDraft(
  session: Session,
  clientId: string,
): Promise<string> {
  return withSession(session, async (db) => {
    const client = await db.query<{ name: string }>("SELECT name FROM clients WHERE id = $1", [clientId]);
    const clientName = client.rows[0]?.name ?? "";

    const first = await db.query<{ first_session: string }>(
      `SELECT to_char(min(start_at) AT TIME ZONE 'Asia/Seoul', 'YYYY-MM-DD') AS first_session
       FROM appointments WHERE client_id = $1`,
      [clientId],
    );
    const firstSession = first.rows[0]?.first_session;
    if (!firstSession) throw new Error("no_sessions");

    const period = growthPeriod(firstSession, kstTodayKey());

    const notes = await db.query<{
      note_id: string;
      date: string;
      goal: string | null;
      goal_scores: Record<string, number> | null;
    }>(
      `SELECT n.id AS note_id,
              to_char(a.start_at AT TIME ZONE 'Asia/Seoul', 'YYYY-MM-DD') AS date,
              n.content->>'goal' AS goal,
              n.goal_scores
       FROM session_notes n
       JOIN appointments a ON a.id = n.appointment_id AND a.tenant_id = n.tenant_id
       WHERE a.client_id = $1 AND n.status = 'approved'
         AND (a.start_at AT TIME ZONE 'Asia/Seoul')::date BETWEEN $2::date AND $3::date
       ORDER BY a.start_at`,
      [clientId, period.periodStart, period.periodEnd],
    );

    const scheduled = await db.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM appointments
       WHERE client_id = $1
         AND (start_at AT TIME ZONE 'Asia/Seoul')::date BETWEEN $2::date AND $3::date`,
      [clientId, period.periodStart, period.periodEnd],
    );

    const payload = buildGrowth6mReport({
      clientName,
      period,
      sessions: notes.rows.map((row) => ({
        noteId: row.note_id,
        date: row.date,
        goal: row.goal ?? "",
        goalScores: row.goal_scores ?? {},
      })),
      scheduledCount: Number(scheduled.rows[0]?.count ?? 0),
    });

    const inserted = await db.query<{ id: string }>(
      `INSERT INTO report_documents
         (tenant_id, client_id, kind, period_start, period_end, payload, source_note_ids, created_by)
       VALUES ($1, $2, 'growth_6m', $3::date, $4::date, $5::jsonb, $6::uuid[], $7)
       RETURNING id`,
      [
        session.tenantId,
        clientId,
        period.periodStart,
        period.periodEnd,
        JSON.stringify(payload),
        payload.sourceNoteIds,
        session.userId,
      ],
    );
    return inserted.rows[0].id;
  });
}

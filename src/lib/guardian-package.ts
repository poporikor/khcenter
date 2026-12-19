// CH-16 guardian report package (docs/m3-intelligence-design.md §4).
// ① voucher sessions expiring soon ② approved play missions ③ [서식 11호]
// signature status ④ month-over-month change. Rule-based only; the unsigned
// reminder is a notification_outbox stub — no paid SMS/LLM calls.
import type { Session } from "@/lib/auth";
import { withSession } from "@/lib/db";
import {
  buildGuardianPackageContentHash,
  normalizeSignerName,
  validateSignaturePngDataUrl,
} from "@/lib/signature";
import { voucherExpiryState, type VoucherExpiryState } from "@/lib/voucher-rules";

export type GuardianPackageVoucher = {
  gradeLabel: string;
  remainingSessions: number;
  expiresOn: string;
  expiryState: VoucherExpiryState;
};

export type GuardianPackageMission = {
  id: string;
  title: string;
  instruction: string;
  durationMinutes: number;
  status: MissionStatusString;
};

type MissionStatusString = "draft" | "approved" | "sent" | "done" | "skipped";

export type GuardianPackage = {
  clientId: string;
  clientName: string;
  monthKey: string;
  voucher: GuardianPackageVoucher | null;
  missions: GuardianPackageMission[];
  signed: boolean;
  signedAt: string | null;
  signerName?: string | null;
  signatureDataUrl?: string | null;
  signatureSha256?: string | null;
  contentSha256?: string | null;
  sessionsThisMonth: number;
  sessionsPrevMonth: number;
  latestScore: number | null;
  prevLatestScore: number | null;
};

export function buildPackageChange(input: {
  sessionsThisMonth: number;
  sessionsPrevMonth: number;
  latestScore: number | null;
  prevLatestScore: number | null;
}): { sessionDiff: number; scoreDiff: number | null } {
  return {
    sessionDiff: input.sessionsThisMonth - input.sessionsPrevMonth,
    scoreDiff:
      input.latestScore !== null && input.prevLatestScore !== null
        ? input.latestScore - input.prevLatestScore
        : null,
  };
}

async function loadPackage(
  session: Session,
  db: Parameters<Parameters<typeof withSession>[1]>[0],
  clientId: string,
  monthKey: string,
): Promise<Omit<GuardianPackage, "voucher" | "signed" | "signedAt"> | null> {
  const client = await db.query<{ name: string }>(
    "SELECT name FROM clients WHERE id = $1",
    [clientId],
  );
  if (!client.rows[0]) return null;

  const missions = await db.query<{
    id: string; title: string; instruction: string; duration_minutes: number; status: MissionStatusString;
  }>(
    `SELECT m.id, m.title, m.instruction, m.duration_minutes, m.status
     FROM play_missions m
     WHERE m.client_id = $1 AND m.status IN ('approved', 'sent', 'done')
     ORDER BY m.created_at DESC
     LIMIT 10`,
    [clientId],
  );

  const counts = await db.query<{ this_month: string; prev_month: string }>(
    `SELECT
       count(*) FILTER (WHERE to_char(a.start_at AT TIME ZONE 'Asia/Seoul', 'YYYY-MM') = $2)::text AS this_month,
       count(*) FILTER (WHERE to_char(a.start_at AT TIME ZONE 'Asia/Seoul', 'YYYY-MM') = to_char(
         ($2 || '-01')::date - interval '1 month', 'YYYY-MM'))::text AS prev_month
     FROM appointments a
     WHERE a.client_id = $1 AND a.status = 'done'`,
    [clientId, monthKey],
  );

  const scores = await db.query<{ score: number | null; prev_score: number | null }>(
    `SELECT
       (SELECT (n.goal_scores ->> (SELECT key FROM jsonb_object_keys(n.goal_scores) AS key LIMIT 1))::int
        FROM session_notes n JOIN appointments a ON a.id = n.appointment_id AND a.tenant_id = n.tenant_id
        WHERE a.client_id = $1 AND n.status = 'approved'
          AND to_char(a.start_at AT TIME ZONE 'Asia/Seoul', 'YYYY-MM') = $2
        ORDER BY a.start_at DESC LIMIT 1) AS score,
       (SELECT (n.goal_scores ->> (SELECT key FROM jsonb_object_keys(n.goal_scores) AS key LIMIT 1))::int
        FROM session_notes n JOIN appointments a ON a.id = n.appointment_id AND a.tenant_id = n.tenant_id
        WHERE a.client_id = $1 AND n.status = 'approved'
          AND to_char(a.start_at AT TIME ZONE 'Asia/Seoul', 'YYYY-MM') = to_char(($2 || '-01')::date - interval '1 month', 'YYYY-MM')
        ORDER BY a.start_at DESC LIMIT 1) AS prev_score`,
    [clientId, monthKey],
  );

  return {
    clientId,
    clientName: client.rows[0].name,
    monthKey,
    missions: missions.rows.map((row) => ({
      id: row.id,
      title: row.title,
      instruction: row.instruction,
      durationMinutes: row.duration_minutes,
      status: row.status,
    })),
    sessionsThisMonth: Number(counts.rows[0]?.this_month ?? 0),
    sessionsPrevMonth: Number(counts.rows[0]?.prev_month ?? 0),
    latestScore: scores.rows[0]?.score ?? null,
    prevLatestScore: scores.rows[0]?.prev_score ?? null,
  };
}

// Staff side: assemble the four package blocks for a child + month.
export async function buildGuardianPackage(
  session: Session,
  clientId: string,
  monthKey: string,
  today: string = new Date().toISOString().slice(0, 10),
): Promise<GuardianPackage | null> {
  return withSession(session, async (db) => {
    const base = await loadPackage(session, db, clientId, monthKey);
    if (!base) return null;

    const voucherRow = await db.query<{
      grade_label: string; remaining_sessions: number; expires_on: string;
    }>(
      `SELECT v.grade_label, v.remaining_sessions, v.expires_on::text
       FROM voucher_accounts v
       JOIN client_service_registrations r ON r.id = v.registration_id AND r.tenant_id = v.tenant_id
       WHERE r.client_id = $1
       ORDER BY v.expires_on DESC
       LIMIT 1`,
      [clientId],
    );
    const voucher = voucherRow.rows[0]
      ? {
          gradeLabel: voucherRow.rows[0].grade_label,
          remainingSessions: voucherRow.rows[0].remaining_sessions,
          expiresOn: voucherRow.rows[0].expires_on,
          expiryState: voucherExpiryState(
            voucherRow.rows[0].expires_on,
            voucherRow.rows[0].remaining_sessions,
            today,
          ),
        }
      : null;

    const signature = await db.query<{
      signed_at: string;
      signer_name: string | null;
      signature_data_url: string | null;
      signature_sha256: string | null;
      content_sha256: string | null;
    }>(
      `SELECT signed_at::text,
              payload->>'signerName' AS signer_name,
              signature_data_url,
              signature_sha256,
              content_sha256
       FROM guardian_signatures
       WHERE client_id = $1 AND month_key = $2`,
      [clientId, monthKey],
    );

    return {
      ...base,
      voucher,
      signed: signature.rowCount! > 0,
      signedAt: signature.rows[0]?.signed_at ?? null,
      signerName: signature.rows[0]?.signer_name ?? null,
      signatureDataUrl: signature.rows[0]?.signature_data_url ?? null,
      signatureSha256: signature.rows[0]?.signature_sha256 ?? null,
      contentSha256: signature.rows[0]?.content_sha256 ?? null,
    };
  });
}

// Guardian link side: only the guardian's own children, published package data.
export async function getGuardianPackageForGuardian(
  session: Session,
  clientId: string,
  monthKey: string,
  today: string = new Date().toISOString().slice(0, 10),
): Promise<GuardianPackage | null> {
  if (session.role !== "guardian") return null;
  return withSession(session, async (db) => {
    const base = await loadPackage(session, db, clientId, monthKey);
    if (!base) return null;
    const voucherRow = await db.query<{
      grade_label: string; remaining_sessions: number; expires_on: string;
    }>(
      `SELECT v.grade_label, v.remaining_sessions, v.expires_on::text
       FROM voucher_accounts v
       JOIN client_service_registrations r ON r.id = v.registration_id AND r.tenant_id = v.tenant_id
       WHERE r.client_id = $1
       ORDER BY v.expires_on DESC
       LIMIT 1`,
      [clientId],
    );
    const signature = await db.query<{
      signed_at: string;
      signer_name: string | null;
      signature_data_url: string | null;
      signature_sha256: string | null;
      content_sha256: string | null;
    }>(
      `SELECT signed_at::text,
              payload->>'signerName' AS signer_name,
              signature_data_url,
              signature_sha256,
              content_sha256
       FROM guardian_signatures
       WHERE client_id = $1 AND month_key = $2`,
      [clientId, monthKey],
    );
    return {
      ...base,
      voucher: voucherRow.rows[0]
        ? {
            gradeLabel: voucherRow.rows[0].grade_label,
            remainingSessions: voucherRow.rows[0].remaining_sessions,
            expiresOn: voucherRow.rows[0].expires_on,
            expiryState: voucherExpiryState(
              voucherRow.rows[0].expires_on,
              voucherRow.rows[0].remaining_sessions,
              today,
            ),
          }
        : null,
      signed: signature.rowCount! > 0,
      signedAt: signature.rows[0]?.signed_at ?? null,
      signerName: signature.rows[0]?.signer_name ?? null,
      signatureDataUrl: signature.rows[0]?.signature_data_url ?? null,
      signatureSha256: signature.rows[0]?.signature_sha256 ?? null,
      contentSha256: signature.rows[0]?.content_sha256 ?? null,
    };
  });
}

// Send = publish a guardian_package report snapshot and, if still unsigned,
// enqueue one notification_outbox stub per linked guardian (no paid vendor call).
export async function sendGuardianPackage(
  session: Session,
  clientId: string,
  monthKey: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (session.role === "guardian") return { ok: false, error: "permission" };
  return withSession(session, async (db) => {
    const pkg = await loadPackage(session, db, clientId, monthKey);
    if (!pkg) return { ok: false, error: "not_found" };

    const periodStart = `${monthKey}-01`;
    const periodEnd = new Date(Number(monthKey.slice(0, 4)), Number(monthKey.slice(5, 7)), 0)
      .toISOString()
      .slice(0, 10);
    const signature = await db.query<{ signed_at: string }>(
      "SELECT signed_at::text FROM guardian_signatures WHERE client_id = $1 AND month_key = $2",
      [clientId, monthKey],
    );
    const payload = {
      ...pkg,
      signed: signature.rowCount! > 0,
      change: buildPackageChange(pkg),
    };

    const inserted = await db.query<{ id: string }>(
      `INSERT INTO report_documents
         (tenant_id, client_id, kind, period_start, period_end, payload, created_by)
       VALUES ($1, $2, 'guardian_package', $3::date, $4::date, $5::jsonb, $6)
       RETURNING id`,
      [session.tenantId, clientId, periodStart, periodEnd, JSON.stringify(payload), session.userId],
    );
    const reportId = inserted.rows[0].id;
    // 승인 워크플로 경유(draft→review→approved→published). 미서명 알림 적재는
    // published 트리거(stub)가 처리한다. 승인·발행은 원장·실장만 가능(트리거 강제).
    await db.query("UPDATE report_documents SET status = 'review' WHERE id = $1", [reportId]);
    await db.query("UPDATE report_documents SET status = 'approved' WHERE id = $1", [reportId]);
    await db.query("UPDATE report_documents SET status = 'published' WHERE id = $1", [reportId]);
    return { ok: true };
  });
}

// Guardian signs [서식 11호] once per (client, month) — unique constraint guards duplicates.
export async function signGuardianPackage(
  session: Session,
  clientId: string,
  monthKey: string,
  meta: {
    signerName?: string;
    signatureDataUrl?: string;
    ip?: string | null;
    userAgent?: string | null;
  },
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (session.role !== "guardian") return { ok: false, error: "permission" };
  if (!/^\d{4}-\d{2}$/.test(monthKey)) return { ok: false, error: "invalid_month" };
  const signerName = normalizeSignerName(meta.signerName);
  if (!signerName) return { ok: false, error: "invalid_name" };
  const validated = validateSignaturePngDataUrl(meta.signatureDataUrl);
  if (!validated.ok) return { ok: false, error: validated.error };

  const docVersion = "11ho-v1";
  const contentSha256 = buildGuardianPackageContentHash({
    clientId,
    monthKey,
    docVersion,
    signerName,
  });
  const payload = {
    signerName,
    hasSignature: true,
    signatureBytes: validated.byteLength,
  };
  return withSession(session, async (db) => {
    try {
      await db.query(
        `INSERT INTO guardian_signatures (
           tenant_id, client_id, month_key, doc_version, payload,
           signature_data_url, signature_sha256, content_sha256,
           signer_user_id, signer_role, ip, user_agent
         )
         VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, $9, $10, $11::inet, $12)`,
        [
          session.tenantId,
          clientId,
          monthKey,
          docVersion,
          JSON.stringify(payload),
          validated.dataUrl,
          validated.sha256,
          contentSha256,
          session.userId,
          session.role,
          meta.ip ?? null,
          meta.userAgent ?? null,
        ],
      );
      return { ok: true };
    } catch (error) {
      const code = (error as { code?: string }).code;
      if (code === "23505") return { ok: false, error: "already_signed" };
      if (code === "42501") return { ok: false, error: "permission" };
      return { ok: false, error: "saveFailed" };
    }
  });
}

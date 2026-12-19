// M5 확장 서비스 계층 (PRD v1.8 §8.1 M5 · VC-10 · §4.2.1).
// 오픈뱅킹 mock 거래 적재·자동 대사 확정·교육청 서식 생성·보호자 앱 요약 조회.
// 금융결제원 오픈뱅킹/유료 외부 API 실연동 금지 — provider는 mock 고정, 가짜 데이터만.

import { withSession } from "./db";
import type { Session } from "./auth";
import {
  aggregateEduClaim,
  maskAccountNumber,
  maskClientName,
  matchTransaction,
  type EduClaimRow,
  type EduClaimSummary,
  type MatchCandidate,
} from "./expansion-rules";

export type MockTxnInput = {
  fintechUseNum: string;
  accountNumber: string;
  txnDate: string;
  amount: number;
  counterparty?: string;
};

export type ReconcileTxnView = {
  id: string;
  accountMasked: string;
  txnDate: string;
  amount: number;
  counterparty: string;
  status: string;
  matchedPaymentId: string | null;
};

/** 오픈뱅킹 mock 거래 적재: 계좌번호는 마스킹해서 저장한다. */
export async function ingestMockTransactions(
  session: Session,
  inputs: MockTxnInput[],
): Promise<{ ok: boolean; inserted: number; error?: string }> {
  if (session.role !== "owner" && session.role !== "manager") {
    return { ok: false, inserted: 0, error: "owner_only" };
  }
  const valid = inputs.filter(
    (i) => i.fintechUseNum.trim() && i.accountNumber.trim() && /^\d{4}-\d{2}-\d{2}$/.test(i.txnDate) && i.amount > 0,
  );
  if (valid.length === 0) return { ok: false, inserted: 0, error: "invalid_input" };
  return withSession(session, async (db) => {
    let inserted = 0;
    for (const i of valid) {
      await db.query(
        `INSERT INTO bank_sync_transactions
           (tenant_id, provider, fintech_use_num, account_masked, txn_date, amount, counterparty)
         VALUES ($1, 'mock', $2, $3, $4, $5, $6)
         ON CONFLICT DO NOTHING`,
        [session.tenantId, i.fintechUseNum.trim(), maskAccountNumber(i.accountNumber), i.txnDate, Math.round(i.amount), i.counterparty ?? ""],
      );
      inserted += 1;
    }
    return { ok: true, inserted };
  });
}

/** 자동 대사 확정: 미매칭 mock 거래 × 결제 원장을 규칙으로 매칭. owner/manager 전용. */
export async function autoReconcile(
  session: Session,
  month: string,
): Promise<{ ok: boolean; matched: number; error?: string }> {
  if (session.role !== "owner" && session.role !== "manager") {
    return { ok: false, matched: 0, error: "owner_only" };
  }
  if (!/^\d{4}-\d{2}$/.test(month)) return { ok: false, matched: 0, error: "invalid_month" };
  return withSession(session, async (db) => {
    const txns = await db.query<{
      id: string;
      txn_date: string;
      amount: number;
      account_masked: string;
      counterparty: string;
    }>(
      `SELECT id, txn_date, amount, account_masked, counterparty
         FROM bank_sync_transactions
        WHERE tenant_id = $1 AND status = 'unmatched'
          AND date_trunc('month', txn_date)::date = $2::date
        ORDER BY txn_date`,
      [session.tenantId, `${month}-01`],
    );
    const payments = await db.query<{ id: string; amount: number; paid_on: string; name: string }>(
      `SELECT p.id, p.amount, p.paid_on, c.name
         FROM payments p
         JOIN clients c ON c.id = p.client_id AND c.tenant_id = p.tenant_id
        WHERE p.tenant_id = $1 AND date_trunc('month', p.paid_on)::date = $2::date`,
      [session.tenantId, `${month}-01`],
    );
    const candidates: MatchCandidate[] = payments.rows.map((p) => ({
      id: p.id,
      amount: p.amount,
      paidOn: typeof p.paid_on === "string" ? p.paid_on : new Date(p.paid_on).toISOString().slice(0, 10),
      clientAccountMasked: null,
    }));
    let matched = 0;
    for (const t of txns.rows) {
      const result = matchTransaction(
        {
          id: t.id,
          amount: t.amount,
          txnDate: typeof t.txn_date === "string" ? t.txn_date : new Date(t.txn_date).toISOString().slice(0, 10),
          accountMasked: t.account_masked,
          counterparty: t.counterparty,
        },
        candidates,
      );
      if (result.matched) {
        await db.query(
          `UPDATE bank_sync_transactions SET status = 'matched', matched_payment_id = $2
            WHERE id = $1 AND tenant_id = $3 AND status = 'unmatched'`,
          [t.id, result.paymentId, session.tenantId],
        );
        await db.query(
          `INSERT INTO payment_verification_logs (tenant_id, payment_id, event_type, note, actor_id)
           VALUES ($1, $2, 'reconcile', $3, $4)`,
          [session.tenantId, result.paymentId, `openbanking mock auto-reconcile (${result.rule})`, session.userId],
        );
        matched += 1;
      }
    }
    return { ok: true, matched };
  });
}

export type ReconcileView = {
  month: string;
  txns: ReconcileTxnView[];
  unmatched: number;
  matched: number;
  exports: { id: string; officeCode: string; periodMonth: string; itemCount: number; totalSessions: number; totalAmount: number; createdAt: string }[];
};

/** 대사 화면 데이터: mock 거래 목록 + 교육청 서식 제출 이력. */
export async function getReconcileView(session: Session, month: string): Promise<ReconcileView> {
  return withSession(session, async (db) => {
    const txns = await db.query<{
      id: string;
      account_masked: string;
      txn_date: string | Date;
      amount: number;
      counterparty: string;
      status: string;
      matched_payment_id: string | null;
    }>(
      `SELECT id, account_masked, txn_date, amount, counterparty, status, matched_payment_id
         FROM bank_sync_transactions
        WHERE tenant_id = $1 AND date_trunc('month', txn_date)::date = $2::date
        ORDER BY txn_date DESC, created_at DESC`,
      [session.tenantId, `${month}-01`],
    );
    const exports = await db.query<{
      id: string;
      office_code: string;
      period_month: string | Date;
      item_count: number;
      total_sessions: number;
      total_amount: number;
      created_at: string | Date;
    }>(
      `SELECT id, office_code, period_month, item_count, total_sessions, total_amount, created_at
         FROM edu_claim_exports
        WHERE tenant_id = $1 AND period_month = $2::date
        ORDER BY created_at DESC`,
      [session.tenantId, `${month}-01`],
    );
    const rows = txns.rows.map((t) => ({
      id: t.id,
      accountMasked: t.account_masked,
      txnDate: typeof t.txn_date === "string" ? t.txn_date : new Date(t.txn_date).toISOString().slice(0, 10),
      amount: t.amount,
      counterparty: t.counterparty,
      status: t.status,
      matchedPaymentId: t.matched_payment_id,
    }));
    return {
      month,
      txns: rows,
      unmatched: rows.filter((r) => r.status === "unmatched").length,
      matched: rows.filter((r) => r.status === "matched").length,
      exports: exports.rows.map((e) => ({
        id: e.id,
        officeCode: e.office_code,
        periodMonth: typeof e.period_month === "string" ? e.period_month.slice(0, 7) : new Date(e.period_month).toISOString().slice(0, 7),
        itemCount: e.item_count,
        totalSessions: e.total_sessions,
        totalAmount: e.total_amount,
        createdAt: new Date(e.created_at).toISOString(),
      })),
    };
  });
}

export type EduClaimExportDetail = {
  id: string;
  officeCode: string;
  periodMonth: string;
  itemCount: number;
  totalSessions: number;
  totalAmount: number;
  createdAt: string;
  rows: EduClaimRow[];
  orgName: string;
  representativeName: string;
  providerRegNo: string;
  businessRegNo: string;
  address: string;
};

/** 교육청 청구 서식 단건 상세 조회 (전용 인쇄 뷰용). owner/manager 전용. */
export async function getEduClaimExportDetail(
  session: Session,
  id: string,
): Promise<EduClaimExportDetail | null> {
  if (session.role !== "owner" && session.role !== "manager") return null;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return null;

  return withSession(session, async (db) => {
    const [expRes, orgRes, tenantRes] = await Promise.all([
      db.query<{
        id: string;
        office_code: string;
        period_month: string | Date;
        item_count: number;
        total_sessions: number;
        total_amount: number;
        payload: { rows?: unknown[] } | null;
        created_at: string | Date;
      }>(
        `SELECT id, office_code, period_month, item_count, total_sessions, total_amount, payload, created_at
         FROM edu_claim_exports
         WHERE tenant_id = $1 AND id = $2
         LIMIT 1`,
        [session.tenantId, id],
      ),
      db.query<{
        org_name: string | null;
        representative_name: string | null;
        provider_reg_no: string | null;
        business_reg_no: string | null;
        address: string | null;
      }>(
        `SELECT org_name, representative_name, provider_reg_no, business_reg_no, address
         FROM org_profile
         WHERE tenant_id = $1
         LIMIT 1`,
        [session.tenantId],
      ),
      db.query<{ name: string }>(
        `SELECT name FROM tenants WHERE id = $1 LIMIT 1`,
        [session.tenantId],
      ),
    ]);

    const row = expRes.rows[0];
    if (!row) return null;

    const rawRows = Array.isArray(row.payload?.rows) ? row.payload.rows : [];
    const periodMonth =
      typeof row.period_month === "string"
        ? row.period_month.slice(0, 7)
        : new Date(row.period_month).toISOString().slice(0, 7);

    const rows: EduClaimRow[] = rawRows
      .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === "object"))
      .map((r) => ({
        officeCode: typeof r.officeCode === "string" ? r.officeCode : row.office_code,
        periodMonth: typeof r.periodMonth === "string" ? r.periodMonth : periodMonth,
        clientName: typeof r.clientName === "string" ? r.clientName : "—",
        sessions: Number(r.sessions ?? 0),
        amount: Number(r.amount ?? 0),
      }));

    const org = orgRes.rows[0];
    const tenantName = tenantRes.rows[0]?.name?.trim() || "제공기관";

    return {
      id: row.id,
      officeCode: row.office_code,
      periodMonth,
      itemCount: row.item_count,
      totalSessions: row.total_sessions,
      totalAmount: row.total_amount,
      createdAt: new Date(row.created_at).toISOString(),
      rows,
      orgName: org?.org_name?.trim() || tenantName,
      representativeName: org?.representative_name?.trim() || "",
      providerRegNo: org?.provider_reg_no?.trim() || "",
      businessRegNo: org?.business_reg_no?.trim() || "",
      address: org?.address?.trim() || "",
    };
  });
}

/** 교육청 청구 서식 생성(mock): 결제 원장을 교육청 바우처 사업 기준으로 집계해 제출 이력으로 저장. */
export async function createEduExport(
  session: Session,
  officeCode: string,
  month: string,
): Promise<{ ok: true; summary: EduClaimSummary } | { ok: false; error: string }> {
  if (session.role !== "owner" && session.role !== "manager") return { ok: false, error: "owner_only" };
  if (!officeCode.trim()) return { ok: false, error: "invalid_office" };
  if (!/^\d{4}-\d{2}$/.test(month)) return { ok: false, error: "invalid_month" };
  return withSession(session, async (db) => {
    // 교육청 바우처 사업(code edu_office)에 연결된 서비스 이용분만 대상으로 한다.
    const rows = await db.query<{
      name: string;
      sessions: string;
      amount: string;
    }>(
      `SELECT c.name, count(*)::text AS sessions, sum(p.amount)::text AS amount
         FROM payments p
         JOIN clients c ON c.id = p.client_id AND c.tenant_id = p.tenant_id
        WHERE p.tenant_id = $1
          AND date_trunc('month', p.paid_on)::date = $2::date
        GROUP BY c.name ORDER BY c.name`,
      [session.tenantId, `${month}-01`],
    );
    const claimRows: EduClaimRow[] = rows.rows.map((r) => ({
      officeCode: officeCode.trim(),
      periodMonth: month,
      clientName: maskClientName(r.name),
      sessions: Number(r.sessions),
      amount: Number(r.amount),
    }));
    const summary = aggregateEduClaim(claimRows, officeCode.trim(), month);
    await db.query(
      `INSERT INTO edu_claim_exports
         (tenant_id, office_code, period_month, item_count, total_sessions, total_amount, payload, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (tenant_id, office_code, period_month)
       DO UPDATE SET item_count = EXCLUDED.item_count,
                     total_sessions = EXCLUDED.total_sessions,
                     total_amount = EXCLUDED.total_amount,
                     payload = EXCLUDED.payload,
                     created_by = EXCLUDED.created_by,
                     created_at = now()`,
      [
        session.tenantId,
        officeCode.trim(),
        `${month}-01`,
        summary.itemCount,
        summary.totalSessions,
        summary.totalAmount,
        JSON.stringify({ rows: summary.rows }),
        session.userId,
      ],
    );
    return { ok: true, summary };
  });
}

export type GuardianSummary = {
  appointments: { id: string; clientName: string; startAt: string; kind: string }[];
  reports: { id: string; kind: string; status: string; periodStart: string; periodEnd: string }[];
  missions: { id: string; title: string; status: string; clientName: string }[];
  signature: {
    clientId: string | null;
    monthKey: string;
    signedAt: string | null;
    signerName: string | null;
    signatureDataUrl: string | null;
    signatureSha256: string | null;
    contentSha256: string | null;
  };
};

/** 보호자 앱 PWA 포털 요약: 일정·리포트·미션·전자서명 통합 뷰 (mock/로컬). */
export async function getGuardianSummary(session: Session): Promise<GuardianSummary> {
  return withSession(session, async (db) => {
    const appts = await db.query<{ id: string; name: string; start_at: string | Date; kind: string }>(
      `SELECT a.id, c.name, a.start_at, a.kind
         FROM appointments a
         JOIN clients c ON c.id = a.client_id AND c.tenant_id = a.tenant_id
        WHERE a.tenant_id = $1 AND a.start_at >= now() - interval '1 day'
        ORDER BY a.start_at LIMIT 10`,
      [session.tenantId],
    );
    const reports = await db.query<{
      id: string;
      kind: string;
      status: string;
      period_start: string | Date;
      period_end: string | Date;
    }>(
      `SELECT id, kind, status, period_start, period_end
         FROM report_documents
        WHERE tenant_id = $1 AND status IN ('approved', 'published')
        ORDER BY created_at DESC LIMIT 5`,
      [session.tenantId],
    );
    const missions = await db.query<{ id: string; title: string; status: string; name: string }>(
      `SELECT pm.id, pm.title, pm.status, c.name
         FROM play_missions pm
         JOIN clients c ON c.id = pm.client_id AND c.tenant_id = pm.tenant_id
        WHERE pm.tenant_id = $1
        ORDER BY pm.created_at DESC LIMIT 10`,
      [session.tenantId],
    );
    const monthKey = new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 7);
    const clientRow = await db.query<{ id: string }>(
      `SELECT id FROM clients WHERE tenant_id = $1 AND status = 'active' ORDER BY name LIMIT 1`,
      [session.tenantId],
    );
    const clientId = clientRow.rows[0]?.id ?? null;
    const sig = clientId
      ? await db.query<{
          signed_at: string | Date | null;
          signer_name: string | null;
          signature_data_url: string | null;
          signature_sha256: string | null;
          content_sha256: string | null;
        }>(
          `SELECT signed_at,
                  payload->>'signerName' AS signer_name,
                  signature_data_url,
                  signature_sha256,
                  content_sha256
             FROM guardian_signatures
            WHERE tenant_id = $1 AND client_id = $2 AND month_key = $3
            ORDER BY signed_at DESC LIMIT 1`,
          [session.tenantId, clientId, monthKey],
        )
      : { rows: [] };
    const iso = (v: string | Date) => new Date(v).toISOString();
    return {
      appointments: appts.rows.map((a) => ({
        id: a.id,
        clientName: a.name,
        startAt: iso(a.start_at),
        kind: a.kind,
      })),
      reports: reports.rows.map((r) => ({
        id: r.id,
        kind: r.kind,
        status: r.status,
        periodStart: iso(r.period_start).slice(0, 10),
        periodEnd: iso(r.period_end).slice(0, 10),
      })),
      missions: missions.rows.map((mi) => ({
        id: mi.id,
        title: mi.title,
        status: mi.status,
        clientName: mi.name,
      })),
      signature: {
        clientId,
        monthKey,
        signedAt: sig.rows[0]?.signed_at ? iso(sig.rows[0].signed_at) : null,
        signerName: sig.rows[0]?.signer_name ?? null,
        signatureDataUrl: sig.rows[0]?.signature_data_url ?? null,
        signatureSha256: sig.rows[0]?.signature_sha256 ?? null,
        contentSha256: sig.rows[0]?.content_sha256 ?? null,
      },
    };
  });
}

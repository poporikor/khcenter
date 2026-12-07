import type { Session } from "./auth";
import { withSession } from "./db";
import type { ServiceGrade } from "./service-profile-rules";
import { voucherExpiryState, type VoucherExpiryState } from "./voucher-rules";

export type VoucherHistory = {
  id: string;
  actorName: string;
  action: string;
  summary: string;
  createdAt: Date;
};

export type VoucherAccount = {
  id: string;
  registrationId: string;
  serviceTypeId: string;
  serviceName: string;
  badgeKey: string;
  gradeCode: string;
  gradeLabel: string;
  incomeBasis: string;
  governmentSupport: number;
  selfPay: number;
  periodStart: string;
  periodEnd: string;
  monthlyLimit: number;
  termLimit: number | null;
  remainingSessions: number;
  expiresOn: string;
  expiryState: VoucherExpiryState;
  history: VoucherHistory[];
};

export type VoucherCandidate = {
  registrationId: string;
  serviceTypeId: string;
  serviceName: string;
  badgeKey: string;
  profileVersionId: string | null;
  monthlyLimit: number | null;
  termLimit: number | null;
  grades: ServiceGrade[];
};

export type ClientVoucherData = {
  clientName: string;
  accounts: VoucherAccount[];
  candidates: VoucherCandidate[];
};

const kstToday = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

export async function getClientVoucherData(
  session: Session,
  clientId: string,
): Promise<ClientVoucherData | null> {
  return withSession(session, async (db) => {
    const client = await db.query<{ name: string }>("SELECT name FROM clients WHERE id = $1", [
      clientId,
    ]);
    if (!client.rows[0]) return null;

    const rows = await db.query<{
      registration_id: string;
      service_type_id: string;
      service_name: string;
      badge_key: string;
      profile_version_id: string | null;
      monthly_session_limit: number | null;
      term_session_limit: number | null;
      grade_table: ServiceGrade[] | null;
      account_id: string | null;
      grade_code: string | null;
      grade_label: string | null;
      income_basis: string | null;
      government_support: number | null;
      self_pay: number | null;
      period_start: string | null;
      period_end: string | null;
      monthly_limit: number | null;
      term_limit: number | null;
      remaining_sessions: number | null;
      expires_on: string | null;
    }>(
      `SELECT
         r.id AS registration_id, r.service_type_id, st.name AS service_name, st.badge_key,
         v.id AS profile_version_id, v.grade_table, v.monthly_session_limit, v.term_session_limit,
         va.id AS account_id, va.grade_code, va.grade_label, va.income_basis,
         va.government_support, va.self_pay,
         to_char(va.period_start, 'YYYY-MM-DD') AS period_start,
         to_char(va.period_end, 'YYYY-MM-DD') AS period_end,
         va.monthly_limit, va.term_limit, va.remaining_sessions,
         to_char(va.expires_on, 'YYYY-MM-DD') AS expires_on
       FROM client_service_registrations r
       JOIN service_types st ON st.id = r.service_type_id AND st.tenant_id = r.tenant_id
       LEFT JOIN LATERAL (
         SELECT pv.id, pv.grade_table, pv.monthly_session_limit, pv.term_session_limit
         FROM service_profile_versions pv
         WHERE pv.service_type_id = r.service_type_id
           AND pv.tenant_id = r.tenant_id
           AND pv.effective_from <= (now() AT TIME ZONE 'Asia/Seoul')::date
         ORDER BY pv.effective_from DESC, pv.version DESC
         LIMIT 1
       ) v ON true
       LEFT JOIN voucher_accounts va
         ON va.registration_id = r.id AND va.tenant_id = r.tenant_id
       WHERE r.client_id = $1 AND r.status = 'active'
       ORDER BY st.sort_order, st.name`,
      [clientId],
    );

    const accountIds = rows.rows.map((row) => row.account_id).filter((id): id is string => !!id);
    const history =
      accountIds.length > 0
        ? await db.query<{
            id: string;
            entity_id: string;
            actor_name: string;
            action: string;
            summary: string;
            created_at: Date;
          }>(
            `SELECT id, entity_id, actor_name, action, summary, created_at
             FROM audit_logs
             WHERE entity = 'voucher_account' AND entity_id = ANY($1::uuid[])
             ORDER BY created_at DESC`,
            [accountIds],
          )
        : { rows: [] };
    const historyByAccount = new Map<string, VoucherHistory[]>();
    for (const entry of history.rows) {
      const list = historyByAccount.get(entry.entity_id) ?? [];
      if (list.length >= 5) continue;
      list.push({
        id: entry.id,
        actorName: entry.actor_name,
        action: entry.action,
        summary: entry.summary,
        createdAt: entry.created_at,
      });
      historyByAccount.set(entry.entity_id, list);
    }

    const today = kstToday();
    const accounts: VoucherAccount[] = [];
    const candidates: VoucherCandidate[] = [];
    for (const row of rows.rows) {
      if (!row.account_id) {
        candidates.push({
          registrationId: row.registration_id,
          serviceTypeId: row.service_type_id,
          serviceName: row.service_name,
          badgeKey: row.badge_key,
          profileVersionId: row.profile_version_id,
          monthlyLimit: row.monthly_session_limit,
          termLimit: row.term_session_limit,
          grades: row.grade_table ?? [],
        });
        continue;
      }
      accounts.push({
        id: row.account_id,
        registrationId: row.registration_id,
        serviceTypeId: row.service_type_id,
        serviceName: row.service_name,
        badgeKey: row.badge_key,
        gradeCode: row.grade_code ?? "",
        gradeLabel: row.grade_label ?? "",
        incomeBasis: row.income_basis ?? "",
        governmentSupport: row.government_support ?? 0,
        selfPay: row.self_pay ?? 0,
        periodStart: row.period_start ?? "",
        periodEnd: row.period_end ?? "",
        monthlyLimit: row.monthly_limit ?? 0,
        termLimit: row.term_limit,
        remainingSessions: row.remaining_sessions ?? 0,
        expiresOn: row.expires_on ?? "",
        expiryState: voucherExpiryState(
          row.expires_on ?? "",
          row.remaining_sessions ?? 0,
          today,
        ),
        history: historyByAccount.get(row.account_id) ?? [],
      });
    }

    return { clientName: client.rows[0].name, accounts, candidates };
  });
}

export type LowBalanceVoucher = {
  clientId: string;
  clientName: string;
  serviceName: string;
  badgeKey: string;
  remainingSessions: number;
  expiresOn: string;
  expiryState: VoucherExpiryState;
};

export async function listLowBalanceVouchers(
  session: Session,
  threshold = 2,
): Promise<LowBalanceVoucher[]> {
  return withSession(session, async (db) => {
    const result = await db.query<{
      client_id: string;
      client_name: string;
      service_name: string;
      badge_key: string;
      remaining_sessions: number;
      expires_on: string;
    }>(
      `SELECT c.id AS client_id, c.name AS client_name, st.name AS service_name, st.badge_key,
              va.remaining_sessions, to_char(va.expires_on, 'YYYY-MM-DD') AS expires_on
       FROM voucher_accounts va
       JOIN client_service_registrations r
         ON r.id = va.registration_id AND r.tenant_id = va.tenant_id
       JOIN clients c ON c.id = r.client_id AND c.tenant_id = r.tenant_id
       JOIN service_types st ON st.id = r.service_type_id AND st.tenant_id = r.tenant_id
       WHERE va.remaining_sessions <= $1
         AND va.period_end >= (now() AT TIME ZONE 'Asia/Seoul')::date
       ORDER BY va.remaining_sessions, va.expires_on
       LIMIT 10`,
      [threshold],
    );
    const today = kstToday();
    return result.rows.map((row) => ({
      clientId: row.client_id,
      clientName: row.client_name,
      serviceName: row.service_name,
      badgeKey: row.badge_key,
      remainingSessions: row.remaining_sessions,
      expiresOn: row.expires_on,
      expiryState: voucherExpiryState(row.expires_on, row.remaining_sessions, today),
    }));
  });
}

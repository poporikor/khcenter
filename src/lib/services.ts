import type { Session } from "./auth";
import { withSession } from "./db";

export type ServiceCategory = "voucher" | "local" | "edu" | "school" | "private";
export type BillingCycle = "evoucher_3period" | "monthly" | "term" | "immediate";
export type ServiceRegistrationStatus = "active" | "pending" | "rejected" | "ended";
export type ExceptionStatus = "none" | "pending" | "approved" | "rejected";

export type ServiceType = {
  id: string;
  code: string;
  name: string;
  category: ServiceCategory;
  settlementUnit: "per_session";
  billingCycle: BillingCycle;
  badgeKey: string;
  sortOrder: number;
};

export type ServiceArea = {
  code: string;
  label: string;
  sortOrder: number;
};

export type ServiceRegistration = {
  id: string;
  serviceTypeId: string;
  serviceName: string;
  serviceCode: string;
  area: string | null;
  areaLabel: string | null;
  areaMemo: string | null;
  status: ServiceRegistrationStatus;
  startedOn: string;
  endedOn: string | null;
  exceptionStatus: ExceptionStatus;
  exceptionReason: string | null;
  exceptionEvidence: string | null;
  requestedByName: string | null;
  decidedByName: string | null;
  billingCycle: BillingCycle;
  badgeKey: string;
};

export const SERVICE_STATUS_LABEL: Record<ServiceRegistrationStatus, string> = {
  active: "이용 중",
  pending: "승인 대기",
  rejected: "거절됨",
  ended: "종료",
};

export const EXCEPTION_STATUS_LABEL: Record<Exclude<ExceptionStatus, "none">, string> = {
  pending: "예외 승인 대기",
  approved: "예외 승인",
  rejected: "예외 거절",
};

export const BILLING_CYCLE_LABEL: Record<BillingCycle, string> = {
  evoucher_3period: "3구간 청구",
  monthly: "월 청구",
  term: "학기 청구",
  immediate: "수납 즉시",
};

type ServiceTypeRow = {
  id: string;
  code: string;
  name: string;
  category: ServiceCategory;
  settlement_unit: "per_session";
  billing_cycle: BillingCycle;
  badge_key: string;
  sort_order: number;
};

type RegistrationRow = {
  id: string;
  service_type_id: string;
  service_name: string;
  service_code: string;
  area: string | null;
  area_label: string | null;
  area_memo: string | null;
  status: ServiceRegistrationStatus;
  started_on: string;
  ended_on: string | null;
  exception_status: ExceptionStatus;
  exception_reason: string | null;
  exception_evidence: string | null;
  requested_by_name: string | null;
  decided_by_name: string | null;
  billing_cycle: BillingCycle;
  badge_key: string;
};

export async function listServiceAreas(session: Session): Promise<ServiceArea[]> {
  return withSession(session, async (db) => {
    const result = await db.query<{ code: string; label: string; sort_order: number }>(
      `SELECT code, label, sort_order
       FROM service_areas
       WHERE active
       ORDER BY sort_order, label`,
    );
    return result.rows.map((row) => ({
      code: row.code,
      label: row.label,
      sortOrder: row.sort_order,
    }));
  });
}

export async function listServiceTypes(session: Session): Promise<ServiceType[]> {
  return withSession(session, async (db) => {
    const result = await db.query<ServiceTypeRow>(
      `SELECT id, code, name, category, settlement_unit, billing_cycle, badge_key, sort_order
       FROM service_types
       WHERE active
       ORDER BY sort_order, name`,
    );
    return result.rows.map((row) => ({
      id: row.id,
      code: row.code,
      name: row.name,
      category: row.category,
      settlementUnit: row.settlement_unit,
      billingCycle: row.billing_cycle,
      badgeKey: row.badge_key,
      sortOrder: row.sort_order,
    }));
  });
}

export async function listClientServiceRegistrations(
  session: Session,
  clientId: string,
): Promise<ServiceRegistration[]> {
  return withSession(session, async (db) => {
    const result = await db.query<RegistrationRow>(
      `SELECT
         r.id, r.service_type_id, t.name AS service_name, t.code AS service_code,
         r.area, a.label AS area_label, r.area_memo, r.status,
         to_char(r.started_on, 'YYYY-MM-DD') AS started_on,
         to_char(r.ended_on, 'YYYY-MM-DD') AS ended_on,
         r.exception_status, r.exception_reason, r.exception_evidence,
         ru.name AS requested_by_name, du.name AS decided_by_name,
         t.billing_cycle, t.badge_key
       FROM client_service_registrations r
       JOIN service_types t ON t.id = r.service_type_id AND t.tenant_id = r.tenant_id
       LEFT JOIN service_areas a ON a.tenant_id = r.tenant_id AND a.code = r.area
       LEFT JOIN users ru ON ru.id = r.requested_by AND ru.tenant_id = r.tenant_id
       LEFT JOIN users du ON du.id = r.decided_by AND du.tenant_id = r.tenant_id
       WHERE r.client_id = $1
       ORDER BY t.sort_order, r.created_at`,
      [clientId],
    );
    return result.rows.map((row) => ({
      id: row.id,
      serviceTypeId: row.service_type_id,
      serviceName: row.service_name,
      serviceCode: row.service_code,
      area: row.area,
      areaLabel: row.area_label,
      areaMemo: row.area_memo,
      status: row.status,
      startedOn: row.started_on,
      endedOn: row.ended_on,
      exceptionStatus: row.exception_status,
      exceptionReason: row.exception_reason,
      exceptionEvidence: row.exception_evidence,
      requestedByName: row.requested_by_name,
      decidedByName: row.decided_by_name,
      billingCycle: row.billing_cycle,
      badgeKey: row.badge_key,
    }));
  });
}

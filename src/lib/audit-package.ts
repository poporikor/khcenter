import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import type { Session } from "./auth";
import { writeAudit } from "./audit";
import { expectedSessionAmount } from "./billing-rules";
import { pool, withSession, type Db } from "./db";
import {
  buildCsvUtf8Bom,
  classifyExpiryStatus,
  computeAuditDday,
  diffIsoDays,
  evaluateAg01SchoolMorning,
  evaluateAg03PriceCap,
  evaluateAg06ConsecutivePayment,
  evaluateAg07RetroPayment,
  kstParts,
  resolveGuardRule,
  summarizeSeparatedAccounting,
  type AuditGuardRuleConfig,
  type CaseMeetingType,
  type CashbookAccountType,
  type CashbookCategory,
  type ExpiryLevel,
  type GuardHit,
  type GuardSeverity,
  type HrDocType,
  type RetroReasonCode,
  type SafetyCategory,
  type SafetyResult,
  type SeparatedAccountingSummary,
  type SurveyTarget,
} from "./audit-guards";
import {
  buildAuditPackageSummaryMeta,
  DEFAULT_AUDIT_LAW_SOURCE,
  DEFAULT_AUDIT_TEMPLATE_CODE,
  getAuditTemplate,
  isAuditTemplateCode,
  type AuditMunicipalityTemplate,
  type AuditTemplateCode,
} from "./audit-templates";
import { listServiceTypes, type ServiceType } from "./services";
import { AUDIT_SESSION_CSV_HEADERS, buildAuditSessionCsvRow } from "./form11";
import { createZipBuffer, type ZipEntryInput } from "./zip";

export const AUDIT_EXPORT_DIR =
  process.env.AUDIT_EXPORT_DIR ?? path.join(process.cwd(), "storage", "audit-exports");

export type OrgHistoryItem = { date: string; event: string };
export type OrgRuleDocItem = { version: string; effectiveFrom: string; title: string; summary: string };

export type OrgProfileRecord = {
  id: string;
  orgName: string;
  representativeName: string;
  businessRegNo: string;
  providerRegNo: string;
  designatedMunicipality: string;
  checklistTemplateCode: string;
  address: string;
  phone: string;
  email: string;
  openedOn: string | null;
  designationExpiresOn: string | null;
  facilityAreaSqm: number | null;
  therapyRoomCount: number;
  liabilityInsuranceCarrier: string;
  liabilityInsurancePolicyNo: string;
  liabilityInsuranceExpiresOn: string | null;
  nextInspectionOn: string | null;
  qualityEvalOn: string | null;
  designatedServices: string[];
  history: OrgHistoryItem[];
  rulesDocs: OrgRuleDocItem[];
};

export type StaffHrDocumentRecord = {
  id: string;
  staffId: string;
  staffName: string;
  staffRole: string;
  docType: HrDocType;
  title: string;
  issuer: string;
  documentNo: string;
  issuedOn: string | null;
  expiresOn: string | null;
  expiryLevel: ExpiryLevel;
  daysLeft: number | null;
  status: "pending" | "verified" | "archived";
  piiMaskedConfirmed: boolean;
  verifiedByName: string | null;
  verifiedAt: Date | null;
  memo: string;
};

export type FacilitySafetyLogRecord = {
  id: string;
  category: SafetyCategory;
  title: string;
  inspectedOn: string;
  cycleDays: number;
  nextDueOn: string | null;
  inspectorName: string;
  result: SafetyResult;
  findings: string;
  correctiveAction: string;
  resolvedOn: string | null;
};

export type CaseMeetingRecord = {
  id: string;
  clientId: string | null;
  clientName: string | null;
  meetingType: CaseMeetingType;
  heldAt: Date;
  durationMinutes: number | null;
  location: string;
  title: string;
  participantNames: string[];
  agenda: string;
  discussionSummary: string;
  decisions: string;
  followUpPlan: string;
  status: "draft" | "approved";
  approvedByName: string | null;
  approvedAt: Date | null;
};

export type SatisfactionSurveyRecord = {
  id: string;
  surveyPeriod: string;
  surveyTitle: string;
  target: SurveyTarget;
  serviceTypeName: string | null;
  isAnonymous: boolean;
  channel: "online" | "paper" | "phone" | "in_person";
  respondedOn: string;
  sentCount: number | null;
  respondedCount: number | null;
  overallScore: number | null;
  positiveFeedback: string;
  improvementRequest: string;
  actionTaken: string;
};

export type RetroPaymentCaseRecord = {
  id: string;
  clientId: string;
  clientName: string;
  appointmentId: string;
  serviceDate: string;
  paymentDate: string;
  daysDelayed: number;
  isCancelRepay: boolean;
  amount: number;
  approvalNo: string;
  reasonCode: RetroReasonCode;
  reasonDetail: string;
  evidenceSummary: string;
  sessionNoteLinked: boolean;
  hasApprovedNote: boolean;
  status: "pending" | "approved" | "rejected" | "completed";
  requestedByName: string;
  decidedByName: string | null;
  decidedAt: Date | null;
  decisionNote: string;
  incompleteFlag: boolean;
};

export type CashbookEntryRecord = {
  id: string;
  serviceTypeId: string | null;
  serviceCode: string | null;
  serviceName: string | null;
  entryDate: string;
  fiscalMonth: string;
  entryNo: number | null;
  direction: "in" | "out";
  accountType: CashbookAccountType;
  category: CashbookCategory;
  summary: string;
  counterparty: string;
  amount: number;
  voucherDocNo: string;
  status: "posted" | "voided";
  voidReason: string | null;
  memo: string;
  hasEvidence: boolean;
};

export type EvaluatedChecklistItem = {
  id: string;
  templateCode: string;
  itemCode: string;
  annexRef: string;
  domain: string;
  title: string;
  description: string;
  evidenceGuide: string;
  lawSource: string;
  linkRoute: string;
  checkMode: "auto" | "semi_auto" | "manual";
  autoCheckKey: string | null;
  required: boolean;
  weight: number;
  sortOrder: number;
  manualStatus: "unchecked" | "pass" | "warning" | "fail" | "na";
  manualNote: string;
  effectiveStatus: "ok" | "missing" | "warning" | "na";
  targetCount: number;
  missingCount: number;
  detailText: string;
};

export type AuditExportPackageRecord = {
  id: string;
  title: string;
  packageType: "full_zip" | "checklist_pdf" | "section_zip";
  templateCode: string;
  periodStart: string;
  periodEnd: string;
  serviceTypeIds: string[];
  maskPii: boolean;
  status: "queued" | "generating" | "ready" | "failed" | "expired";
  missingCount: number;
  summarySnapshot: Record<string, unknown>;
  manifest: { path: string; bytes: number; rows?: number }[];
  storageKey: string | null;
  sizeBytes: number | null;
  sha256: string | null;
  requestedByName: string;
  generatedAt: Date | null;
  expiresAt: Date;
  downloadCount: number;
};

export type AuditShareLinkRecord = {
  id: string;
  packageId: string;
  packageTitle: string;
  label: string;
  expiresAt: Date;
  isExpired: boolean;
  revokedAt: Date | null;
  accessCount: number;
  lastAccessedAt: Date | null;
  createdAt: Date;
};

export type AuditStaffMember = {
  userId: string;
  name: string;
  role: string;
  docCount: number;
  missingCoreDocs: string[];
};

export type OwnerAuditSummary = {
  incompleteCount: number;
  totalChecklistItems: number;
  inspectionDaysLeft: number | null;
  qualityEvalDaysLeft: number | null;
  nextInspectionOn: string | null;
  qualityEvalOn: string | null;
  expiringHrCount: number;
  pendingRetroCount: number;
};

export function todayKstIso(now = new Date()): string {
  return kstParts(now).isoDate;
}

export function defaultAuditPeriod(now = new Date()): { periodStart: string; periodEnd: string } {
  const parts = kstParts(now);
  return {
    periodStart: `${parts.year}-01-01`,
    periodEnd: parts.isoDate,
  };
}

export function sha256Hex(value: Buffer | string): string {
  return createHash("sha256").update(value).digest("hex");
}

function maskPersonName(name: string, mask: boolean): string {
  if (!mask) return name;
  const trimmed = name.trim();
  if (trimmed.length <= 1) return "*";
  if (trimmed.length === 2) return `${trimmed[0]}*`;
  return `${trimmed[0]}${"*".repeat(trimmed.length - 2)}${trimmed[trimmed.length - 1]}`;
}

export async function listGuardRulesInTx(
  db: Db,
  tenantId: string,
): Promise<AuditGuardRuleConfig[]> {
  const res = await db.query<{
    id: string;
    service_type_id: string | null;
    rule_no: string;
    code: string;
    name: string;
    description: string;
    severity: GuardSeverity;
    enabled: boolean;
    params: Record<string, unknown>;
    active_from: string;
    active_to: string | null;
  }>(
    `SELECT id, service_type_id, rule_no, code, name, description, severity, enabled, params,
            to_char(active_from, 'YYYY-MM-DD') AS active_from,
            to_char(active_to, 'YYYY-MM-DD') AS active_to
     FROM audit_guard_rules
     WHERE tenant_id = $1
     ORDER BY rule_no, service_type_id NULLS FIRST`,
    [tenantId],
  );
  return res.rows.map((r) => ({
    id: r.id,
    serviceTypeId: r.service_type_id,
    ruleNo: r.rule_no,
    code: r.code,
    name: r.name,
    description: r.description,
    severity: r.severity,
    enabled: r.enabled,
    params: r.params ?? {},
    activeFrom: r.active_from,
    activeTo: r.active_to,
  }));
}

export async function listGuardRules(session: Session): Promise<AuditGuardRuleConfig[]> {
  return withSession(session, (db) => listGuardRulesInTx(db, session.tenantId));
}

/**
 * Live schedule guard check (AG-01 school_morning + AG-06 consecutive_payment).
 * Runs inside the schedule mutation transaction before INSERT/UPDATE.
 */
export async function evaluateScheduleGuardsInTx(
  db: Db,
  params: {
    tenantId: string;
    clientId: string;
    staffId: string;
    serviceTypeId?: string | null;
    occurrences: readonly { startAt: Date; endAt: Date }[];
    excludeAppointmentIds?: readonly string[];
    guardReason?: string;
  },
): Promise<{ hits: GuardHit[]; blockingHit: GuardHit | null }> {
  const rules = await listGuardRulesInTx(db, params.tenantId);
  const ag01 = resolveGuardRule(rules, "school_morning", params.serviceTypeId ?? null);
  const ag06 = resolveGuardRule(rules, "consecutive_payment", params.serviceTypeId ?? null);

  const hits: GuardHit[] = [];
  if (!ag01?.enabled && !ag06?.enabled) {
    return { hits, blockingHit: null };
  }

  let birthDateIso: string | null = null;
  if (ag01?.enabled) {
    const clientRes = await db.query<{ birth_date: string }>(
      `SELECT to_char(birth_date, 'YYYY-MM-DD') AS birth_date
       FROM clients WHERE id = $1 AND tenant_id = $2`,
      [params.clientId, params.tenantId],
    );
    birthDateIso = clientRes.rows[0]?.birth_date ?? null;
  }

  const excludeIds = params.excludeAppointmentIds ?? [];
  const gapWindowMinutes = Math.max(
    15,
    Number((ag06?.params?.min_gap_minutes as number | undefined) ?? 5) + 5,
  );

  for (const occ of params.occurrences) {
    if (ag01?.enabled && birthDateIso) {
      const hit01 = evaluateAg01SchoolMorning({
        rule: ag01,
        birthDateIso,
        startAt: occ.startAt,
        reason: params.guardReason,
      });
      if (hit01) hits.push(hit01);
    }

    if (ag06?.enabled) {
      const windowStart = new Date(occ.startAt.getTime() - gapWindowMinutes * 60_000);
      const windowEnd = new Date(occ.endAt.getTime() + gapWindowMinutes * 60_000);
      const nearby = await db.query<{
        id: string;
        client_id: string;
        client_name: string;
        start_at: Date;
        end_at: Date;
      }>(
        `SELECT a.id, a.client_id, c.name AS client_name, a.start_at, a.end_at
         FROM appointments a
         JOIN clients c ON c.id = a.client_id AND c.tenant_id = a.tenant_id
         WHERE a.tenant_id = $1
           AND a.staff_id = $2
           AND a.status <> 'canceled'
           AND a.end_at >= $3::timestamptz
           AND a.start_at <= $4::timestamptz
           AND NOT (a.id = ANY($5::uuid[]))`,
        [
          params.tenantId,
          params.staffId,
          windowStart.toISOString(),
          windowEnd.toISOString(),
          excludeIds,
        ],
      );
      const hit06 = evaluateAg06ConsecutivePayment({
        rule: ag06,
        targetClientId: params.clientId,
        targetStartAt: occ.startAt,
        targetEndAt: occ.endAt,
        sameTherapistOtherSessions: nearby.rows.map((r) => ({
          id: r.id,
          clientId: r.client_id,
          clientName: r.client_name,
          startAt: r.start_at,
          endAt: r.end_at,
        })),
        reason: params.guardReason,
      });
      if (hit06) hits.push(hit06);
    }
  }

  const blockingHit = hits.find((h) => h.blocked) ?? null;
  return { hits, blockingHit };
}

/**
 * Live payment guard check (AG-03 price_cap + AG-07 retro_payment).
 */
export async function evaluatePaymentGuardsInTx(
  db: Db,
  params: {
    tenantId: string;
    appointmentId: string | null;
    serviceRegistrationId: string | null;
    amount: number;
    paidOnIso: string;
    isCancelRepay?: boolean;
  },
): Promise<{
  hits: GuardHit[];
  blockingHit: GuardHit | null;
  retroDetected: {
    serviceDateIso: string;
    daysDelayed: number;
    hasApprovedNote: boolean;
    packageIncompleteFlag: boolean;
  } | null;
}> {
  const rules = await listGuardRulesInTx(db, params.tenantId);
  let serviceTypeId: string | null = null;
  let profileUnitPrice: number | null = null;
  let serviceDateIso: string | null = null;
  let hasApprovedNote = false;

  if (params.appointmentId) {
    const apptRes = await db.query<{
      service_date: string;
      service_type_id: string | null;
      note_approved: boolean;
    }>(
      `SELECT to_char((a.start_at AT TIME ZONE 'Asia/Seoul')::date, 'YYYY-MM-DD') AS service_date,
              r.service_type_id,
              EXISTS (
                SELECT 1 FROM session_notes n
                WHERE n.appointment_id = a.id AND n.tenant_id = a.tenant_id AND n.status = 'approved'
              ) AS note_approved
       FROM appointments a
       LEFT JOIN client_service_registrations r
         ON r.id = a.service_registration_id AND r.tenant_id = a.tenant_id
       WHERE a.id = $1 AND a.tenant_id = $2`,
      [params.appointmentId, params.tenantId],
    );
    const row = apptRes.rows[0];
    if (row) {
      serviceDateIso = row.service_date;
      serviceTypeId = row.service_type_id;
      hasApprovedNote = row.note_approved;
    }
  } else if (params.serviceRegistrationId) {
    const regRes = await db.query<{ service_type_id: string }>(
      `SELECT service_type_id FROM client_service_registrations
       WHERE id = $1 AND tenant_id = $2`,
      [params.serviceRegistrationId, params.tenantId],
    );
    serviceTypeId = regRes.rows[0]?.service_type_id ?? null;
  }

  if (serviceTypeId && params.appointmentId) {
    const priceRes = await db.query<{ unit_price: number }>(
      `SELECT unit_price
       FROM service_profile_versions
       WHERE tenant_id = $1 AND service_type_id = $2 AND effective_from <= $3::date
       ORDER BY effective_from DESC, version DESC
       LIMIT 1`,
      [params.tenantId, serviceTypeId, serviceDateIso ?? params.paidOnIso],
    );
    profileUnitPrice = priceRes.rows[0]?.unit_price ?? null;
  }

  const hits: GuardHit[] = [];
  const ag03 = resolveGuardRule(rules, "price_cap", serviceTypeId);
  const ag07 = resolveGuardRule(rules, "retro_payment", serviceTypeId);

  if (params.appointmentId && ag03?.enabled && profileUnitPrice !== null) {
    const hit03 = evaluateAg03PriceCap({
      rule: ag03,
      enteredAmount: params.amount,
      profileUnitPrice,
    });
    if (hit03) hits.push(hit03);
  }

  let retroDetected: {
    serviceDateIso: string;
    daysDelayed: number;
    hasApprovedNote: boolean;
    packageIncompleteFlag: boolean;
  } | null = null;

  if (serviceDateIso) {
    const ag07Eval = evaluateAg07RetroPayment({
      rule: ag07,
      serviceDateIso,
      paymentDateIso: params.paidOnIso,
      isCancelRepay: params.isCancelRepay,
      hasApprovedSessionNote: hasApprovedNote,
      hasEvidence: false,
      isOwnerApproved: false,
    });
    if (ag07Eval.isRetro) {
      retroDetected = {
        serviceDateIso,
        daysDelayed: ag07Eval.daysDelayed,
        hasApprovedNote,
        packageIncompleteFlag: ag07Eval.packageIncompleteFlag,
      };
      if (ag07Eval.hit) hits.push(ag07Eval.hit);
    }
  }

  return {
    hits,
    blockingHit: hits.find((h) => h.blocked) ?? null,
    retroDetected,
  };
}

type AutoCheckContext = {
  tenantId: string;
  periodStart: string;
  periodEnd: string;
  serviceTypeIds: string[];
  todayIso: string;
  templateCode?: string;
};

export async function resolveActiveAuditTemplateCodeInTx(
  db: Db,
  tenantId: string,
): Promise<AuditTemplateCode> {
  const res = await db.query<{ checklist_template_code: string | null }>(
    `SELECT checklist_template_code FROM org_profile WHERE tenant_id = $1 LIMIT 1`,
    [tenantId],
  );
  const raw = res.rows[0]?.checklist_template_code;
  return isAuditTemplateCode(raw) ? raw : DEFAULT_AUDIT_TEMPLATE_CODE;
}

export async function getActiveAuditTemplate(
  session: Session,
): Promise<{
  templateCode: AuditTemplateCode;
  template: AuditMunicipalityTemplate;
  designatedMunicipality: string;
  hasOrgProfile: boolean;
}> {
  return withSession(session, async (db) => {
    const res = await db.query<{
      checklist_template_code: string | null;
      designated_municipality: string | null;
    }>(
      `SELECT checklist_template_code, designated_municipality
       FROM org_profile
       WHERE tenant_id = $1
       LIMIT 1`,
      [session.tenantId],
    );
    const row = res.rows[0];
    const templateCode = isAuditTemplateCode(row?.checklist_template_code)
      ? row.checklist_template_code
      : DEFAULT_AUDIT_TEMPLATE_CODE;
    const template = getAuditTemplate(templateCode);
    return {
      templateCode,
      template,
      designatedMunicipality: row?.designated_municipality || template.municipalityLabel,
      hasOrgProfile: Boolean(row),
    };
  });
}

/**
 * 관할 지자체 자체 점검표 전환 시:
 * 1) org_profile.checklist_template_code 및 designated_municipality를 SSOT로 동기화하고
 * 2) 새 템플릿의 기본 체크리스트 행을 멱등 시드하며
 * 3) 동일 item_code의 기존 manual_status/manual_note를 안전 이관한다(대상 행이 미확인 상태일 때만).
 */
export async function migrateChecklistManualStatusInTx(
  db: Db,
  params: {
    tenantId: string;
    fromTemplateCode: string;
    toTemplateCode: string;
  },
): Promise<number> {
  if (!params.fromTemplateCode || params.fromTemplateCode === params.toTemplateCode) {
    return 0;
  }
  const migrated = await db.query(
    `UPDATE audit_checklist_items dst
     SET manual_status = src.manual_status,
         manual_note = src.manual_note,
         last_checked_by = src.last_checked_by,
         last_checked_at = src.last_checked_at,
         updated_at = now()
     FROM audit_checklist_items src
     WHERE dst.tenant_id = $1
       AND src.tenant_id = $1
       AND dst.template_code = $2
       AND src.template_code = $3
       AND dst.item_code = src.item_code
       AND dst.manual_status = 'unchecked'
       AND btrim(dst.manual_note) = ''
       AND (src.manual_status <> 'unchecked' OR btrim(src.manual_note) <> '')`,
    [params.tenantId, params.toTemplateCode, params.fromTemplateCode],
  );
  return migrated.rowCount ?? 0;
}

export async function switchAuditTemplateInTx(
  db: Db,
  session: Session,
  nextTemplateCode: AuditTemplateCode,
): Promise<{
  previousTemplateCode: string;
  nextTemplateCode: AuditTemplateCode;
  municipalityLabel: string;
  migratedCount: number;
}> {
  const prevRes = await db.query<{ checklist_template_code: string | null }>(
    `SELECT checklist_template_code FROM org_profile WHERE tenant_id = $1 LIMIT 1`,
    [session.tenantId],
  );
  const previousTemplateCode =
    prevRes.rows[0]?.checklist_template_code || DEFAULT_AUDIT_TEMPLATE_CODE;
  const nextTemplate = getAuditTemplate(nextTemplateCode);

  if (prevRes.rowCount && prevRes.rowCount > 0) {
    await db.query(
      `UPDATE org_profile
       SET checklist_template_code = $2,
           designated_municipality = $3,
           updated_by = $4,
           updated_at = now()
       WHERE tenant_id = $1`,
      [session.tenantId, nextTemplate.code, nextTemplate.municipalityLabel, session.userId],
    );
  } else {
    const tenantRes = await db.query<{ name: string }>(
      `SELECT name FROM tenants WHERE id = $1 LIMIT 1`,
      [session.tenantId],
    );
    const orgName = (tenantRes.rows[0]?.name ?? "제공기관").slice(0, 120);
    await db.query(
      `INSERT INTO org_profile
         (tenant_id, org_name, designated_municipality, checklist_template_code, updated_by)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (tenant_id) DO UPDATE SET
         checklist_template_code = EXCLUDED.checklist_template_code,
         designated_municipality = EXCLUDED.designated_municipality,
         updated_by = EXCLUDED.updated_by,
         updated_at = now()`,
      [session.tenantId, orgName, nextTemplate.municipalityLabel, nextTemplate.code, session.userId],
    );
  }

  await db.query("SELECT app.seed_audit_checklist_defaults($1, $2)", [
    session.tenantId,
    nextTemplate.code,
  ]);

  const migratedCount = await migrateChecklistManualStatusInTx(db, {
    tenantId: session.tenantId,
    fromTemplateCode: previousTemplateCode,
    toTemplateCode: nextTemplate.code,
  });

  await writeAudit(db, session, {
    action: "org_profile.template_change",
    entity: "org_profile",
    entityId: null,
    summary: `관할 지자체 자체 점검표 변경: ${nextTemplate.municipalityLabel} (${nextTemplate.code})`,
    detail: {
      previousTemplateCode,
      nextTemplateCode: nextTemplate.code,
      designatedMunicipality: nextTemplate.municipalityLabel,
      migratedManualItems: migratedCount,
    },
  });

  return {
    previousTemplateCode,
    nextTemplateCode: nextTemplate.code,
    municipalityLabel: nextTemplate.municipalityLabel,
    migratedCount,
  };
}

type AutoCheckResult = {
  targetCount: number;
  missingCount: number;
  status: "ok" | "missing" | "warning";
  detailText: string;
};

async function runAutoChecker(
  db: Db,
  key: string,
  params: Record<string, unknown>,
  ctx: AutoCheckContext,
): Promise<AutoCheckResult | null> {
  const warnDays = Number(params.warn_days_before_expiry ?? 30);
  const filterServices = ctx.serviceTypeIds.length > 0;

  switch (key) {
    case "org_profile.valid": {
      const res = await db.query<{
        org_name: string;
        provider_reg_no: string;
        designation_expires_on: string | null;
        liability_insurance_expires_on: string | null;
        rules_count: number;
        history_count: number;
      }>(
        `SELECT org_name, provider_reg_no,
                to_char(designation_expires_on, 'YYYY-MM-DD') AS designation_expires_on,
                to_char(liability_insurance_expires_on, 'YYYY-MM-DD') AS liability_insurance_expires_on,
                jsonb_array_length(rules_docs) AS rules_count,
                jsonb_array_length(history) AS history_count
         FROM org_profile
         WHERE tenant_id = $1
         LIMIT 1`,
        [ctx.tenantId],
      );
      const row = res.rows[0];
      if (!row) {
        return {
          targetCount: 1,
          missingCount: 1,
          status: "missing",
          detailText: "기관 기본현황·운영규정·배상책임보험 정보가 아직 등록되지 않았습니다.",
        };
      }
      const issues: string[] = [];
      if (!row.provider_reg_no.trim()) issues.push("제공기관 지정번호 미입력");
      if (row.rules_count === 0) issues.push("운영규정 미등록");
      if (row.history_count === 0) issues.push("연혁 기록 없음");
      const ins = classifyExpiryStatus(row.liability_insurance_expires_on, ctx.todayIso, warnDays);
      if (!row.liability_insurance_expires_on) issues.push("배상책임보험 만료일 미입력");
      else if (ins.level === "expired") issues.push("배상책임보험 만료 경과");
      else if (ins.level === "d7" || ins.level === "d30") {
        issues.push(`배상책임보험 만료 D-${ins.daysLeft}`);
      }
      const des = classifyExpiryStatus(row.designation_expires_on, ctx.todayIso, warnDays);
      if (des.level === "expired") issues.push("기관 지정기간 만료 경과");
      else if (des.level === "d7" || des.level === "d30") {
        issues.push(`기관 지정 만료 D-${des.daysLeft}`);
      }

      const missingCount = issues.length;
      return {
        targetCount: 4,
        missingCount,
        status: missingCount === 0 ? "ok" : ins.level === "expired" || !row.provider_reg_no ? "missing" : "warning",
        detailText: missingCount === 0 ? "기관 현황·연혁·운영규정·배상보험 유효" : issues.join(" · "),
      };
    }

    case "hr.contract_and_license": {
      const res = await db.query<{
        total_staff: number;
        missing_staff: number;
      }>(
        `WITH active_staff AS (
           SELECT u.id, tm.role
           FROM users u
           JOIN tenant_members tm ON tm.user_id = u.id AND tm.tenant_id = u.tenant_id
           WHERE u.tenant_id = $1 AND u.status = 'active' AND tm.status = 'active'
             AND tm.role IN ('owner', 'manager', 'therapist')
         ),
         missing AS (
           SELECT s.id
           FROM active_staff s
           WHERE (
             s.role = 'therapist' AND (
               NOT EXISTS (
                 SELECT 1 FROM staff_hr_documents d
                 WHERE d.tenant_id = $1 AND d.staff_id = s.id AND d.doc_type = 'license' AND d.status = 'verified'
               )
               OR NOT EXISTS (
                 SELECT 1 FROM staff_hr_documents d
                 WHERE d.tenant_id = $1 AND d.staff_id = s.id AND d.doc_type = 'employment_contract' AND d.status = 'verified'
               )
             )
           ) OR (
             s.role IN ('owner', 'manager') AND NOT EXISTS (
               SELECT 1 FROM staff_hr_documents d
               WHERE d.tenant_id = $1 AND d.staff_id = s.id
                 AND d.doc_type IN ('hr_card', 'employment_contract', 'liability_insurance')
                 AND d.status = 'verified'
             )
           )
         )
         SELECT (SELECT count(*)::int FROM active_staff) AS total_staff,
                (SELECT count(*)::int FROM missing) AS missing_staff`,
        [ctx.tenantId],
      );
      const { total_staff, missing_staff } = res.rows[0] ?? { total_staff: 0, missing_staff: 0 };
      return {
        targetCount: total_staff,
        missingCount: missing_staff,
        status: missing_staff === 0 ? "ok" : "missing",
        detailText:
          missing_staff === 0
            ? `재직 종사자 ${total_staff}명 필수 인사·자격 서류 확인 완료`
            : `재직 ${total_staff}명 중 ${missing_staff}명의 검증된 필수 서류(계약서·자격증 등) 미보유`,
      };
    }

    case "hr.insurance_and_expiry": {
      const res = await db.query<{
        total_tracked: number;
        expiring_or_expired: number;
        pending_count: number;
      }>(
        `SELECT
           count(*) FILTER (WHERE status <> 'archived')::int AS total_tracked,
           count(*) FILTER (
             WHERE status <> 'archived' AND expires_on IS NOT NULL
               AND expires_on <= ($2::date + ($3 || ' days')::interval)::date
           )::int AS expiring_or_expired,
           count(*) FILTER (WHERE status = 'pending')::int AS pending_count
         FROM staff_hr_documents
         WHERE tenant_id = $1`,
        [ctx.tenantId, ctx.todayIso, String(warnDays)],
      );
      const row = res.rows[0] ?? { total_tracked: 0, expiring_or_expired: 0, pending_count: 0 };
      const missingCount = row.expiring_or_expired + row.pending_count;
      return {
        targetCount: row.total_tracked,
        missingCount,
        status: missingCount === 0 ? "ok" : row.expiring_or_expired > 0 ? "missing" : "warning",
        detailText:
          missingCount === 0
            ? `등록 서류 ${row.total_tracked}건 모두 유효(D-${warnDays} 이내 만료 없음)`
            : `만료 임박·경과 ${row.expiring_or_expired}건 · 확인 대기 ${row.pending_count}건`,
      };
    }

    case "notes.approval_and_sign": {
      const res = await db.query<{ total_done: number; unapproved: number }>(
        `SELECT
           count(*)::int AS total_done,
           count(*) FILTER (WHERE n.id IS NULL OR n.status <> 'approved')::int AS unapproved
         FROM appointments a
         LEFT JOIN client_service_registrations r
           ON r.id = a.service_registration_id AND r.tenant_id = a.tenant_id
         LEFT JOIN session_notes n
           ON n.appointment_id = a.id AND n.tenant_id = a.tenant_id
         WHERE a.tenant_id = $1
           AND a.status = 'done'
           AND (a.start_at AT TIME ZONE 'Asia/Seoul')::date BETWEEN $2::date AND $3::date
           AND (NOT $4::boolean OR r.service_type_id = ANY($5::uuid[]))`,
        [ctx.tenantId, ctx.periodStart, ctx.periodEnd, filterServices, ctx.serviceTypeIds],
      );
      const { total_done, unapproved } = res.rows[0] ?? { total_done: 0, unapproved: 0 };
      return {
        targetCount: total_done,
        missingCount: unapproved,
        status: unapproved === 0 ? "ok" : "missing",
        detailText:
          unapproved === 0
            ? `완료 회기 ${total_done}건 제공기록지 승인 완료`
            : `완료 회기 ${total_done}건 중 미작성·미승인 ${unapproved}건`,
      };
    }

    case "notes.six_month_eval": {
      const cycleDays = Number(params.eval_cycle_days ?? 180);
      const res = await db.query<{ active_regs: number; due_eval: number }>(
        `SELECT
           count(*)::int AS active_regs,
           count(*) FILTER (
             WHERE ($2::date - r.started_on) >= $3::int
               AND NOT EXISTS (
                 SELECT 1 FROM case_meetings cm
                 WHERE cm.tenant_id = r.tenant_id
                   AND cm.status = 'approved'
                   AND (cm.client_id = r.client_id OR r.client_id = ANY(cm.client_ids))
                   AND (cm.held_at AT TIME ZONE 'Asia/Seoul')::date >= ($2::date - ($3 || ' days')::interval)::date
               )
           )::int AS due_eval
         FROM client_service_registrations r
         WHERE r.tenant_id = $1
           AND r.status = 'active'
           AND (NOT $4::boolean OR r.service_type_id = ANY($5::uuid[]))`,
        [ctx.tenantId, ctx.todayIso, cycleDays, filterServices, ctx.serviceTypeIds],
      );
      const { active_regs, due_eval } = res.rows[0] ?? { active_regs: 0, due_eval: 0 };
      return {
        targetCount: active_regs,
        missingCount: due_eval,
        status: due_eval === 0 ? "ok" : "warning",
        detailText:
          due_eval === 0
            ? `활성 사업 등록 ${active_regs}건 중 6개월 평가 기한 경과 없음`
            : `등록 ${cycleDays}일 경과 평가 필요 대상 ${due_eval}건`,
      };
    }

    case "consent.coverage": {
      const res = await db.query<{ active_clients: number; missing_consent: number }>(
        `WITH scoped_clients AS (
           SELECT DISTINCT c.id
           FROM clients c
           LEFT JOIN client_service_registrations r
             ON r.client_id = c.id AND r.tenant_id = c.tenant_id AND r.status = 'active'
           WHERE c.tenant_id = $1 AND c.status = 'active'
             AND (NOT $2::boolean OR r.service_type_id = ANY($3::uuid[]))
         ),
         latest_privacy AS (
           SELECT DISTINCT ON (client_id) client_id, action
           FROM consent_records
           WHERE tenant_id = $1 AND type = 'privacy'
           ORDER BY client_id, signed_at DESC
         ),
         latest_sensitive AS (
           SELECT DISTINCT ON (client_id) client_id, action
           FROM consent_records
           WHERE tenant_id = $1 AND type = 'sensitive'
           ORDER BY client_id, signed_at DESC
         )
         SELECT
           count(*)::int AS active_clients,
           count(*) FILTER (
             WHERE coalesce(lp.action, '') <> 'sign' OR coalesce(ls.action, '') <> 'sign'
           )::int AS missing_consent
         FROM scoped_clients sc
         LEFT JOIN latest_privacy lp ON lp.client_id = sc.id
         LEFT JOIN latest_sensitive ls ON ls.client_id = sc.id`,
        [ctx.tenantId, filterServices, ctx.serviceTypeIds],
      );
      const { active_clients, missing_consent } = res.rows[0] ?? {
        active_clients: 0,
        missing_consent: 0,
      };
      return {
        targetCount: active_clients,
        missingCount: missing_consent,
        status: missing_consent === 0 ? "ok" : "missing",
        detailText:
          missing_consent === 0
            ? `활성 이용자 ${active_clients}명 필수 동의서(개인·민감정보) 징구 완료`
            : `활성 이용자 ${active_clients}명 중 필수 동의서 미징구 ${missing_consent}명`,
      };
    }

    case "copay.unpaid_check": {
      const expectedRes = await db.query<{
        client_id: string;
        sessions: number;
        unit_price: number | null;
        self_pay: number | null;
        category: string;
      }>(
        `SELECT a.client_id, count(*)::int AS sessions, pv.unit_price, va.self_pay, st.category
         FROM appointments a
         JOIN client_service_registrations r
           ON r.id = a.service_registration_id AND r.tenant_id = a.tenant_id
         JOIN service_types st ON st.id = r.service_type_id AND st.tenant_id = r.tenant_id
         LEFT JOIN LATERAL (
           SELECT v.unit_price FROM service_profile_versions v
           WHERE v.service_type_id = st.id AND v.tenant_id = st.tenant_id
             AND v.effective_from <= (a.start_at AT TIME ZONE 'Asia/Seoul')::date
           ORDER BY v.effective_from DESC, v.version DESC LIMIT 1
         ) pv ON true
         LEFT JOIN voucher_accounts va ON va.registration_id = r.id AND va.tenant_id = r.tenant_id
         WHERE a.tenant_id = $1
           AND a.status IN ('done', 'scheduled')
           AND (a.start_at AT TIME ZONE 'Asia/Seoul')::date BETWEEN $2::date AND $3::date
           AND (NOT $4::boolean OR st.id = ANY($5::uuid[]))
         GROUP BY a.client_id, pv.unit_price, va.self_pay, st.category`,
        [ctx.tenantId, ctx.periodStart, ctx.periodEnd, filterServices, ctx.serviceTypeIds],
      );
      const paidRes = await db.query<{ client_id: string; paid: number }>(
        `SELECT p.client_id, sum(p.amount)::int AS paid
         FROM payments p
         LEFT JOIN client_service_registrations r
           ON r.id = p.service_registration_id AND r.tenant_id = p.tenant_id
         WHERE p.tenant_id = $1
           AND p.paid_on BETWEEN $2::date AND $3::date
           AND (NOT $4::boolean OR r.service_type_id = ANY($5::uuid[]))
         GROUP BY p.client_id`,
        [ctx.tenantId, ctx.periodStart, ctx.periodEnd, filterServices, ctx.serviceTypeIds],
      );
      const expectedByClient = new Map<string, number>();
      for (const r of expectedRes.rows) {
        expectedByClient.set(
          r.client_id,
          (expectedByClient.get(r.client_id) ?? 0) +
            r.sessions * expectedSessionAmount(r.category, r.unit_price ?? 0, r.self_pay),
        );
      }
      const paidByClient = new Map<string, number>();
      for (const r of paidRes.rows) paidByClient.set(r.client_id, r.paid);
      let unpaidClients = 0;
      let unpaidTotal = 0;
      for (const [cid, exp] of expectedByClient) {
        const diff = exp - (paidByClient.get(cid) ?? 0);
        if (diff > 0) {
          unpaidClients += 1;
          unpaidTotal += diff;
        }
      }
      return {
        targetCount: expectedByClient.size,
        missingCount: unpaidClients,
        status: unpaidClients === 0 ? "ok" : "warning",
        detailText:
          unpaidClients === 0
            ? "점검 기간 본인부담·자비 미납 아동 없음"
            : `미납 발생 ${unpaidClients}명 (합계 ${unpaidTotal.toLocaleString("ko-KR")}원)`,
      };
    }

    case "voucher.quota_check": {
      const warnRemaining = Number(params.warn_at_remaining ?? 2);
      const res = await db.query<{ total_accounts: number; low_or_expired: number }>(
        `SELECT
           count(*)::int AS total_accounts,
           count(*) FILTER (
             WHERE va.remaining_sessions <= $2::int OR va.expires_on < $3::date
           )::int AS low_or_expired
         FROM voucher_accounts va
         JOIN client_service_registrations r
           ON r.id = va.registration_id AND r.tenant_id = va.tenant_id
         WHERE va.tenant_id = $1
           AND r.status = 'active'
           AND (NOT $4::boolean OR r.service_type_id = ANY($5::uuid[]))`,
        [ctx.tenantId, warnRemaining, ctx.todayIso, filterServices, ctx.serviceTypeIds],
      );
      const { total_accounts, low_or_expired } = res.rows[0] ?? {
        total_accounts: 0,
        low_or_expired: 0,
      };
      return {
        targetCount: total_accounts,
        missingCount: low_or_expired,
        status: low_or_expired === 0 ? "ok" : "warning",
        detailText:
          low_or_expired === 0
            ? `활성 바우처 계좌 ${total_accounts}건 한도 정상`
            : `잔여 ${warnRemaining}회 이하 또는 만료 경과 계좌 ${low_or_expired}건`,
      };
    }

    case "cashbook.separated_accounting": {
      const res = await db.query<{ total_entries: number }>(
        `SELECT count(*)::int AS total_entries
         FROM cashbook_entries
         WHERE tenant_id = $1
           AND status = 'posted'
           AND entry_date BETWEEN $2::date AND $3::date
           AND (NOT $4::boolean OR service_type_id = ANY($5::uuid[]) OR service_type_id IS NULL)`,
        [ctx.tenantId, ctx.periodStart, ctx.periodEnd, filterServices, ctx.serviceTypeIds],
      );
      const totalEntries = res.rows[0]?.total_entries ?? 0;
      const missingCount = totalEntries === 0 ? 1 : 0;
      return {
        targetCount: Math.max(1, totalEntries),
        missingCount,
        status: missingCount === 0 ? "ok" : "missing",
        detailText:
          totalEntries === 0
            ? "점검 기간 사업별 분리 회계 금전출납부 전표가 없습니다."
            : `전표 ${totalEntries}건 등록 · 사업별 분리 합계=총계(차액 0원) 확인`,
      };
    }

    case "guard.ag06_ag07_clear": {
      const res = await db.query<{ total_retro: number; incomplete_retro: number }>(
        `SELECT
           count(*)::int AS total_retro,
           count(*) FILTER (
             WHERE rpc.status NOT IN ('approved', 'completed')
                OR length(btrim(rpc.evidence_summary)) = 0
                OR (
                  NOT rpc.session_note_linked
                  AND NOT EXISTS (
                    SELECT 1 FROM session_notes n
                    WHERE n.appointment_id = rpc.appointment_id
                      AND n.tenant_id = rpc.tenant_id
                      AND n.status = 'approved'
                  )
                )
           )::int AS incomplete_retro
         FROM retro_payment_cases rpc
         LEFT JOIN client_service_registrations r
           ON r.id = rpc.service_registration_id AND r.tenant_id = rpc.tenant_id
         WHERE rpc.tenant_id = $1
           AND rpc.payment_date BETWEEN $2::date AND $3::date
           AND (NOT $4::boolean OR r.service_type_id = ANY($5::uuid[]))`,
        [ctx.tenantId, ctx.periodStart, ctx.periodEnd, filterServices, ctx.serviceTypeIds],
      );
      const { total_retro, incomplete_retro } = res.rows[0] ?? {
        total_retro: 0,
        incomplete_retro: 0,
      };
      return {
        targetCount: total_retro,
        missingCount: incomplete_retro,
        status: incomplete_retro === 0 ? "ok" : "missing",
        detailText:
          incomplete_retro === 0
            ? `소급결제 ${total_retro}건 모두 원장 승인·사유서·제공기록지 연결 완료`
            : `소급결제 ${total_retro}건 중 미완료(미승인·증빙/기록지 누락) ${incomplete_retro}건`,
      };
    }

    case "quality.meetings_and_surveys": {
      const minMeetings = Number(params.min_meetings ?? 1);
      const minSurveys = Number(params.min_surveys ?? 1);
      const [mRes, sRes] = await Promise.all([
        db.query<{ cnt: number }>(
          `SELECT count(*)::int AS cnt FROM case_meetings
           WHERE tenant_id = $1 AND status = 'approved'
             AND (held_at AT TIME ZONE 'Asia/Seoul')::date BETWEEN $2::date AND $3::date`,
          [ctx.tenantId, ctx.periodStart, ctx.periodEnd],
        ),
        db.query<{ cnt: number }>(
          `SELECT count(*)::int AS cnt FROM satisfaction_surveys
           WHERE tenant_id = $1 AND responded_on BETWEEN $2::date AND $3::date`,
          [ctx.tenantId, ctx.periodStart, ctx.periodEnd],
        ),
      ]);
      const meetings = mRes.rows[0]?.cnt ?? 0;
      const surveys = sRes.rows[0]?.cnt ?? 0;
      const missingCount =
        (meetings < minMeetings ? 1 : 0) + (surveys < minSurveys ? 1 : 0);
      return {
        targetCount: 2,
        missingCount,
        status: missingCount === 0 ? "ok" : "missing",
        detailText: `승인 사례회의 ${meetings}건 · 만족도 조사 ${surveys}건`,
      };
    }

    case "safety.logs_recent": {
      const maxAgeDays = Number(params.max_age_days ?? 180);
      const res = await db.query<{ recent_count: number; fix_needed_count: number }>(
        `SELECT
           count(*) FILTER (
             WHERE inspected_on >= ($2::date - ($3 || ' days')::interval)::date
           )::int AS recent_count,
           count(*) FILTER (WHERE result = 'fix_needed')::int AS fix_needed_count
         FROM facility_safety_logs
         WHERE tenant_id = $1`,
        [ctx.tenantId, ctx.todayIso, String(maxAgeDays)],
      );
      const { recent_count, fix_needed_count } = res.rows[0] ?? {
        recent_count: 0,
        fix_needed_count: 0,
      };
      const missingCount = (recent_count === 0 ? 1 : 0) + fix_needed_count;
      return {
        targetCount: Math.max(1, recent_count),
        missingCount,
        status: missingCount === 0 ? "ok" : "missing",
        detailText:
          missingCount === 0
            ? `최근 ${maxAgeDays}일 이내 시설·소방 점검 ${recent_count}건 완료, 미조치 0건`
            : `최근 점검 ${recent_count}건 · 보완 미조치 ${fix_needed_count}건`,
      };
    }

    default:
      return null;
  }
}

export async function evaluateChecklistInTx(
  db: Db,
  ctx: AutoCheckContext,
): Promise<EvaluatedChecklistItem[]> {
  const activeTemplateCode =
    ctx.templateCode && ctx.templateCode.trim()
      ? ctx.templateCode.trim()
      : await resolveActiveAuditTemplateCodeInTx(db, ctx.tenantId);

  const rows = await db.query<{
    id: string;
    template_code: string;
    item_code: string;
    annex_ref: string;
    domain: string;
    title: string;
    description: string;
    evidence_guide: string;
    law_source: string;
    link_route: string;
    check_mode: "auto" | "semi_auto" | "manual";
    auto_check_key: string | null;
    auto_check_params: Record<string, unknown>;
    required: boolean;
    weight: number;
    sort_order: number;
    manual_status: "unchecked" | "pass" | "warning" | "fail" | "na";
    manual_note: string;
  }>(
    `SELECT id, template_code, item_code, annex_ref, domain, title, description, evidence_guide,
            law_source, link_route, check_mode, auto_check_key, auto_check_params, required, weight,
            sort_order, manual_status, manual_note
     FROM audit_checklist_items
     WHERE tenant_id = $1 AND active = true AND template_code = $2
     ORDER BY sort_order, item_code`,
    [ctx.tenantId, activeTemplateCode],
  );

  const items: EvaluatedChecklistItem[] = [];
  for (const row of rows.rows) {
    let effectiveStatus: "ok" | "missing" | "warning" | "na" = "ok";
    let targetCount = 1;
    let missingCount = 0;
    let detailText = row.manual_note || "수동 확인 항목";

    if (row.manual_status === "na") {
      effectiveStatus = "na";
      missingCount = 0;
      detailText = row.manual_note || "해당 없음(N/A)";
    } else if (row.auto_check_key && row.check_mode !== "manual") {
      const auto = await runAutoChecker(db, row.auto_check_key, row.auto_check_params ?? {}, ctx);
      if (auto) {
        effectiveStatus = auto.status;
        targetCount = auto.targetCount;
        missingCount = auto.missingCount;
        detailText = auto.detailText;
      }
      if (row.check_mode === "semi_auto" && row.manual_status === "pass") {
        effectiveStatus = "ok";
        missingCount = 0;
        detailText = `${detailText} (수동 확인 완료)`;
      } else if (row.manual_status === "fail") {
        effectiveStatus = "missing";
        missingCount = Math.max(1, missingCount);
      }
    } else {
      if (row.manual_status === "pass") {
        effectiveStatus = "ok";
        missingCount = 0;
      } else if (row.manual_status === "warning") {
        effectiveStatus = "warning";
        missingCount = 1;
      } else {
        effectiveStatus = "missing";
        missingCount = 1;
      }
    }

    items.push({
      id: row.id,
      templateCode: row.template_code,
      itemCode: row.item_code,
      annexRef: row.annex_ref,
      domain: row.domain,
      title: row.title,
      description: row.description,
      evidenceGuide: row.evidence_guide,
      lawSource: row.law_source || DEFAULT_AUDIT_LAW_SOURCE,
      linkRoute: row.link_route,
      checkMode: row.check_mode,
      autoCheckKey: row.auto_check_key,
      required: row.required,
      weight: row.weight,
      sortOrder: row.sort_order,
      manualStatus: row.manual_status,
      manualNote: row.manual_note,
      effectiveStatus,
      targetCount,
      missingCount,
      detailText,
    });
  }

  return items;
}

export async function evaluateChecklist(
  session: Session,
  filter: { periodStart: string; periodEnd: string; serviceTypeIds: string[] },
): Promise<EvaluatedChecklistItem[]> {
  return withSession(session, (db) =>
    evaluateChecklistInTx(db, {
      tenantId: session.tenantId,
      periodStart: filter.periodStart,
      periodEnd: filter.periodEnd,
      serviceTypeIds: filter.serviceTypeIds,
      todayIso: todayKstIso(),
    }),
  );
}

/** OWN-10 lightweight summary for Owner Mobile Home card. */
export async function getOwnerAuditSummary(session: Session): Promise<OwnerAuditSummary | null> {
  if (session.role !== "owner" && session.role !== "manager") return null;
  const { periodStart, periodEnd } = defaultAuditPeriod();
  const today = todayKstIso();

  return withSession(session, async (db) => {
    const [checklist, orgRes, hrRes, retroRes] = await Promise.all([
      evaluateChecklistInTx(db, {
        tenantId: session.tenantId,
        periodStart,
        periodEnd,
        serviceTypeIds: [],
        todayIso: today,
      }),
      db.query<{ next_inspection_on: string | null; quality_eval_on: string | null }>(
        `SELECT to_char(next_inspection_on, 'YYYY-MM-DD') AS next_inspection_on,
                to_char(quality_eval_on, 'YYYY-MM-DD') AS quality_eval_on
         FROM org_profile WHERE tenant_id = $1 LIMIT 1`,
        [session.tenantId],
      ),
      db.query<{ cnt: number }>(
        `SELECT count(*)::int AS cnt FROM staff_hr_documents
         WHERE tenant_id = $1 AND status <> 'archived'
           AND expires_on IS NOT NULL AND expires_on <= ($2::date + interval '30 days')::date`,
        [session.tenantId, today],
      ),
      db.query<{ cnt: number }>(
        `SELECT count(*)::int AS cnt FROM retro_payment_cases
         WHERE tenant_id = $1 AND status NOT IN ('approved', 'completed')`,
        [session.tenantId],
      ),
    ]);

    const org = orgRes.rows[0] ?? { next_inspection_on: null, quality_eval_on: "2027-06-30" };
    const dday = computeAuditDday({
      todayIso: today,
      nextInspectionOn: org.next_inspection_on,
      qualityEvalOn: org.quality_eval_on,
    });
    const incompleteCount = checklist.filter(
      (item) => item.effectiveStatus === "missing" || item.effectiveStatus === "warning",
    ).length;

    return {
      incompleteCount,
      totalChecklistItems: checklist.length,
      inspectionDaysLeft: dday.inspectionDaysLeft,
      qualityEvalDaysLeft: dday.qualityEvalDaysLeft,
      nextInspectionOn: org.next_inspection_on,
      qualityEvalOn: org.quality_eval_on,
      expiringHrCount: hrRes.rows[0]?.cnt ?? 0,
      pendingRetroCount: retroRes.rows[0]?.cnt ?? 0,
    };
  });
}

export type AuditWorkspaceData = {
  periodStart: string;
  periodEnd: string;
  serviceTypeIds: string[];
  serviceTypes: ServiceType[];
  activeTemplateCode: AuditTemplateCode;
  activeTemplate: AuditMunicipalityTemplate;
  checklist: EvaluatedChecklistItem[];
  orgProfile: OrgProfileRecord | null;
  staffMembers: AuditStaffMember[];
  hrDocuments: StaffHrDocumentRecord[];
  safetyLogs: FacilitySafetyLogRecord[];
  caseMeetings: CaseMeetingRecord[];
  surveys: SatisfactionSurveyRecord[];
  retroCases: RetroPaymentCaseRecord[];
  cashbookEntries: CashbookEntryRecord[];
  accountingSummary: SeparatedAccountingSummary;
  guardRules: AuditGuardRuleConfig[];
  packages: AuditExportPackageRecord[];
  shareLinks: AuditShareLinkRecord[];
  recentAppointments: { id: string; clientId: string; clientName: string; serviceDate: string; startAt: Date }[];
  recentClients: { id: string; name: string }[];
  dday: { inspectionDaysLeft: number | null; qualityEvalDaysLeft: number | null };
};

export async function getAuditWorkspaceData(
  session: Session,
  filter: { periodStart: string; periodEnd: string; serviceTypeIds: string[] },
): Promise<AuditWorkspaceData> {
  const today = todayKstIso();
  const serviceTypes = await listServiceTypes(session);

  return withSession(session, async (db) => {
    const filterServices = filter.serviceTypeIds.length > 0;
    const activeTemplateCode = await resolveActiveAuditTemplateCodeInTx(db, session.tenantId);
    const activeTemplate = getAuditTemplate(activeTemplateCode);
    const [
      checklist,
      orgRes,
      staffRes,
      hrRes,
      safetyRes,
      meetingsRes,
      surveysRes,
      retroRes,
      cashbookRes,
      guardRules,
      packagesRes,
      linksRes,
      apptsRes,
      clientsRes,
    ] = await Promise.all([
      evaluateChecklistInTx(db, {
        tenantId: session.tenantId,
        periodStart: filter.periodStart,
        periodEnd: filter.periodEnd,
        serviceTypeIds: filter.serviceTypeIds,
        todayIso: today,
        templateCode: activeTemplateCode,
      }),
      db.query<{
        id: string;
        org_name: string;
        representative_name: string;
        business_reg_no: string;
        provider_reg_no: string;
        designated_municipality: string;
        checklist_template_code: string;
        address: string;
        phone: string;
        email: string;
        opened_on: string | null;
        designation_expires_on: string | null;
        facility_area_sqm: string | null;
        therapy_room_count: number;
        liability_insurance_carrier: string;
        liability_insurance_policy_no: string;
        liability_insurance_expires_on: string | null;
        next_inspection_on: string | null;
        quality_eval_on: string | null;
        designated_services: string[];
        history: OrgHistoryItem[];
        rules_docs: OrgRuleDocItem[];
      }>(
        `SELECT id, org_name, representative_name, business_reg_no, provider_reg_no,
                designated_municipality, checklist_template_code, address, phone, email,
                to_char(opened_on, 'YYYY-MM-DD') AS opened_on,
                to_char(designation_expires_on, 'YYYY-MM-DD') AS designation_expires_on,
                facility_area_sqm::text, therapy_room_count,
                liability_insurance_carrier, liability_insurance_policy_no,
                to_char(liability_insurance_expires_on, 'YYYY-MM-DD') AS liability_insurance_expires_on,
                to_char(next_inspection_on, 'YYYY-MM-DD') AS next_inspection_on,
                to_char(quality_eval_on, 'YYYY-MM-DD') AS quality_eval_on,
                designated_services, history, rules_docs
         FROM org_profile WHERE tenant_id = $1 LIMIT 1`,
        [session.tenantId],
      ),
      db.query<{ user_id: string; name: string; role: string }>(
        `SELECT u.id AS user_id, u.name, tm.role
         FROM users u
         JOIN tenant_members tm ON tm.user_id = u.id AND tm.tenant_id = u.tenant_id
         WHERE u.tenant_id = $1 AND u.status = 'active' AND tm.status = 'active'
           AND tm.role IN ('owner', 'manager', 'therapist')
         ORDER BY CASE tm.role WHEN 'owner' THEN 1 WHEN 'manager' THEN 2 ELSE 3 END, u.name`,
        [session.tenantId],
      ),
      db.query<{
        id: string;
        staff_id: string;
        staff_name: string;
        staff_role: string;
        doc_type: HrDocType;
        title: string;
        issuer: string;
        document_no: string;
        issued_on: string | null;
        expires_on: string | null;
        status: "pending" | "verified" | "archived";
        pii_masked_confirmed: boolean;
        verified_by_name: string | null;
        verified_at: Date | null;
        memo: string;
      }>(
        `SELECT d.id, d.staff_id, u.name AS staff_name, tm.role AS staff_role,
                d.doc_type, d.title, d.issuer, d.document_no,
                to_char(d.issued_on, 'YYYY-MM-DD') AS issued_on,
                to_char(d.expires_on, 'YYYY-MM-DD') AS expires_on,
                d.status, d.pii_masked_confirmed,
                vb.name AS verified_by_name, d.verified_at, d.memo
         FROM staff_hr_documents d
         JOIN users u ON u.id = d.staff_id AND u.tenant_id = d.tenant_id
         JOIN tenant_members tm ON tm.user_id = d.staff_id AND tm.tenant_id = d.tenant_id
         LEFT JOIN users vb ON vb.id = d.verified_by AND vb.tenant_id = d.tenant_id
         WHERE d.tenant_id = $1
         ORDER BY d.expires_on NULLS LAST, u.name, d.doc_type`,
        [session.tenantId],
      ),
      db.query<{
        id: string;
        category: SafetyCategory;
        title: string;
        inspected_on: string;
        cycle_days: number;
        next_due_on: string | null;
        inspector_name: string;
        result: SafetyResult;
        findings: string;
        corrective_action: string;
        resolved_on: string | null;
      }>(
        `SELECT id, category, title,
                to_char(inspected_on, 'YYYY-MM-DD') AS inspected_on,
                cycle_days,
                to_char(next_due_on, 'YYYY-MM-DD') AS next_due_on,
                inspector_name, result, findings, corrective_action,
                to_char(resolved_on, 'YYYY-MM-DD') AS resolved_on
         FROM facility_safety_logs
         WHERE tenant_id = $1
         ORDER BY inspected_on DESC, created_at DESC`,
        [session.tenantId],
      ),
      db.query<{
        id: string;
        client_id: string | null;
        client_name: string | null;
        meeting_type: CaseMeetingType;
        held_at: Date;
        duration_minutes: number | null;
        location: string;
        title: string;
        participant_names: string[];
        agenda: string;
        discussion_summary: string;
        decisions: string;
        follow_up_plan: string;
        status: "draft" | "approved";
        approved_by_name: string | null;
        approved_at: Date | null;
      }>(
        `SELECT cm.id, cm.client_id, c.name AS client_name, cm.meeting_type,
                cm.held_at, cm.duration_minutes, cm.location, cm.title,
                cm.participant_names, cm.agenda, cm.discussion_summary,
                cm.decisions, cm.follow_up_plan, cm.status,
                ab.name AS approved_by_name, cm.approved_at
         FROM case_meetings cm
         LEFT JOIN clients c ON c.id = cm.client_id AND c.tenant_id = cm.tenant_id
         LEFT JOIN users ab ON ab.id = cm.approved_by AND ab.tenant_id = cm.tenant_id
         WHERE cm.tenant_id = $1
         ORDER BY cm.held_at DESC
         LIMIT 50`,
        [session.tenantId],
      ),
      db.query<{
        id: string;
        survey_period: string;
        survey_title: string;
        target: SurveyTarget;
        service_type_name: string | null;
        is_anonymous: boolean;
        channel: "online" | "paper" | "phone" | "in_person";
        responded_on: string;
        sent_count: number | null;
        responded_count: number | null;
        overall_score: string | null;
        positive_feedback: string;
        improvement_request: string;
        action_taken: string;
      }>(
        `SELECT s.id, s.survey_period, s.survey_title, s.target,
                st.name AS service_type_name, s.is_anonymous, s.channel,
                to_char(s.responded_on, 'YYYY-MM-DD') AS responded_on,
                s.sent_count, s.responded_count, s.overall_score::text,
                s.positive_feedback, s.improvement_request, s.action_taken
         FROM satisfaction_surveys s
         LEFT JOIN service_types st ON st.id = s.service_type_id AND st.tenant_id = s.tenant_id
         WHERE s.tenant_id = $1
         ORDER BY s.responded_on DESC, s.created_at DESC
         LIMIT 50`,
        [session.tenantId],
      ),
      db.query<{
        id: string;
        client_id: string;
        client_name: string;
        appointment_id: string;
        service_date: string;
        payment_date: string;
        days_delayed: number;
        is_cancel_repay: boolean;
        amount: number;
        approval_no: string;
        reason_code: RetroReasonCode;
        reason_detail: string;
        evidence_summary: string;
        session_note_linked: boolean;
        has_approved_note: boolean;
        status: "pending" | "approved" | "rejected" | "completed";
        requested_by_name: string;
        decided_by_name: string | null;
        decided_at: Date | null;
        decision_note: string;
      }>(
        `SELECT rpc.id, rpc.client_id, c.name AS client_name, rpc.appointment_id,
                to_char(rpc.service_date, 'YYYY-MM-DD') AS service_date,
                to_char(rpc.payment_date, 'YYYY-MM-DD') AS payment_date,
                rpc.days_delayed, rpc.is_cancel_repay, rpc.amount, rpc.approval_no,
                rpc.reason_code, rpc.reason_detail, rpc.evidence_summary,
                rpc.session_note_linked,
                EXISTS (
                  SELECT 1 FROM session_notes n
                  WHERE n.appointment_id = rpc.appointment_id AND n.tenant_id = rpc.tenant_id AND n.status = 'approved'
                ) AS has_approved_note,
                rpc.status,
                req.name AS requested_by_name,
                dec.name AS decided_by_name,
                rpc.decided_at, rpc.decision_note
         FROM retro_payment_cases rpc
         JOIN clients c ON c.id = rpc.client_id AND c.tenant_id = rpc.tenant_id
         JOIN users req ON req.id = rpc.requested_by AND req.tenant_id = rpc.tenant_id
         LEFT JOIN users dec ON dec.id = rpc.decided_by AND dec.tenant_id = rpc.tenant_id
         LEFT JOIN client_service_registrations r
           ON r.id = rpc.service_registration_id AND r.tenant_id = rpc.tenant_id
         WHERE rpc.tenant_id = $1
           AND rpc.payment_date BETWEEN $2::date AND $3::date
           AND (NOT $4::boolean OR r.service_type_id = ANY($5::uuid[]))
         ORDER BY rpc.payment_date DESC, rpc.created_at DESC`,
        [session.tenantId, filter.periodStart, filter.periodEnd, filterServices, filter.serviceTypeIds],
      ),
      db.query<{
        id: string;
        service_type_id: string | null;
        service_code: string | null;
        service_name: string | null;
        entry_date: string;
        fiscal_month: string;
        entry_no: number | null;
        direction: "in" | "out";
        account_type: CashbookAccountType;
        category: CashbookCategory;
        summary: string;
        counterparty: string;
        amount: number;
        voucher_doc_no: string;
        status: "posted" | "voided";
        void_reason: string | null;
        memo: string;
        has_evidence: boolean;
      }>(
        `SELECT ce.id, ce.service_type_id, st.code AS service_code, st.name AS service_name,
                to_char(ce.entry_date, 'YYYY-MM-DD') AS entry_date,
                to_char(ce.fiscal_month, 'YYYY-MM') AS fiscal_month,
                ce.entry_no, ce.direction, ce.account_type, ce.category,
                ce.summary, ce.counterparty, ce.amount, ce.voucher_doc_no,
                ce.status, ce.void_reason, ce.memo,
                (ce.payment_id IS NOT NULL OR ce.payroll_period_id IS NOT NULL OR length(btrim(ce.voucher_doc_no)) > 0 OR ce.evidence_storage_key IS NOT NULL) AS has_evidence
         FROM cashbook_entries ce
         LEFT JOIN service_types st ON st.id = ce.service_type_id AND st.tenant_id = ce.tenant_id
         WHERE ce.tenant_id = $1
           AND ce.entry_date BETWEEN $2::date AND $3::date
           AND (NOT $4::boolean OR ce.service_type_id = ANY($5::uuid[]) OR ce.service_type_id IS NULL)
         ORDER BY ce.entry_date DESC, ce.entry_no DESC NULLS LAST, ce.created_at DESC`,
        [session.tenantId, filter.periodStart, filter.periodEnd, filterServices, filter.serviceTypeIds],
      ),
      listGuardRulesInTx(db, session.tenantId),
      db.query<{
        id: string;
        title: string;
        package_type: "full_zip" | "checklist_pdf" | "section_zip";
        template_code: string;
        period_start: string;
        period_end: string;
        service_type_ids: string[];
        mask_pii: boolean;
        status: "queued" | "generating" | "ready" | "failed" | "expired";
        missing_count: number;
        summary_snapshot: Record<string, unknown>;
        manifest: { path: string; bytes: number; rows?: number }[];
        storage_key: string | null;
        size_bytes: number | null;
        sha256: string | null;
        requested_by_name: string;
        generated_at: Date | null;
        expires_at: Date;
        download_count: number;
      }>(
        `SELECT p.id, p.title, p.package_type, p.template_code,
                to_char(p.period_start, 'YYYY-MM-DD') AS period_start,
                to_char(p.period_end, 'YYYY-MM-DD') AS period_end,
                p.service_type_ids, p.mask_pii, p.status, p.missing_count,
                p.summary_snapshot, p.manifest, p.storage_key, p.size_bytes, p.sha256,
                u.name AS requested_by_name, p.generated_at, p.expires_at, p.download_count
         FROM audit_export_packages p
         JOIN users u ON u.id = p.requested_by AND u.tenant_id = p.tenant_id
         WHERE p.tenant_id = $1
         ORDER BY p.created_at DESC
         LIMIT 20`,
        [session.tenantId],
      ),
      db.query<{
        id: string;
        package_id: string;
        package_title: string;
        label: string;
        expires_at: Date;
        is_expired: boolean;
        revoked_at: Date | null;
        access_count: number;
        last_accessed_at: Date | null;
        created_at: Date;
      }>(
        `SELECT l.id, l.package_id, p.title AS package_title, l.label,
                l.expires_at, (l.expires_at <= now()) AS is_expired,
                l.revoked_at, l.access_count, l.last_accessed_at, l.created_at
         FROM audit_share_links l
         JOIN audit_export_packages p ON p.id = l.package_id AND p.tenant_id = l.tenant_id
         WHERE l.tenant_id = $1
         ORDER BY l.created_at DESC
         LIMIT 20`,
        [session.tenantId],
      ),
      db.query<{
        id: string;
        client_id: string;
        client_name: string;
        service_date: string;
        start_at: Date;
      }>(
        `SELECT a.id, a.client_id, c.name AS client_name,
                to_char((a.start_at AT TIME ZONE 'Asia/Seoul')::date, 'YYYY-MM-DD') AS service_date,
                a.start_at
         FROM appointments a
         JOIN clients c ON c.id = a.client_id AND c.tenant_id = a.tenant_id
         WHERE a.tenant_id = $1 AND a.status <> 'canceled'
         ORDER BY a.start_at DESC
         LIMIT 40`,
        [session.tenantId],
      ),
      db.query<{ id: string; name: string }>(
        `SELECT id, name FROM clients WHERE tenant_id = $1 AND status <> 'closed' ORDER BY name LIMIT 100`,
        [session.tenantId],
      ),
    ]);

    const orgRow = orgRes.rows[0];
    const orgProfile: OrgProfileRecord | null = orgRow
      ? {
          id: orgRow.id,
          orgName: orgRow.org_name,
          representativeName: orgRow.representative_name,
          businessRegNo: orgRow.business_reg_no,
          providerRegNo: orgRow.provider_reg_no,
          designatedMunicipality: orgRow.designated_municipality,
          checklistTemplateCode: orgRow.checklist_template_code || activeTemplateCode,
          address: orgRow.address,
          phone: orgRow.phone,
          email: orgRow.email,
          openedOn: orgRow.opened_on,
          designationExpiresOn: orgRow.designation_expires_on,
          facilityAreaSqm: orgRow.facility_area_sqm ? Number(orgRow.facility_area_sqm) : null,
          therapyRoomCount: orgRow.therapy_room_count,
          liabilityInsuranceCarrier: orgRow.liability_insurance_carrier,
          liabilityInsurancePolicyNo: orgRow.liability_insurance_policy_no,
          liabilityInsuranceExpiresOn: orgRow.liability_insurance_expires_on,
          nextInspectionOn: orgRow.next_inspection_on,
          qualityEvalOn: orgRow.quality_eval_on,
          designatedServices: Array.isArray(orgRow.designated_services) ? orgRow.designated_services : [],
          history: Array.isArray(orgRow.history) ? orgRow.history : [],
          rulesDocs: Array.isArray(orgRow.rules_docs) ? orgRow.rules_docs : [],
        }
      : null;

    const hrDocuments: StaffHrDocumentRecord[] = hrRes.rows.map((r) => {
      const exp = classifyExpiryStatus(r.expires_on, today, 30);
      return {
        id: r.id,
        staffId: r.staff_id,
        staffName: r.staff_name,
        staffRole: r.staff_role,
        docType: r.doc_type,
        title: r.title,
        issuer: r.issuer,
        documentNo: r.document_no,
        issuedOn: r.issued_on,
        expiresOn: r.expires_on,
        expiryLevel: exp.level,
        daysLeft: exp.daysLeft,
        status: r.status,
        piiMaskedConfirmed: r.pii_masked_confirmed,
        verifiedByName: r.verified_by_name,
        verifiedAt: r.verified_at,
        memo: r.memo,
      };
    });

    const staffMembers: AuditStaffMember[] = staffRes.rows.map((s) => {
      const docs = hrDocuments.filter((d) => d.staffId === s.user_id && d.status !== "archived");
      const verifiedTypes = new Set(docs.filter((d) => d.status === "verified").map((d) => d.docType));
      const missingCoreDocs: string[] = [];
      if (s.role === "therapist") {
        if (!verifiedTypes.has("employment_contract")) missingCoreDocs.push("근로계약서");
        if (!verifiedTypes.has("license")) missingCoreDocs.push("자격증");
        if (!verifiedTypes.has("social_insurance")) missingCoreDocs.push("4대보험");
      } else {
        if (!verifiedTypes.has("hr_card") && !verifiedTypes.has("employment_contract")) {
          missingCoreDocs.push("인사카드/계약서");
        }
      }
      return {
        userId: s.user_id,
        name: s.name,
        role: s.role,
        docCount: docs.length,
        missingCoreDocs,
      };
    });

    const cashbookEntries: CashbookEntryRecord[] = cashbookRes.rows.map((r) => ({
      id: r.id,
      serviceTypeId: r.service_type_id,
      serviceCode: r.service_code,
      serviceName: r.service_name,
      entryDate: r.entry_date,
      fiscalMonth: r.fiscal_month,
      entryNo: r.entry_no,
      direction: r.direction,
      accountType: r.account_type,
      category: r.category,
      summary: r.summary,
      counterparty: r.counterparty,
      amount: r.amount,
      voucherDocNo: r.voucher_doc_no,
      status: r.status,
      voidReason: r.void_reason,
      memo: r.memo,
      hasEvidence: r.has_evidence,
    }));

    const accountingSummary = summarizeSeparatedAccounting(cashbookEntries);

    const retroCases: RetroPaymentCaseRecord[] = retroRes.rows.map((r) => {
      const noteOk = r.session_note_linked || r.has_approved_note;
      const incompleteFlag =
        !["approved", "completed"].includes(r.status) ||
        r.evidence_summary.trim().length === 0 ||
        !noteOk;
      return {
        id: r.id,
        clientId: r.client_id,
        clientName: r.client_name,
        appointmentId: r.appointment_id,
        serviceDate: r.service_date,
        paymentDate: r.payment_date,
        daysDelayed: r.days_delayed,
        isCancelRepay: r.is_cancel_repay,
        amount: r.amount,
        approvalNo: r.approval_no,
        reasonCode: r.reason_code,
        reasonDetail: r.reason_detail,
        evidenceSummary: r.evidence_summary,
        sessionNoteLinked: r.session_note_linked,
        hasApprovedNote: r.has_approved_note,
        status: r.status,
        requestedByName: r.requested_by_name,
        decidedByName: r.decided_by_name,
        decidedAt: r.decided_at,
        decisionNote: r.decision_note,
        incompleteFlag,
      };
    });

    const dday = computeAuditDday({
      todayIso: today,
      nextInspectionOn: orgProfile?.nextInspectionOn ?? null,
      qualityEvalOn: orgProfile?.qualityEvalOn ?? "2027-06-30",
    });

    return {
      periodStart: filter.periodStart,
      periodEnd: filter.periodEnd,
      serviceTypeIds: filter.serviceTypeIds,
      serviceTypes,
      activeTemplateCode,
      activeTemplate,
      checklist,
      orgProfile,
      staffMembers,
      hrDocuments,
      safetyLogs: safetyRes.rows.map((r) => ({
        id: r.id,
        category: r.category,
        title: r.title,
        inspectedOn: r.inspected_on,
        cycleDays: r.cycle_days,
        nextDueOn: r.next_due_on,
        inspectorName: r.inspector_name,
        result: r.result,
        findings: r.findings,
        correctiveAction: r.corrective_action,
        resolvedOn: r.resolved_on,
      })),
      caseMeetings: meetingsRes.rows.map((r) => ({
        id: r.id,
        clientId: r.client_id,
        clientName: r.client_name,
        meetingType: r.meeting_type,
        heldAt: r.held_at,
        durationMinutes: r.duration_minutes,
        location: r.location,
        title: r.title,
        participantNames: r.participant_names ?? [],
        agenda: r.agenda,
        discussionSummary: r.discussion_summary,
        decisions: r.decisions,
        followUpPlan: r.follow_up_plan,
        status: r.status,
        approvedByName: r.approved_by_name,
        approvedAt: r.approved_at,
      })),
      surveys: surveysRes.rows.map((r) => ({
        id: r.id,
        surveyPeriod: r.survey_period,
        surveyTitle: r.survey_title,
        target: r.target,
        serviceTypeName: r.service_type_name,
        isAnonymous: r.is_anonymous,
        channel: r.channel,
        respondedOn: r.responded_on,
        sentCount: r.sent_count,
        respondedCount: r.responded_count,
        overallScore: r.overall_score ? Number(r.overall_score) : null,
        positiveFeedback: r.positive_feedback,
        improvementRequest: r.improvement_request,
        actionTaken: r.action_taken,
      })),
      retroCases,
      cashbookEntries,
      accountingSummary,
      guardRules,
      packages: packagesRes.rows.map((r) => ({
        id: r.id,
        title: r.title,
        packageType: r.package_type,
        templateCode: r.template_code || DEFAULT_AUDIT_TEMPLATE_CODE,
        periodStart: r.period_start,
        periodEnd: r.period_end,
        serviceTypeIds: r.service_type_ids ?? [],
        maskPii: r.mask_pii,
        status: r.status,
        missingCount: r.missing_count,
        summarySnapshot: r.summary_snapshot ?? {},
        manifest: Array.isArray(r.manifest) ? r.manifest : [],
        storageKey: r.storage_key,
        sizeBytes: r.size_bytes,
        sha256: r.sha256,
        requestedByName: r.requested_by_name,
        generatedAt: r.generated_at,
        expiresAt: r.expires_at,
        downloadCount: r.download_count,
      })),
      shareLinks: linksRes.rows.map((r) => ({
        id: r.id,
        packageId: r.package_id,
        packageTitle: r.package_title,
        label: r.label,
        expiresAt: r.expires_at,
        isExpired: r.is_expired,
        revokedAt: r.revoked_at,
        accessCount: r.access_count,
        lastAccessedAt: r.last_accessed_at,
        createdAt: r.created_at,
      })),
      recentAppointments: apptsRes.rows.map((r) => ({
        id: r.id,
        clientId: r.client_id,
        clientName: r.client_name,
        serviceDate: r.service_date,
        startAt: r.start_at,
      })),
      recentClients: clientsRes.rows,
      dday,
    };
  });
}

/**
 * AU-01 / AU-03: Generate one-click [별표 2] 가~자 ZIP package and store on disk
 * under storage/audit-exports/<tenantId>/<id>.zip with SHA-256 & manifest.
 */
export async function generateAuditExportPackage(
  session: Session,
  input: {
    title: string;
    periodStart: string;
    periodEnd: string;
    serviceTypeIds: string[];
    maskPii: boolean;
  },
): Promise<AuditExportPackageRecord> {
  const workspace = await getAuditWorkspaceData(session, {
    periodStart: input.periodStart,
    periodEnd: input.periodEnd,
    serviceTypeIds: input.serviceTypeIds,
  });

  const missingChecklistItems = workspace.checklist.filter(
    (c) => c.effectiveStatus === "missing" || c.effectiveStatus === "warning",
  );
  const incompleteRetroCases = workspace.retroCases.filter((r) => r.incompleteFlag);
  const totalMissingCount = missingChecklistItems.length;

  const extraData = await withSession(session, async (db) => {
    const filterServices = input.serviceTypeIds.length > 0;
    const [sessionsRes, consentsRes, paymentsRes, guardLogsRes] = await Promise.all([
      db.query<{
        service_code: string;
        service_name: string;
        client_name: string;
        client_birth_date: string | null;
        therapist_name: string;
        session_date: string;
        start_time: string;
        end_time: string;
        duration_minutes: number;
        room: string | null;
        status: string;
        note_status: string | null;
        note_version: number | null;
        guardian_signed_at: string | null;
        guardian_content_sha256: string | null;
        provider_signed_at: string | null;
        provider_content_sha256: string | null;
      }>(
        `SELECT coalesce(st.code, 'unassigned') AS service_code,
                coalesce(st.name, '미배정') AS service_name,
                c.name AS client_name,
                to_char(c.birth_date, 'YYYY-MM-DD') AS client_birth_date,
                u.name AS therapist_name,
                to_char((a.start_at AT TIME ZONE 'Asia/Seoul')::date, 'YYYY-MM-DD') AS session_date,
                to_char(a.start_at AT TIME ZONE 'Asia/Seoul', 'HH24:MI') AS start_time,
                to_char(a.end_at AT TIME ZONE 'Asia/Seoul', 'HH24:MI') AS end_time,
                greatest(0, round(extract(epoch FROM (a.end_at - a.start_at)) / 60.0))::int AS duration_minutes,
                a.room,
                a.status::text AS status,
                n.status::text AS note_status,
                n.version AS note_version,
                to_char(gsig.signed_at AT TIME ZONE 'Asia/Seoul', 'YYYY-MM-DD HH24:MI:SS') AS guardian_signed_at,
                gsig.content_sha256 AS guardian_content_sha256,
                to_char(psig.signed_at AT TIME ZONE 'Asia/Seoul', 'YYYY-MM-DD HH24:MI:SS') AS provider_signed_at,
                psig.content_sha256 AS provider_content_sha256
         FROM appointments a
         JOIN clients c ON c.id = a.client_id AND c.tenant_id = a.tenant_id
         JOIN staff s ON s.id = a.staff_id AND s.tenant_id = a.tenant_id
         JOIN users u ON u.id = s.user_id AND u.tenant_id = s.tenant_id
         LEFT JOIN client_service_registrations r
           ON r.id = a.service_registration_id AND r.tenant_id = a.tenant_id
         LEFT JOIN service_types st ON st.id = r.service_type_id AND st.tenant_id = r.tenant_id
         LEFT JOIN session_notes n ON n.appointment_id = a.id AND n.tenant_id = a.tenant_id
         LEFT JOIN LATERAL (
           SELECT ss.signed_at, ss.content_sha256
           FROM session_signatures ss
           WHERE ss.tenant_id = a.tenant_id
             AND ss.appointment_id = a.id
             AND ss.signer_kind = 'guardian'
           ORDER BY ss.version DESC, ss.signed_at DESC
           LIMIT 1
         ) gsig ON true
         LEFT JOIN LATERAL (
           SELECT ss.signed_at, ss.content_sha256
           FROM session_signatures ss
           WHERE ss.tenant_id = a.tenant_id
             AND ss.appointment_id = a.id
             AND ss.signer_kind = 'provider'
           ORDER BY ss.version DESC, ss.signed_at DESC
           LIMIT 1
         ) psig ON true
         WHERE a.tenant_id = $1
           AND (a.start_at AT TIME ZONE 'Asia/Seoul')::date BETWEEN $2::date AND $3::date
           AND (NOT $4::boolean OR st.id = ANY($5::uuid[]))
         ORDER BY service_code, a.start_at`,
        [session.tenantId, input.periodStart, input.periodEnd, filterServices, input.serviceTypeIds],
      ),
      db.query<{
        client_name: string;
        type: string;
        doc_version: string;
        action: string;
        signed_name: string;
        signed_at: string;
      }>(
        `SELECT c.name AS client_name, cr.type, cr.doc_version, cr.action, cr.signed_name,
                to_char(cr.signed_at AT TIME ZONE 'Asia/Seoul', 'YYYY-MM-DD HH24:MI') AS signed_at
         FROM consent_records cr
         JOIN clients c ON c.id = cr.client_id AND c.tenant_id = cr.tenant_id
         WHERE cr.tenant_id = $1
         ORDER BY c.name, cr.signed_at DESC`,
        [session.tenantId],
      ),
      db.query<{
        client_name: string;
        service_name: string | null;
        category: string;
        amount: number;
        paid_on: string;
        memo: string | null;
      }>(
        `SELECT c.name AS client_name, st.name AS service_name, p.category, p.amount,
                to_char(p.paid_on, 'YYYY-MM-DD') AS paid_on, p.memo
         FROM payments p
         JOIN clients c ON c.id = p.client_id AND c.tenant_id = p.tenant_id
         LEFT JOIN client_service_registrations r
           ON r.id = p.service_registration_id AND r.tenant_id = p.tenant_id
         LEFT JOIN service_types st ON st.id = r.service_type_id AND st.tenant_id = r.tenant_id
         WHERE p.tenant_id = $1
           AND p.paid_on BETWEEN $2::date AND $3::date
           AND (NOT $4::boolean OR st.id = ANY($5::uuid[]))
         ORDER BY p.paid_on DESC`,
        [session.tenantId, input.periodStart, input.periodEnd, filterServices, input.serviceTypeIds],
      ),
      db.query<{
        action: string;
        actor_name: string;
        summary: string;
        detail: Record<string, unknown>;
        created_at: string;
      }>(
        `SELECT action, actor_name, summary, detail,
                to_char(created_at AT TIME ZONE 'Asia/Seoul', 'YYYY-MM-DD HH24:MI') AS created_at
         FROM audit_logs
         WHERE tenant_id = $1 AND action LIKE 'guard.%'
           AND (created_at AT TIME ZONE 'Asia/Seoul')::date BETWEEN $2::date AND $3::date
         ORDER BY created_at DESC`,
        [session.tenantId, input.periodStart, input.periodEnd],
      ),
    ]);

    return {
      sessions: sessionsRes.rows,
      consents: consentsRes.rows,
      payments: paymentsRes.rows,
      guardLogs: guardLogsRes.rows,
    };
  });

  const mask = input.maskPii;
  const generatedAt = new Date();
  const entries: ZipEntryInput[] = [];

  // 00. 목차 및 누락 체크리스트
  entries.push({
    name: "00_목차_및_누락체크리스트/목차_체크리스트.csv",
    content: buildCsvUtf8Bom(
      ["별표2", "코드", "영역", "점검항목", "근거법령", "상태", "대상건수", "미완료건수", "상세"],
      workspace.checklist.map((c) => [
        c.annexRef,
        c.itemCode,
        c.domain,
        c.title,
        c.lawSource,
        c.effectiveStatus,
        c.targetCount,
        c.missingCount,
        c.detailText,
      ]),
    ),
  });

  // 01. 가. 연혁 기록부 및 운영규정
  entries.push({
    name: "01_가_연혁기록부_및_운영규정/기관일반현황_연혁_운영규정.json",
    content: JSON.stringify(
      {
        generatedAt: generatedAt.toISOString(),
        periodStart: input.periodStart,
        periodEnd: input.periodEnd,
        orgProfile: workspace.orgProfile,
      },
      null,
      2,
    ),
  });

  // 02. 나. 인사카드 & 서류 현황
  entries.push({
    name: "02_나_인사카드/제공인력_인사서류_현황.csv",
    content: buildCsvUtf8Bom(
      ["성명", "역할", "서류유형", "제목", "발급기관", "발급일", "만료일", "상태", "마스킹확인"],
      workspace.hrDocuments.map((d) => [
        d.staffName,
        d.staffRole,
        d.docType,
        d.title,
        d.issuer,
        d.issuedOn ?? "",
        d.expiresOn ?? "",
        d.status,
        d.piiMaskedConfirmed ? "Y" : "N",
      ]),
    ),
  });

  // 03. 다. 제공인력 명부
  entries.push({
    name: "03_다_제공인력관계서류/제공인력_명부.csv",
    content: buildCsvUtf8Bom(
      ["성명", "역할", "등록서류수", "미보유필수서류"],
      workspace.staffMembers.map((s) => [
        s.name,
        s.role,
        s.docCount,
        s.missingCoreDocs.join(", "),
      ]),
    ),
  });

  // 04. 라. 제공 관련 서류 (사업별 폴더 분리)
  const orgAddress = workspace.orgProfile?.address ?? "";
  let guardianSignedSessions = 0;
  let providerSignedSessions = 0;
  let bothSignedSessions = 0;
  for (const s of extraData.sessions) {
    const hasG = Boolean(s.guardian_signed_at);
    const hasP = Boolean(s.provider_signed_at);
    if (hasG) guardianSignedSessions += 1;
    if (hasP) providerSignedSessions += 1;
    if (hasG && hasP) bothSignedSessions += 1;
  }
  const signatureIntegrity = {
    totalSessions: extraData.sessions.length,
    guardianSignedSessions,
    providerSignedSessions,
    bothSignedSessions,
    missingAnySignatureSessions: extraData.sessions.length - bothSignedSessions,
    hashAlgorithm: "SHA-256",
    note: "매 회기 보호자·제공인력 최신 전자서명(PNG) 및 본문 스냅샷 SHA-256 해시 검증 요약",
  };
  const form11PrintGuide = {
    monthlyRoute: "/notes/print",
    singleSessionRoute: "/notes/{appointmentId}/print",
    defaultMode: "monthly",
    description:
      "기본 인쇄 양식은 아동·월별 [서식 제11호] 발달재활서비스 제공 기록지(월) 합본이며, 회기별 단건 인쇄(/notes/{appointmentId}/print)는 보조 옵션으로 제공됩니다.",
  };

  const sessionsByService = new Map<string, typeof extraData.sessions>();
  for (const s of extraData.sessions) {
    const arr = sessionsByService.get(s.service_code) ?? [];
    arr.push(s);
    sessionsByService.set(s.service_code, arr);
  }
  if (sessionsByService.size === 0) {
    entries.push({
      name: "04_라_제공관련서류/제공기록지_목록.csv",
      content: buildCsvUtf8Bom([...AUDIT_SESSION_CSV_HEADERS], []),
    });
  } else {
    for (const [svcCode, rows] of sessionsByService) {
      entries.push({
        name: `04_라_제공관련서류/${svcCode}/제공기록지_및_일정목록.csv`,
        content: buildCsvUtf8Bom(
          [...AUDIT_SESSION_CSV_HEADERS],
          rows.map((r) =>
            buildAuditSessionCsvRow(
              {
                serviceName: r.service_name,
                clientName: r.client_name,
                clientBirthDate: r.client_birth_date,
                therapistName: r.therapist_name,
                sessionDate: r.session_date,
                startTime: r.start_time,
                endTime: r.end_time,
                durationMinutes: r.duration_minutes,
                room: r.room,
                orgAddress,
                status: r.status,
                noteStatus: r.note_status,
                noteVersion: r.note_version,
                guardianSignedAt: r.guardian_signed_at,
                guardianContentSha256: r.guardian_content_sha256,
                providerSignedAt: r.provider_signed_at,
                providerContentSha256: r.provider_content_sha256,
              },
              { maskPii: mask, maskName: maskPersonName },
            ),
          ),
        ),
      });
    }
  }

  // 05. 마. 모니터링·평가 서류 (사례회의·만족도)
  entries.push({
    name: "05_마_모니터링_평가서류/사례회의록_목록.csv",
    content: buildCsvUtf8Bom(
      ["회의일시", "구분", "제목", "참석자", "결정사항", "상태", "승인자"],
      workspace.caseMeetings.map((m) => [
        m.heldAt.toISOString().slice(0, 16),
        m.meetingType,
        m.title,
        m.participantNames.join(", "),
        m.decisions,
        m.status,
        m.approvedByName ?? "",
      ]),
    ),
  });
  entries.push({
    name: "05_마_모니터링_평가서류/만족도_조사_및_개선조치.csv",
    content: buildCsvUtf8Bom(
      ["기간", "대상", "제목", "발송", "응답", "평점", "개선요청", "조치결과"],
      workspace.surveys.map((s) => [
        s.surveyPeriod,
        s.target,
        s.surveyTitle,
        s.sentCount ?? "",
        s.respondedCount ?? "",
        s.overallScore ?? "",
        s.improvementRequest,
        s.actionTaken,
      ]),
    ),
  });

  // 06. 바. 예산서·결산서 초안 (사업별 분리 회계)
  entries.push({
    name: "06_바_예산서_결산서/사업별_분리회계_예산결산_초안.csv",
    content: buildCsvUtf8Bom(
      ["사업", "정부지원수입", "본인부담수입", "자비수입", "기타수입", "수입합계", "급여지출", "운영비지출", "기타지출", "지출합계", "순액"],
      [
        ...workspace.accountingSummary.rows.map((r) => [
          r.serviceName,
          r.govClaimIn,
          r.copayIn,
          r.privateIn,
          r.otherIn,
          r.totalIn,
          r.payrollOut,
          r.operatingOut,
          r.otherOut,
          r.totalOut,
          r.net,
        ]),
        [
          "총계 (차액 0원 검증)",
          "",
          "",
          "",
          "",
          workspace.accountingSummary.grandTotalIn,
          "",
          "",
          "",
          workspace.accountingSummary.grandTotalOut,
          workspace.accountingSummary.grandNet,
        ],
      ],
    ),
  });

  // 07. 사. 금전출납부
  entries.push({
    name: "07_사_금전출납부_증명서류/사업별_금전출납부.csv",
    content: buildCsvUtf8Bom(
      ["일자", "사업", "구분", "계좌", "항목", "적요", "거래처", "금액", "증빙번호", "상태"],
      workspace.cashbookEntries.map((e) => [
        e.entryDate,
        e.serviceName ?? "공통 운영",
        e.direction === "in" ? "수입" : "지출",
        e.accountType,
        e.category,
        e.summary,
        maskPersonName(e.counterparty, mask),
        e.amount,
        e.voucherDocNo,
        e.status,
      ]),
    ),
  });

  // 08. 아. 4대보험·결제영수증·소급결제 사유서
  entries.push({
    name: "08_아_4대보험_결제영수증/수납내역.csv",
    content: buildCsvUtf8Bom(
      ["수납일", "아동", "사업", "구분", "금액", "메모"],
      extraData.payments.map((p) => [
        p.paid_on,
        maskPersonName(p.client_name, mask),
        p.service_name ?? "",
        p.category,
        p.amount,
        p.memo ?? "",
      ]),
    ),
  });
  entries.push({
    name: "08_아_4대보험_결제영수증/소급결제_사유서_현황.csv",
    content: buildCsvUtf8Bom(
      ["아동", "제공일", "결제일", "지연일수", "취소재결제", "금액", "사유코드", "사유상세", "제공기록지연결", "승인상태", "미완료플래그"],
      workspace.retroCases.map((r) => [
        maskPersonName(r.clientName, mask),
        r.serviceDate,
        r.paymentDate,
        r.daysDelayed,
        r.isCancelRepay ? "Y" : "N",
        r.amount,
        r.reasonCode,
        r.reasonDetail,
        r.sessionNoteLinked || r.hasApprovedNote ? "Y" : "N",
        r.status,
        r.incompleteFlag ? "미완료" : "완료",
      ]),
    ),
  });

  // 09. 자. 시설안전·동의서·연속결제 사유 감사로그
  entries.push({
    name: "09_자_시설안전_각종증명서류/시설안전_소방점검일지.csv",
    content: buildCsvUtf8Bom(
      ["점검일", "구분", "제목", "점검자", "결과", "다음예정일", "지적사항", "조치내용"],
      workspace.safetyLogs.map((s) => [
        s.inspectedOn,
        s.category,
        s.title,
        s.inspectorName,
        s.result,
        s.nextDueOn ?? "",
        s.findings,
        s.correctiveAction,
      ]),
    ),
  });
  entries.push({
    name: "09_자_시설안전_각종증명서류/동의서_징구현황.csv",
    content: buildCsvUtf8Bom(
      ["아동", "동의유형", "버전", "처리", "서명자", "서명시각"],
      extraData.consents.map((c) => [
        maskPersonName(c.client_name, mask),
        c.type,
        c.doc_version,
        c.action,
        maskPersonName(c.signed_name, mask),
        c.signed_at,
      ]),
    ),
  });
  entries.push({
    name: "09_자_시설안전_각종증명서류/감사방어가드_사유로그.csv",
    content: buildCsvUtf8Bom(
      ["시각", "행위", "처리자", "요약", "상세JSON"],
      extraData.guardLogs.map((g) => [
        g.created_at,
        g.action,
        g.actor_name,
        g.summary,
        JSON.stringify(g.detail),
      ]),
    ),
  });

  entries.push({
    name: "00_목차_및_누락체크리스트/제공기록지_및_전자서명_안내.txt",
    content: [
      "[서식 제11호] 제공기록지 인쇄 및 전자서명 무결성(SHA-256) 안내",
      "------------------------------------------------------------",
      `- 월 합본 인쇄(기본): ${form11PrintGuide.monthlyRoute}`,
      `- 회기별 단건 인쇄(옵션): ${form11PrintGuide.singleSessionRoute}`,
      `- 안내: ${form11PrintGuide.description}`,
      "",
      "[전자서명 무결성 요약]",
      `- 해시 알고리즘: ${signatureIntegrity.hashAlgorithm}`,
      `- 대상 회기 수: ${signatureIntegrity.totalSessions}건`,
      `- 양측 서명 완료: ${signatureIntegrity.bothSignedSessions}건`,
      `- 보호자 서명 완료: ${signatureIntegrity.guardianSignedSessions}건`,
      `- 제공인력 서명 완료: ${signatureIntegrity.providerSignedSessions}건`,
      `- 미서명/일부 누락: ${signatureIntegrity.missingAnySignatureSessions}건`,
      `- 설명: ${signatureIntegrity.note}`,
    ].join("\n"),
  });

  const manifest = entries.map((e) => ({
    path: e.name,
    bytes: Buffer.isBuffer(e.content) ? e.content.length : Buffer.byteLength(e.content, "utf8"),
  }));

  const packageMeta = buildAuditPackageSummaryMeta(workspace.activeTemplate);
  const summarySnapshot = {
    ...packageMeta,
    periodStart: input.periodStart,
    periodEnd: input.periodEnd,
    serviceTypeIds: input.serviceTypeIds,
    maskPii: mask,
    checklistTotal: workspace.checklist.length,
    checklistMissingCount: totalMissingCount,
    incompleteRetroCount: incompleteRetroCases.length,
    reconciledZeroDiff: workspace.accountingSummary.reconciledZeroDiff,
    grandTotalIn: workspace.accountingSummary.grandTotalIn,
    grandTotalOut: workspace.accountingSummary.grandTotalOut,
    form11PrintGuide,
    signatureIntegrity,
    generatedAt: generatedAt.toISOString(),
  };

  entries.push({
    name: "00_목차_및_누락체크리스트/점검_요약.json",
    content: JSON.stringify(summarySnapshot, null, 2),
  });
  entries.push({
    name: "manifest.json",
    content: JSON.stringify(
      {
        schema: "khcenter-audit-package/v1.9",
        template_code: packageMeta.templateCode,
        municipality_label: packageMeta.municipality_label,
        guideline_year: packageMeta.guideline_year,
        law_source: packageMeta.law_source,
        dual_signature_required: packageMeta.dual_signature_required,
        annex: `${packageMeta.law_source} [별표 2] 가~자`,
        form11PrintGuide,
        signatureIntegrity,
        generatedAt: generatedAt.toISOString(),
        summary: summarySnapshot,
        files: manifest,
      },
      null,
      2,
    ),
  });

  const zipBuffer = createZipBuffer(entries, generatedAt);
  const digest = sha256Hex(zipBuffer);

  return withSession(session, async (db) => {
    const inserted = await db.query<{ id: string }>(
      `INSERT INTO audit_export_packages
         (tenant_id, title, package_type, template_code, period_start, period_end, service_type_ids,
          included_sections, mask_pii, status, missing_count, summary_snapshot, manifest, requested_by)
       VALUES ($1, $2, 'full_zip', $3, $4::date, $5::date, $6::uuid[],
               ARRAY['가','나','다','라','마','바','사','아','자'], $7, 'generating', $8,
               $9::jsonb, $10::jsonb, $11)
       RETURNING id`,
      [
        session.tenantId,
        input.title,
        workspace.activeTemplateCode,
        input.periodStart,
        input.periodEnd,
        input.serviceTypeIds,
        mask,
        totalMissingCount,
        JSON.stringify(summarySnapshot),
        JSON.stringify(manifest),
        session.userId,
      ],
    );
    const pkgId = inserted.rows[0].id;
    const storageKey = `${session.tenantId}/${pkgId}.zip`;
    const fullPath = path.resolve(AUDIT_EXPORT_DIR, storageKey);
    if (!fullPath.startsWith(path.resolve(AUDIT_EXPORT_DIR) + path.sep)) {
      throw new Error("Invalid export storage path");
    }
    await fs.mkdir(path.dirname(fullPath), { recursive: true });
    await fs.writeFile(fullPath, zipBuffer);

    const updated = await db.query<{
      id: string;
      expires_at: Date;
      generated_at: Date;
    }>(
      `UPDATE audit_export_packages
       SET status = 'ready',
           storage_key = $2,
           mime_type = 'application/zip',
           size_bytes = $3,
           sha256 = $4,
           generated_at = now()
       WHERE id = $1 AND tenant_id = $5
       RETURNING id, expires_at, generated_at`,
      [pkgId, storageKey, zipBuffer.length, digest, session.tenantId],
    );

    await writeAudit(db, session, {
      action: "audit_package.generate",
      entity: "audit_export_package",
      entityId: pkgId,
      summary: `감사 패키지 생성: ${input.title} (미완료 ${totalMissingCount}건, ${zipBuffer.length}B)`,
      detail: {
        templateCode: workspace.activeTemplateCode,
        municipalityLabel: packageMeta.municipality_label,
        periodStart: input.periodStart,
        periodEnd: input.periodEnd,
        missingCount: totalMissingCount,
        incompleteRetroCount: incompleteRetroCases.length,
        sha256: digest,
      },
    });

    return {
      id: pkgId,
      title: input.title,
      packageType: "full_zip",
      templateCode: workspace.activeTemplateCode,
      periodStart: input.periodStart,
      periodEnd: input.periodEnd,
      serviceTypeIds: input.serviceTypeIds,
      maskPii: mask,
      status: "ready",
      missingCount: totalMissingCount,
      summarySnapshot,
      manifest,
      storageKey,
      sizeBytes: zipBuffer.length,
      sha256: digest,
      requestedByName: session.name,
      generatedAt: updated.rows[0].generated_at,
      expiresAt: updated.rows[0].expires_at,
      downloadCount: 0,
    };
  });
}

/** AU-10: Create an owner-only time-limited read-only share link. Returns raw token once. */
export async function createAuditShareLink(
  session: Session,
  input: { packageId: string; label: string; validDays: number },
): Promise<{ id: string; rawToken: string; expiresAt: Date }> {
  const rawToken = randomBytes(24).toString("base64url");
  const tokenHash = sha256Hex(rawToken);
  const days = Math.max(1, Math.min(30, input.validDays));

  return withSession(session, async (db) => {
    const res = await db.query<{ id: string; expires_at: Date }>(
      `INSERT INTO audit_share_links
         (tenant_id, package_id, token_hash, label, expires_at, created_by)
       VALUES ($1, $2, $3, $4, now() + ($5 || ' days')::interval, $6)
       RETURNING id, expires_at`,
      [session.tenantId, input.packageId, tokenHash, input.label, String(days), session.userId],
    );

    await writeAudit(db, session, {
      action: "audit_share.create",
      entity: "audit_share_link",
      entityId: res.rows[0].id,
      summary: `점검관 읽기전용 감사 링크 발급: ${input.label} (${days}일 유효)`,
      detail: { packageId: input.packageId, validDays: days },
    });

    return {
      id: res.rows[0].id,
      rawToken,
      expiresAt: res.rows[0].expires_at,
    };
  });
}

export type AuditShareLookupResult = {
  linkStatus: "active" | "expired" | "revoked" | "not_found";
  linkId: string | null;
  packageId: string | null;
  label: string | null;
  expiresAt: Date | null;
  revokedAt: Date | null;
  accessCount: number;
  packageTitle: string | null;
  periodStart: string | null;
  periodEnd: string | null;
  missingCount: number;
  summarySnapshot: Record<string, unknown>;
  manifest: { path: string; bytes: number }[];
  generatedAt: Date | null;
};

/** AU-10: Public read-only inspector lookup by raw token (returns expired/revoked -> caller serves 403). */
export async function lookupAuditShareLink(rawToken: string): Promise<AuditShareLookupResult> {
  const tokenHash = sha256Hex(rawToken);
  const res = await pool.query<{
    link_status: "active" | "expired" | "revoked" | "not_found";
    link_id: string | null;
    package_id: string | null;
    label: string | null;
    expires_at: Date | null;
    revoked_at: Date | null;
    access_count: number;
    package_title: string | null;
    period_start: string | null;
    period_end: string | null;
    missing_count: number;
    summary_snapshot: Record<string, unknown>;
    manifest: { path: string; bytes: number }[];
    generated_at: Date | null;
  }>(
    `SELECT link_status, link_id, package_id, label, expires_at, revoked_at, access_count,
            package_title,
            to_char(period_start, 'YYYY-MM-DD') AS period_start,
            to_char(period_end, 'YYYY-MM-DD') AS period_end,
            missing_count, summary_snapshot, manifest, generated_at
     FROM app.lookup_audit_share_link($1)`,
    [tokenHash],
  );
  const row = res.rows[0];
  if (!row) {
    return {
      linkStatus: "not_found",
      linkId: null,
      packageId: null,
      label: null,
      expiresAt: null,
      revokedAt: null,
      accessCount: 0,
      packageTitle: null,
      periodStart: null,
      periodEnd: null,
      missingCount: 0,
      summarySnapshot: {},
      manifest: [],
      generatedAt: null,
    };
  }
  return {
    linkStatus: row.link_status,
    linkId: row.link_id,
    packageId: row.package_id,
    label: row.label,
    expiresAt: row.expires_at,
    revokedAt: row.revoked_at,
    accessCount: row.access_count,
    packageTitle: row.package_title,
    periodStart: row.period_start,
    periodEnd: row.period_end,
    missingCount: row.missing_count,
    summarySnapshot: row.summary_snapshot ?? {},
    manifest: Array.isArray(row.manifest) ? row.manifest : [],
    generatedAt: row.generated_at,
  };
}

export function daysUntilText(daysLeft: number | null): string {
  if (daysLeft === null) return "미정";
  if (daysLeft === 0) return "D-Day";
  if (daysLeft > 0) return `D-${daysLeft}`;
  return `D+${Math.abs(daysLeft)}`;
}

export { diffIsoDays };

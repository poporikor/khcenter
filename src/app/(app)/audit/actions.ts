"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireManager, requireSession } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import {
  CASE_MEETING_TYPES,
  CASHBOOK_ACCOUNT_TYPES,
  CASHBOOK_CATEGORIES,
  HR_DOC_TYPES,
  RETRO_REASON_CODES,
  SAFETY_CATEGORIES,
  SAFETY_RESULTS,
  SURVEY_TARGETS,
} from "@/lib/audit-guards";
import {
  createAuditShareLink,
  defaultAuditPeriod,
  generateAuditExportPackage,
  migrateChecklistManualStatusInTx,
  resolveActiveAuditTemplateCodeInTx,
} from "@/lib/audit-package";
import {
  getAuditTemplate,
  isAuditTemplateCode,
  resolveTemplateCodeFromMunicipality,
} from "@/lib/audit-templates";
import { withSession } from "@/lib/db";
import { isUuid, type FormState } from "@/lib/validation";

const text = (fd: FormData, key: string) => String(fd.get(key) ?? "").trim();
const isIsoDate = (v: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
};

function auditDbError(error: unknown, fallback: string): string {
  const code = (error as { code?: string }).code;
  if (code === "42501") return "권한이 없습니다. 원장 전용 작업이거나 변경이 제한된 항목입니다.";
  if (code === "23514") return "입력값이 허용 규칙에 맞지 않습니다. 날짜·금액·구분을 확인해 주세요.";
  if (code === "23505") return "이미 동일한 항목이 등록되어 있습니다.";
  return fallback;
}

function redirectAudit(tab: string, saved?: string, extra = ""): never {
  const qs = new URLSearchParams();
  if (tab) qs.set("tab", tab);
  if (saved) qs.set("saved", saved);
  const suffix = extra ? `&${extra}` : "";
  redirect(`/audit?${qs.toString()}${suffix}`);
}

export async function generateAuditPackageAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const session = await requireManager();
  const defaults = defaultAuditPeriod();
  const periodStart = text(formData, "period_start") || defaults.periodStart;
  const periodEnd = text(formData, "period_end") || defaults.periodEnd;
  const serviceTypeIds = formData.getAll("service_type_ids").map(String).filter(isUuid);
  const maskPii = text(formData, "mask_pii") !== "off";
  const title =
    text(formData, "title") || `지도점검 감사 패키지 (${periodStart}~${periodEnd})`;

  if (!isIsoDate(periodStart) || !isIsoDate(periodEnd) || periodEnd < periodStart) {
    return { errors: { form: "점검 기간(시작일~종료일)을 올바르게 입력해 주세요." } };
  }

  let pkgId = "";
  try {
    const pkg = await generateAuditExportPackage(session, {
      title: title.slice(0, 200),
      periodStart,
      periodEnd,
      serviceTypeIds,
      maskPii,
    });
    pkgId = pkg.id;
  } catch (error) {
    return { errors: { form: auditDbError(error, "감사 패키지 생성 중 오류가 발생했습니다.") } };
  }

  revalidatePath("/audit");
  revalidatePath("/");
  redirectAudit("overview", "package", `pkg=${pkgId}`);
}

export async function updateChecklistManualStatusAction(formData: FormData) {
  const session = await requireManager();
  const itemId = text(formData, "item_id");
  const manualStatus = text(formData, "manual_status");
  const manualNote = text(formData, "manual_note").slice(0, 500);
  if (!isUuid(itemId) || !["unchecked", "pass", "warning", "fail", "na"].includes(manualStatus)) {
    redirectAudit("overview", undefined, "error=invalid");
  }

  const updated = await withSession(session, async (db) => {
    const activeTemplateCode = await resolveActiveAuditTemplateCodeInTx(db, session.tenantId);
    const res = await db.query(
      `UPDATE audit_checklist_items
       SET manual_status = $2, manual_note = $3, last_checked_by = $4, last_checked_at = now(), updated_at = now()
       WHERE id = $1 AND tenant_id = $5 AND template_code = $6`,
      [itemId, manualStatus, manualNote, session.userId, session.tenantId, activeTemplateCode],
    );
    if (!res.rowCount) {
      return false;
    }
    await writeAudit(db, session, {
      action: "audit_checklist.update",
      entity: "audit_checklist_item",
      entityId: itemId,
      summary: `체크리스트 수동 상태 변경: ${manualStatus}`,
      detail: { manualStatus, manualNote, templateCode: activeTemplateCode },
    });
    return true;
  });

  if (!updated) {
    redirectAudit("overview", undefined, "error=template_mismatch");
  }

  revalidatePath("/audit");
  revalidatePath("/");
  redirectAudit("overview", "checklist");
}

export async function createAuditShareLinkAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const session = await requireManager();
  if (session.role !== "owner") {
    return { errors: { form: "점검관용 외부 읽기전용 감사 링크 발급은 원장 전용입니다." } };
  }
  const packageId = text(formData, "package_id");
  const rawLabel = text(formData, "label");
  const validDays = Number.parseInt(text(formData, "valid_days") || "7", 10);
  if (!isUuid(packageId)) return { errors: { form: "공유할 감사 패키지를 선택해 주세요." } };
  if (!Number.isFinite(validDays) || validDays < 1 || validDays > 30) {
    return { errors: { form: "유효 기간은 1~30일 사이로 입력해 주세요." } };
  }

  let rawToken = "";
  try {
    const label =
      rawLabel ||
      (await withSession(session, async (db) => {
        const activeCode = await resolveActiveAuditTemplateCodeInTx(db, session.tenantId);
        return getAuditTemplate(activeCode).shareLinkDefaultLabel;
      }));
    const created = await createAuditShareLink(session, {
      packageId,
      label: label.slice(0, 120),
      validDays,
    });
    rawToken = created.rawToken;
  } catch (error) {
    return { errors: { form: auditDbError(error, "읽기전용 링크를 생성하지 못했습니다.") } };
  }

  revalidatePath("/audit");
  redirectAudit("overview", "share_link", `token=${encodeURIComponent(rawToken)}`);
}

export async function revokeAuditShareLinkAction(formData: FormData) {
  const session = await requireManager();
  const linkId = text(formData, "link_id");
  if (session.role !== "owner" || !isUuid(linkId)) {
    redirectAudit("overview", undefined, "error=permission");
  }

  await withSession(session, async (db) => {
    await db.query(
      `UPDATE audit_share_links SET revoked_at = now() WHERE id = $1 AND tenant_id = $2`,
      [linkId, session.tenantId],
    );
    await writeAudit(db, session, {
      action: "audit_share.revoke",
      entity: "audit_share_link",
      entityId: linkId,
      summary: "점검관 읽기전용 감사 링크 폐기",
    });
  });

  revalidatePath("/audit");
  redirectAudit("overview", "share_revoked");
}

export async function createHrDocumentAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const session = await requireSession();
  if (session.role === "guardian") return { errors: { form: "접근 권한이 없습니다." } };

  const isManager = session.role === "owner" || session.role === "manager";
  const staffId = isManager ? text(formData, "staff_id") : session.userId;
  const docType = text(formData, "doc_type");
  const title = text(formData, "title");
  const issuer = text(formData, "issuer");
  const documentNo = text(formData, "document_no");
  const issuedOn = text(formData, "issued_on");
  const expiresOn = text(formData, "expires_on");
  const piiMasked = text(formData, "pii_masked_confirmed") === "on";
  const memo = text(formData, "memo").slice(0, 500);

  if (!isUuid(staffId)) return { errors: { staffId: "대상 직원을 선택해 주세요." } };
  if (!(HR_DOC_TYPES as readonly string[]).includes(docType)) {
    return { errors: { docType: "서류 유형을 선택해 주세요." } };
  }
  if (!title || title.length > 200) return { errors: { title: "서류 제목(200자 이내)을 입력해 주세요." } };
  if (issuedOn && !isIsoDate(issuedOn)) return { errors: { issuedOn: "발급일 형식을 확인해 주세요." } };
  if (expiresOn && !isIsoDate(expiresOn)) return { errors: { expiresOn: "만료일 형식을 확인해 주세요." } };
  if (issuedOn && expiresOn && expiresOn < issuedOn) {
    return { errors: { expiresOn: "만료일은 발급일 이후여야 합니다." } };
  }

  try {
    await withSession(session, async (db) => {
      const status = isManager ? "verified" : "pending";
      const res = await db.query<{ id: string }>(
        `INSERT INTO staff_hr_documents
           (tenant_id, staff_id, doc_type, title, issuer, document_no, issued_on, expires_on,
            status, pii_masked_confirmed, verified_by, verified_at, memo, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7::date, $8::date, $9, $10, $11, $12, $13, $14)
         RETURNING id`,
        [
          session.tenantId,
          staffId,
          docType,
          title,
          issuer,
          documentNo,
          issuedOn || null,
          expiresOn || null,
          status,
          piiMasked,
          isManager ? session.userId : null,
          isManager ? new Date().toISOString() : null,
          memo,
          session.userId,
        ],
      );
      await writeAudit(db, session, {
        action: "hr_doc.create",
        entity: "staff_hr_document",
        entityId: res.rows[0].id,
        summary: `인사 서류 등록(${docType}): ${title}`,
        detail: { staffId, docType, status, expiresOn: expiresOn || null },
      });
    });
  } catch (error) {
    return { errors: { form: auditDbError(error, "인사 서류를 저장하지 못했습니다.") } };
  }

  revalidatePath("/audit");
  revalidatePath("/");
  redirectAudit("hr", "hr_saved");
}

export async function verifyHrDocumentAction(formData: FormData) {
  const session = await requireManager();
  const docId = text(formData, "doc_id");
  if (!isUuid(docId)) redirectAudit("hr", undefined, "error=invalid");

  await withSession(session, async (db) => {
    await db.query(
      `UPDATE staff_hr_documents
       SET status = 'verified', verified_by = $2, verified_at = now(), updated_at = now()
       WHERE id = $1 AND tenant_id = $3`,
      [docId, session.userId, session.tenantId],
    );
    await writeAudit(db, session, {
      action: "hr_doc.verify",
      entity: "staff_hr_document",
      entityId: docId,
      summary: "인사 서류 확인(승인)",
    });
  });

  revalidatePath("/audit");
  redirectAudit("hr", "hr_verified");
}

export async function deleteHrDocumentAction(formData: FormData) {
  const session = await requireManager();
  const docId = text(formData, "doc_id");
  if (session.role !== "owner" || !isUuid(docId)) {
    redirectAudit("hr", undefined, "error=permission");
  }

  await withSession(session, async (db) => {
    await db.query(
      `DELETE FROM staff_hr_documents WHERE id = $1 AND tenant_id = $2`,
      [docId, session.tenantId],
    );
    await writeAudit(db, session, {
      action: "hr_doc.delete",
      entity: "staff_hr_document",
      entityId: docId,
      summary: "인사 서류 삭제(원장)",
    });
  });

  revalidatePath("/audit");
  redirectAudit("hr", "hr_deleted");
}

export async function saveOrgProfileAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const session = await requireManager();
  const orgName = text(formData, "org_name");
  const representativeName = text(formData, "representative_name");
  const businessRegNo = text(formData, "business_reg_no");
  const providerRegNo = text(formData, "provider_reg_no");
  const designatedMunicipality = text(formData, "designated_municipality");
  const requestedTemplateCode = text(formData, "checklist_template_code");
  const address = text(formData, "address");
  const phone = text(formData, "phone");
  const openedOn = text(formData, "opened_on");
  const designationExpiresOn = text(formData, "designation_expires_on");
  const areaSqmRaw = text(formData, "facility_area_sqm");
  const roomCountRaw = text(formData, "therapy_room_count") || "0";
  const insuranceCarrier = text(formData, "liability_insurance_carrier");
  const insurancePolicyNo = text(formData, "liability_insurance_policy_no");
  const insuranceExpiresOn = text(formData, "liability_insurance_expires_on");
  const nextInspectionOn = text(formData, "next_inspection_on");
  const qualityEvalOn = text(formData, "quality_eval_on");

  if (!orgName || orgName.length > 120) {
    return { errors: { orgName: "기관명(120자 이내)을 입력해 주세요." } };
  }
  const areaSqm = areaSqmRaw ? Number(areaSqmRaw) : null;
  const roomCount = Number.parseInt(roomCountRaw, 10);
  if (areaSqm !== null && (!Number.isFinite(areaSqm) || areaSqm < 0)) {
    return { errors: { form: "시설 면적은 0 이상 숫자로 입력해 주세요." } };
  }
  if (!Number.isFinite(roomCount) || roomCount < 0) {
    return { errors: { form: "치료실 수는 0 이상 정수로 입력해 주세요." } };
  }

  try {
    await withSession(session, async (db) => {
      const prevRes = await db.query<{ checklist_template_code: string | null }>(
        `SELECT checklist_template_code FROM org_profile WHERE tenant_id = $1 LIMIT 1`,
        [session.tenantId],
      );
      const previousTemplateCode = prevRes.rows[0]?.checklist_template_code ?? null;
      const nextTemplateCode = isAuditTemplateCode(requestedTemplateCode)
        ? requestedTemplateCode
        : designatedMunicipality
          ? resolveTemplateCodeFromMunicipality(designatedMunicipality)
          : isAuditTemplateCode(previousTemplateCode)
            ? previousTemplateCode
            : "jeju_2026";
      const resolvedMunicipality =
        designatedMunicipality || getAuditTemplate(nextTemplateCode).municipalityLabel;

      await db.query(
        `INSERT INTO org_profile
           (tenant_id, org_name, representative_name, business_reg_no, provider_reg_no,
            designated_municipality, checklist_template_code, address, phone, opened_on, designation_expires_on,
            facility_area_sqm, therapy_room_count, liability_insurance_carrier,
            liability_insurance_policy_no, liability_insurance_expires_on,
            next_inspection_on, quality_eval_on, updated_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::date, $11::date, $12, $13, $14, $15, $16::date, $17::date, $18::date, $19)
         ON CONFLICT (tenant_id) DO UPDATE SET
           org_name = EXCLUDED.org_name,
           representative_name = EXCLUDED.representative_name,
           business_reg_no = EXCLUDED.business_reg_no,
           provider_reg_no = EXCLUDED.provider_reg_no,
           designated_municipality = EXCLUDED.designated_municipality,
           checklist_template_code = EXCLUDED.checklist_template_code,
           address = EXCLUDED.address,
           phone = EXCLUDED.phone,
           opened_on = EXCLUDED.opened_on,
           designation_expires_on = EXCLUDED.designation_expires_on,
           facility_area_sqm = EXCLUDED.facility_area_sqm,
           therapy_room_count = EXCLUDED.therapy_room_count,
           liability_insurance_carrier = EXCLUDED.liability_insurance_carrier,
           liability_insurance_policy_no = EXCLUDED.liability_insurance_policy_no,
           liability_insurance_expires_on = EXCLUDED.liability_insurance_expires_on,
           next_inspection_on = EXCLUDED.next_inspection_on,
           quality_eval_on = EXCLUDED.quality_eval_on,
           updated_by = EXCLUDED.updated_by,
           updated_at = now()`,
        [
          session.tenantId,
          orgName,
          representativeName,
          businessRegNo,
          providerRegNo,
          resolvedMunicipality,
          nextTemplateCode,
          address,
          phone,
          isIsoDate(openedOn) ? openedOn : null,
          isIsoDate(designationExpiresOn) ? designationExpiresOn : null,
          areaSqm,
          roomCount,
          insuranceCarrier,
          insurancePolicyNo,
          isIsoDate(insuranceExpiresOn) ? insuranceExpiresOn : null,
          isIsoDate(nextInspectionOn) ? nextInspectionOn : null,
          isIsoDate(qualityEvalOn) ? qualityEvalOn : null,
          session.userId,
        ],
      );
      await db.query("SELECT app.seed_audit_checklist_defaults($1, $2)", [
        session.tenantId,
        nextTemplateCode,
      ]);
      if (previousTemplateCode && previousTemplateCode !== nextTemplateCode) {
        await migrateChecklistManualStatusInTx(db, {
          tenantId: session.tenantId,
          fromTemplateCode: previousTemplateCode,
          toTemplateCode: nextTemplateCode,
        });
      }
      await writeAudit(db, session, {
        action: "org_profile.update",
        entity: "org_profile",
        entityId: null,
        summary: `기관 기본현황·배상보험·점검 일정 저장: ${orgName}`,
        detail: {
          designatedMunicipality: resolvedMunicipality,
          checklistTemplateCode: nextTemplateCode,
        },
      });
    });
  } catch (error) {
    return { errors: { form: auditDbError(error, "기관 현황을 저장하지 못했습니다.") } };
  }

  revalidatePath("/audit");
  revalidatePath("/settings");
  revalidatePath("/");
  redirectAudit("org", "org_saved");
}

export async function appendOrgHistoryAction(formData: FormData) {
  const session = await requireManager();
  const date = text(formData, "history_date");
  const event = text(formData, "history_event").slice(0, 200);
  if (!isIsoDate(date) || !event) redirectAudit("org", undefined, "error=invalid");

  await withSession(session, async (db) => {
    await db.query(
      `UPDATE org_profile
       SET history = history || jsonb_build_array(jsonb_build_object('date', $2::text, 'event', $3::text)),
           updated_by = $4,
           updated_at = now()
       WHERE tenant_id = $1`,
      [session.tenantId, date, event, session.userId],
    );
    await writeAudit(db, session, {
      action: "org_profile.history_add",
      entity: "org_profile",
      entityId: null,
      summary: `기관 연혁 추가(${date}): ${event}`,
    });
  });

  revalidatePath("/audit");
  redirectAudit("org", "history_saved");
}

export async function appendOrgRuleDocAction(formData: FormData) {
  const session = await requireManager();
  const version = text(formData, "rule_version").slice(0, 30);
  const effectiveFrom = text(formData, "rule_effective_from");
  const title = text(formData, "rule_title").slice(0, 120);
  const summary = text(formData, "rule_summary").slice(0, 300);
  if (!version || !isIsoDate(effectiveFrom) || !title) {
    redirectAudit("org", undefined, "error=invalid");
  }

  await withSession(session, async (db) => {
    await db.query(
      `UPDATE org_profile
       SET rules_docs = rules_docs || jsonb_build_array(
             jsonb_build_object('version', $2::text, 'effectiveFrom', $3::text, 'title', $4::text, 'summary', $5::text)
           ),
           updated_by = $6,
           updated_at = now()
       WHERE tenant_id = $1`,
      [session.tenantId, version, effectiveFrom, title, summary, session.userId],
    );
    await writeAudit(db, session, {
      action: "org_profile.rules_add",
      entity: "org_profile",
      entityId: null,
      summary: `기관 운영규정 버전 등록(${version}): ${title}`,
    });
  });

  revalidatePath("/audit");
  redirectAudit("org", "rules_saved");
}

export async function createSafetyLogAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const session = await requireManager();
  const category = text(formData, "category");
  const title = text(formData, "title");
  const inspectedOn = text(formData, "inspected_on");
  const cycleDays = Number.parseInt(text(formData, "cycle_days") || "180", 10);
  const nextDueOn = text(formData, "next_due_on");
  const inspectorName = text(formData, "inspector_name") || session.name;
  const result = text(formData, "result") || "pass";
  const findings = text(formData, "findings").slice(0, 1000);
  const correctiveAction = text(formData, "corrective_action").slice(0, 1000);

  if (!(SAFETY_CATEGORIES as readonly string[]).includes(category)) {
    return { errors: { form: "점검 구분을 선택해 주세요." } };
  }
  if (!title || title.length > 200) return { errors: { form: "점검 제목을 입력해 주세요." } };
  if (!isIsoDate(inspectedOn)) return { errors: { form: "점검일을 입력해 주세요." } };
  if (!(SAFETY_RESULTS as readonly string[]).includes(result)) {
    return { errors: { form: "점검 결과를 선택해 주세요." } };
  }

  const computedNextDue = isIsoDate(nextDueOn)
    ? nextDueOn
    : new Date(Date.parse(`${inspectedOn}T00:00:00Z`) + Math.max(1, cycleDays) * 86_400_000)
        .toISOString()
        .slice(0, 10);

  try {
    await withSession(session, async (db) => {
      const res = await db.query<{ id: string }>(
        `INSERT INTO facility_safety_logs
           (tenant_id, category, title, inspected_on, cycle_days, next_due_on, inspector_id,
            inspector_name, result, findings, corrective_action, created_by)
         VALUES ($1, $2, $3, $4::date, $5, $6::date, $7, $8, $9, $10, $11, $7)
         RETURNING id`,
        [
          session.tenantId,
          category,
          title,
          inspectedOn,
          Number.isFinite(cycleDays) && cycleDays > 0 ? cycleDays : 180,
          computedNextDue,
          session.userId,
          inspectorName,
          result,
          findings,
          correctiveAction,
        ],
      );
      await writeAudit(db, session, {
        action: "safety_log.create",
        entity: "facility_safety_log",
        entityId: res.rows[0].id,
        summary: `시설·안전 점검 일지 등록(${result}): ${title}`,
      });
    });
  } catch (error) {
    return { errors: { form: auditDbError(error, "시설·안전 점검 일지를 저장하지 못했습니다.") } };
  }

  revalidatePath("/audit");
  revalidatePath("/");
  redirectAudit("org", "safety_saved");
}

export async function resolveSafetyLogAction(formData: FormData) {
  const session = await requireManager();
  const logId = text(formData, "log_id");
  const actionNote = text(formData, "corrective_action").slice(0, 500);
  if (!isUuid(logId)) redirectAudit("org", undefined, "error=invalid");

  await withSession(session, async (db) => {
    await db.query(
      `UPDATE facility_safety_logs
       SET result = 'resolved',
           resolved_on = current_date,
           corrective_action = CASE WHEN length(btrim($2)) > 0 THEN $2 ELSE corrective_action END,
           updated_at = now()
       WHERE id = $1 AND tenant_id = $3`,
      [logId, actionNote, session.tenantId],
    );
    await writeAudit(db, session, {
      action: "safety_log.resolve",
      entity: "facility_safety_log",
      entityId: logId,
      summary: "시설·안전 보완 사항 조치 완료",
    });
  });

  revalidatePath("/audit");
  redirectAudit("org", "safety_resolved");
}

export async function createCaseMeetingAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const session = await requireSession();
  if (session.role === "guardian") return { errors: { form: "접근 권한이 없습니다." } };

  const meetingType = text(formData, "meeting_type") || "regular_case";
  const title = text(formData, "title");
  const heldDate = text(formData, "held_date");
  const heldTime = text(formData, "held_time") || "17:00";
  const location = text(formData, "location");
  const clientId = text(formData, "client_id");
  const participantsRaw = text(formData, "participant_names");
  const agenda = text(formData, "agenda").slice(0, 1000);
  const discussionSummary = text(formData, "discussion_summary");
  const decisions = text(formData, "decisions").slice(0, 2000);
  const followUpPlan = text(formData, "follow_up_plan").slice(0, 2000);

  if (!(CASE_MEETING_TYPES as readonly string[]).includes(meetingType)) {
    return { errors: { form: "회의 구분을 선택해 주세요." } };
  }
  if (!title || title.length > 200) return { errors: { form: "회의 제목을 입력해 주세요." } };
  if (!isIsoDate(heldDate)) return { errors: { form: "회의 일자를 입력해 주세요." } };
  if (!discussionSummary) return { errors: { form: "논의 내용을 입력해 주세요." } };

  const heldAt = new Date(`${heldDate}T${heldTime}:00+09:00`);
  if (Number.isNaN(heldAt.getTime())) return { errors: { form: "회의 시각을 확인해 주세요." } };

  const participantNames = participantsRaw
    ? participantsRaw.split(/[,，]/).map((s) => s.trim()).filter(Boolean)
    : [session.name];

  try {
    await withSession(session, async (db) => {
      const res = await db.query<{ id: string }>(
        `INSERT INTO case_meetings
           (tenant_id, client_id, meeting_type, held_at, location, title, chair_user_id,
            participant_user_ids, participant_names, agenda, discussion_summary,
            decisions, follow_up_plan, status, created_by, updated_by)
         VALUES ($1, $2, $3, $4::timestamptz, $5, $6, $7, ARRAY[$7]::uuid[], $8::text[], $9, $10, $11, $12, 'draft', $7, $7)
         RETURNING id`,
        [
          session.tenantId,
          isUuid(clientId) ? clientId : null,
          meetingType,
          heldAt.toISOString(),
          location,
          title,
          session.userId,
          participantNames,
          agenda,
          discussionSummary,
          decisions,
          followUpPlan,
        ],
      );
      await writeAudit(db, session, {
        action: "case_meeting.create",
        entity: "case_meeting",
        entityId: res.rows[0].id,
        summary: `사례회의록 초안 작성: ${title}`,
      });
    });
  } catch (error) {
    return { errors: { form: auditDbError(error, "사례회의록을 저장하지 못했습니다.") } };
  }

  revalidatePath("/audit");
  redirectAudit("quality", "meeting_saved");
}

export async function approveCaseMeetingAction(formData: FormData) {
  const session = await requireManager();
  const meetingId = text(formData, "meeting_id");
  if (!isUuid(meetingId)) redirectAudit("quality", undefined, "error=invalid");

  await withSession(session, async (db) => {
    await db.query(
      `UPDATE case_meetings SET status = 'approved', updated_by = $2 WHERE id = $1 AND tenant_id = $3`,
      [meetingId, session.userId, session.tenantId],
    );
    await writeAudit(db, session, {
      action: "case_meeting.approve",
      entity: "case_meeting",
      entityId: meetingId,
      summary: "사례회의록 승인",
    });
  });

  revalidatePath("/audit");
  redirectAudit("quality", "meeting_approved");
}

export async function createSatisfactionSurveyAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const session = await requireManager();
  const surveyPeriod = text(formData, "survey_period") || "2026-H2";
  const surveyTitle = text(formData, "survey_title") || `${surveyPeriod} 만족도 조사`;
  const target = text(formData, "target") || "guardian";
  const serviceTypeId = text(formData, "service_type_id");
  const sentCount = Number.parseInt(text(formData, "sent_count") || "0", 10);
  const respondedCount = Number.parseInt(text(formData, "responded_count") || "0", 10);
  const overallScore = Number(text(formData, "overall_score") || "0");
  const positiveFeedback = text(formData, "positive_feedback").slice(0, 1000);
  const improvementRequest = text(formData, "improvement_request").slice(0, 1000);
  const actionTaken = text(formData, "action_taken").slice(0, 1000);

  if (!(SURVEY_TARGETS as readonly string[]).includes(target)) {
    return { errors: { form: "조사 대상을 선택해 주세요." } };
  }
  if (!Number.isFinite(overallScore) || overallScore < 1 || overallScore > 5) {
    return { errors: { form: "평균 점수는 1.00~5.00 사이 숫자로 입력해 주세요." } };
  }
  if (sentCount > 0 && respondedCount > sentCount) {
    return { errors: { form: "응답자 수는 발송 수보다 클 수 없습니다." } };
  }

  try {
    await withSession(session, async (db) => {
      const res = await db.query<{ id: string }>(
        `INSERT INTO satisfaction_surveys
           (tenant_id, survey_period, survey_title, target, service_type_id, is_anonymous,
            channel, responded_on, sent_count, responded_count, overall_score,
            positive_feedback, improvement_request, action_taken,
            action_recorded_by, action_recorded_at, created_by)
         VALUES ($1, $2, $3, $4, $5, true, 'online', current_date, $6, $7, $8, $9, $10, $11, $12, $13, $14)
         RETURNING id`,
        [
          session.tenantId,
          surveyPeriod.slice(0, 40),
          surveyTitle.slice(0, 120),
          target,
          isUuid(serviceTypeId) ? serviceTypeId : null,
          sentCount > 0 ? sentCount : null,
          respondedCount > 0 ? respondedCount : null,
          overallScore,
          positiveFeedback,
          improvementRequest,
          actionTaken,
          actionTaken ? session.userId : null,
          actionTaken ? new Date().toISOString() : null,
          session.userId,
        ],
      );
      await writeAudit(db, session, {
        action: "satisfaction_survey.create",
        entity: "satisfaction_survey",
        entityId: res.rows[0].id,
        summary: `만족도 조사 기록(${surveyPeriod}, ${target}): 평점 ${overallScore}`,
      });
    });
  } catch (error) {
    return { errors: { form: auditDbError(error, "만족도 조사 결과를 저장하지 못했습니다.") } };
  }

  revalidatePath("/audit");
  redirectAudit("quality", "survey_saved");
}

export async function createCashbookEntryAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const session = await requireManager();
  const entryDate = text(formData, "entry_date");
  const serviceTypeId = text(formData, "service_type_id");
  const direction = text(formData, "direction");
  const accountType = text(formData, "account_type") || "bank";
  const category = text(formData, "category");
  const summary = text(formData, "summary");
  const counterparty = text(formData, "counterparty").slice(0, 120);
  const amount = Number.parseInt(text(formData, "amount"), 10);
  const voucherDocNo = text(formData, "voucher_doc_no").slice(0, 80);
  const memo = text(formData, "memo").slice(0, 300);

  if (!isIsoDate(entryDate)) return { errors: { form: "거래일자를 입력해 주세요." } };
  if (!["in", "out"].includes(direction)) return { errors: { form: "수입/지출 구분을 선택해 주세요." } };
  if (!(CASHBOOK_ACCOUNT_TYPES as readonly string[]).includes(accountType)) {
    return { errors: { form: "결제 수단을 선택해 주세요." } };
  }
  if (!(CASHBOOK_CATEGORIES as readonly string[]).includes(category)) {
    return { errors: { form: "회계 항목을 선택해 주세요." } };
  }
  if (category !== "operating" && !isUuid(serviceTypeId)) {
    return {
      errors: {
        form: "별표 2 분리 회계 원칙에 따라 공통 운영비를 제외한 모든 전표는 귀속 사업을 선택해야 합니다.",
      },
    };
  }
  if (!summary || summary.length > 300) return { errors: { form: "적요를 입력해 주세요." } };
  if (!Number.isFinite(amount) || amount <= 0 || amount > 500_000_000) {
    return { errors: { form: "금액은 1원 이상 정수로 입력해 주세요." } };
  }

  try {
    await withSession(session, async (db) => {
      const fiscalMonth = `${entryDate.slice(0, 7)}-01`;
      const res = await db.query<{ id: string }>(
        `INSERT INTO cashbook_entries
           (tenant_id, service_type_id, entry_date, fiscal_month, direction, account_type,
            category, summary, counterparty, amount, voucher_doc_no, memo, created_by)
         VALUES ($1, $2, $3::date, $4::date, $5, $6, $7, $8, $9, $10, $11, $12, $13)
         RETURNING id`,
        [
          session.tenantId,
          isUuid(serviceTypeId) ? serviceTypeId : null,
          entryDate,
          fiscalMonth,
          direction,
          accountType,
          category,
          summary,
          counterparty,
          amount,
          voucherDocNo,
          memo,
          session.userId,
        ],
      );
      await writeAudit(db, session, {
        action: "cashbook.create",
        entity: "cashbook_entry",
        entityId: res.rows[0].id,
        summary: `금전출납부 전표 등록(${direction === "in" ? "수입" : "지출"} ${amount.toLocaleString("ko-KR")}원): ${summary}`,
        detail: { serviceTypeId: serviceTypeId || null, category, amount },
      });
    });
  } catch (error) {
    return { errors: { form: auditDbError(error, "금전출납부 전표를 저장하지 못했습니다.") } };
  }

  revalidatePath("/audit");
  redirectAudit("cashbook", "cashbook_saved");
}

export async function voidCashbookEntryAction(formData: FormData) {
  const session = await requireManager();
  const entryId = text(formData, "entry_id");
  const voidReason = text(formData, "void_reason").slice(0, 300);
  if (session.role !== "owner" || !isUuid(entryId) || !voidReason) {
    redirectAudit("cashbook", undefined, "error=permission");
  }

  await withSession(session, async (db) => {
    await db.query(
      `UPDATE cashbook_entries
       SET status = 'voided', void_reason = $2, updated_by = $3
       WHERE id = $1 AND tenant_id = $4`,
      [entryId, voidReason, session.userId, session.tenantId],
    );
    await writeAudit(db, session, {
      action: "cashbook.void",
      entity: "cashbook_entry",
      entityId: entryId,
      summary: `금전출납부 전표 취소(원장): ${voidReason}`,
    });
  });

  revalidatePath("/audit");
  redirectAudit("cashbook", "cashbook_voided");
}

export async function updateGuardRuleAction(formData: FormData) {
  const session = await requireManager();
  const ruleId = text(formData, "rule_id");
  const severity = text(formData, "severity");
  const enabled = text(formData, "enabled") === "true";
  const minGapRaw = text(formData, "min_gap_minutes");
  const maxRetroRaw = text(formData, "max_retro_days");

  if (session.role !== "owner" || !isUuid(ruleId) || !["warn", "block", "info"].includes(severity)) {
    redirectAudit("guards", undefined, "error=permission");
  }

  await withSession(session, async (db) => {
    const existing = await db.query<{ code: string; rule_no: string; params: Record<string, unknown> }>(
      `SELECT code, rule_no, params FROM audit_guard_rules WHERE id = $1 AND tenant_id = $2`,
      [ruleId, session.tenantId],
    );
    const row = existing.rows[0];
    if (!row) return;
    const nextParams: Record<string, unknown> = { ...(row.params ?? {}) };
    if (minGapRaw && Number.isFinite(Number(minGapRaw)) && Number(minGapRaw) >= 1 && Number(minGapRaw) <= 60) {
      nextParams.min_gap_minutes = Number(minGapRaw);
    }
    if (maxRetroRaw && Number.isFinite(Number(maxRetroRaw)) && Number(maxRetroRaw) >= 1 && Number(maxRetroRaw) <= 90) {
      nextParams.max_retro_days = Number(maxRetroRaw);
    }

    await db.query(
      `UPDATE audit_guard_rules
       SET severity = $2, enabled = $3, params = $4::jsonb, updated_by = $5, updated_at = now()
       WHERE id = $1 AND tenant_id = $6`,
      [ruleId, severity, enabled, JSON.stringify(nextParams), session.userId, session.tenantId],
    );
    await writeAudit(db, session, {
      action: "guard_rule.update",
      entity: "audit_guard_rule",
      entityId: ruleId,
      summary: `${row.rule_no}(${row.code}) 설정 변경: ${enabled ? "활성" : "비활성"}, 강도 ${severity}`,
      detail: { severity, enabled, params: nextParams },
    });
  });

  revalidatePath("/audit");
  redirectAudit("guards", "guard_saved");
}

export async function createRetroCaseAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const session = await requireManager();
  const appointmentId = text(formData, "appointment_id");
  const paymentDate = text(formData, "payment_date");
  const isCancelRepay = text(formData, "is_cancel_repay") === "on";
  const amount = Number.parseInt(text(formData, "amount"), 10);
  const approvalNo = text(formData, "approval_no").slice(0, 60);
  const reasonCode = text(formData, "reason_code") || "other";
  const reasonDetail = text(formData, "reason_detail");
  const evidenceSummary = text(formData, "evidence_summary").slice(0, 500);

  if (!isUuid(appointmentId)) return { errors: { form: "대상 회기를 선택해 주세요." } };
  if (!isIsoDate(paymentDate)) return { errors: { form: "실제 결제일을 입력해 주세요." } };
  if (!Number.isFinite(amount) || amount <= 0) return { errors: { form: "결제 금액을 입력해 주세요." } };
  if (!(RETRO_REASON_CODES as readonly string[]).includes(reasonCode)) {
    return { errors: { form: "사유 구분을 선택해 주세요." } };
  }
  if (!reasonDetail) return { errors: { form: "소급결제 사유 상세를 입력해 주세요." } };

  try {
    await withSession(session, async (db) => {
      const apptRes = await db.query<{
        client_id: string;
        service_registration_id: string | null;
        service_date: string;
        note_approved: boolean;
      }>(
        `SELECT a.client_id, a.service_registration_id,
                to_char((a.start_at AT TIME ZONE 'Asia/Seoul')::date, 'YYYY-MM-DD') AS service_date,
                EXISTS (
                  SELECT 1 FROM session_notes n
                  WHERE n.appointment_id = a.id AND n.tenant_id = a.tenant_id AND n.status = 'approved'
                ) AS note_approved
         FROM appointments a
         WHERE a.id = $1 AND a.tenant_id = $2`,
        [appointmentId, session.tenantId],
      );
      const appt = apptRes.rows[0];
      if (!appt) throw new Error("appointment not found");
      if (paymentDate < appt.service_date || (paymentDate === appt.service_date && !isCancelRepay)) {
        throw Object.assign(new Error("invalid retro dates"), { code: "23514" });
      }

      const res = await db.query<{ id: string }>(
        `INSERT INTO retro_payment_cases
           (tenant_id, client_id, appointment_id, service_registration_id, service_date,
            payment_date, is_cancel_repay, amount, approval_no, reason_code, reason_detail,
            evidence_summary, session_note_linked, status, requested_by)
         VALUES ($1, $2, $3, $4, $5::date, $6::date, $7, $8, $9, $10, $11, $12, $13, 'pending', $14)
         RETURNING id`,
        [
          session.tenantId,
          appt.client_id,
          appointmentId,
          appt.service_registration_id,
          appt.service_date,
          paymentDate,
          isCancelRepay,
          amount,
          approvalNo,
          reasonCode,
          reasonDetail,
          evidenceSummary,
          appt.note_approved,
          session.userId,
        ],
      );
      await writeAudit(db, session, {
        action: "retro_payment.create",
        entity: "retro_payment_case",
        entityId: res.rows[0].id,
        summary: `AG-07 소급결제 사유서 등록(${appt.service_date} → ${paymentDate}, ${amount.toLocaleString("ko-KR")}원)`,
      });
    });
  } catch (error) {
    return { errors: { form: auditDbError(error, "소급결제 사유서를 저장하지 못했습니다.") } };
  }

  revalidatePath("/audit");
  revalidatePath("/");
  redirectAudit("guards", "retro_saved");
}

export async function decideRetroCaseAction(formData: FormData) {
  const session = await requireManager();
  const caseId = text(formData, "case_id");
  const decision = text(formData, "decision");
  const decisionNote = text(formData, "decision_note").slice(0, 500);
  const evidenceSummary = text(formData, "evidence_summary").slice(0, 500);
  if (session.role !== "owner" || !isUuid(caseId) || !["approved", "rejected"].includes(decision)) {
    redirectAudit("guards", undefined, "error=permission");
  }

  await withSession(session, async (db) => {
    await db.query(
      `UPDATE retro_payment_cases
       SET status = $2,
           decision_note = $3,
           evidence_summary = CASE WHEN length(btrim($4)) > 0 THEN $4 ELSE evidence_summary END,
           decided_by = $5,
           decided_at = now()
       WHERE id = $1 AND tenant_id = $6`,
      [caseId, decision, decisionNote, evidenceSummary, session.userId, session.tenantId],
    );
    await writeAudit(db, session, {
      action: `retro_payment.${decision}`,
      entity: "retro_payment_case",
      entityId: caseId,
      summary: `소급결제 사유서 원장 ${decision === "approved" ? "승인" : "반려"}`,
      detail: { decision, decisionNote },
    });
  });

  revalidatePath("/audit");
  revalidatePath("/");
  redirectAudit("guards", decision === "approved" ? "retro_approved" : "retro_rejected");
}

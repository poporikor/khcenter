"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireManager, requireSession } from "@/lib/auth";
import { withSession } from "@/lib/db";
import { isUuid, todayIso, type FormState } from "@/lib/validation";

const text = (formData: FormData, key: string) => String(formData.get(key) ?? "").trim();

class ServiceOverlapError extends Error {}

function isDateOnly(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function serviceErrorMessage(error: unknown) {
  if (error instanceof ServiceOverlapError) return error.message;
  const code = (error as { code?: string }).code;
  if (code === "23514")
    return "중복 지원 조합입니다. 예외 사유와 증빙 설명을 입력하면 원장 승인 후 등록할 수 있습니다.";
  if (code === "23505") return "이미 등록했거나 승인 대기 중인 사업입니다.";
  if (code === "42501") return "권한이 없습니다. 원장만 중복 예외를 승인할 수 있습니다.";
  if (code === "23503") return "아동이나 사업 설정을 찾을 수 없습니다.";
  return "사업을 등록하지 못했습니다. 다시 시도해 주세요.";
}

export async function addServiceRegistration(
  clientId: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const session = await requireManager();
  if (!isUuid(clientId)) return { errors: { form: "아동을 찾을 수 없습니다." } };

  const serviceTypeId = text(formData, "service_type_id");
  const area = text(formData, "area");
  const startedOn = text(formData, "started_on") || todayIso();
  const reason = text(formData, "exception_reason");
  const evidence = text(formData, "exception_evidence");

  const errors: Record<string, string> = {};
  if (!isUuid(serviceTypeId)) errors.serviceTypeId = "사업을 선택해 주세요.";
  if (area.length > 60) errors.area = "영역은 60자 이내로 입력해 주세요.";
  if (!isDateOnly(startedOn)) errors.startedOn = "시작일을 YYYY-MM-DD 형식으로 입력해 주세요.";
  if (reason.length > 1000) errors.exceptionReason = "예외 사유는 1000자 이내로 입력해 주세요.";
  if (evidence.length > 1000) errors.exceptionEvidence = "증빙 설명은 1000자 이내로 입력해 주세요.";
  if ((reason && !evidence) || (!reason && evidence)) {
    errors.exceptionReason = "예외 사유와 증빙 설명을 모두 입력해 주세요.";
  }
  if (Object.keys(errors).length > 0) return { errors };

  let outcome: "active" | "pending";
  try {
    outcome = await withSession(session, async (db) => {
      const client = await db.query("SELECT id FROM clients WHERE id = $1", [clientId]);
      if (!client.rowCount) throw new Error("not found");

      const serviceType = await db.query(
        "SELECT id FROM service_types WHERE id = $1 AND active",
        [serviceTypeId],
      );
      if (!serviceType.rowCount) throw new Error("service type not found");

      const conflict = await db.query<{
        other_service_type_id: string;
        other_name: string;
        other_area: string | null;
      }>(
        `SELECT other_service_type_id, other_name, other_area
         FROM app.service_registration_conflict($1, $2, $3, $4, NULL)`,
        [session.tenantId, clientId, serviceTypeId, area || null],
      );

      if (conflict.rows.length > 0) {
        if (!reason || !evidence) {
          throw new ServiceOverlapError(
            `${conflict.rows[0].other_name} 사업과 함께 등록할 수 없습니다. 예외 사유와 증빙 설명을 입력하면 원장 승인 후 등록할 수 있습니다.`,
          );
        }
        await db.query(
          `INSERT INTO client_service_registrations
             (tenant_id, client_id, service_type_id, area, status, started_on,
              exception_reason, exception_evidence, exception_status, requested_by, created_by)
           VALUES ($1, $2, $3, $4, 'pending', $5::date, $6, $7, 'pending', $8, $8)`,
          [
            session.tenantId,
            clientId,
            serviceTypeId,
            area || null,
            startedOn,
            reason,
            evidence,
            session.userId,
          ],
        );
        return "pending";
      }

      await db.query(
        `INSERT INTO client_service_registrations
           (tenant_id, client_id, service_type_id, area, status, started_on,
            exception_status, created_by)
         VALUES ($1, $2, $3, $4, 'active', $5::date, 'none', $6)`,
        [session.tenantId, clientId, serviceTypeId, area || null, startedOn, session.userId],
      );
      return "active";
    });
  } catch (error) {
    return { errors: { form: serviceErrorMessage(error) } };
  }

  revalidatePath(`/clients/${clientId}`);
  revalidatePath(`/clients/${clientId}/edit`);
  redirect(
    `/clients/${clientId}/edit?saved=${
      outcome === "pending" ? "service-pending" : "service"
    }`,
  );
}

export async function approveServiceRegistration(registrationId: string) {
  const session = await requireSession();
  if (session.role !== "owner") redirect("/");
  if (!isUuid(registrationId)) redirect("/clients?error=service");

  let clientId: string;
  try {
    clientId = await withSession(session, async (db) => {
      const result = await db.query<{ client_id: string }>(
        `UPDATE client_service_registrations
         SET status = 'active', exception_status = 'approved',
             decided_by = $1, decided_at = now(), updated_at = now()
         WHERE id = $2 AND tenant_id = $3 AND status = 'pending'
         RETURNING client_id`,
        [session.userId, registrationId, session.tenantId],
      );
      if (!result.rows[0]) throw new Error("not found");
      return result.rows[0].client_id;
    });
  } catch {
    redirect("/clients?error=service");
  }

  revalidatePath(`/clients/${clientId}`);
  revalidatePath(`/clients/${clientId}/edit`);
  redirect(`/clients/${clientId}/edit?saved=service-approved`);
}

export async function rejectServiceRegistration(registrationId: string) {
  const session = await requireSession();
  if (session.role !== "owner") redirect("/");
  if (!isUuid(registrationId)) redirect("/clients?error=service");

  let clientId: string;
  try {
    clientId = await withSession(session, async (db) => {
      const result = await db.query<{ client_id: string }>(
        `UPDATE client_service_registrations
         SET status = 'rejected', exception_status = 'rejected',
             decided_by = $1, decided_at = now(), updated_at = now()
         WHERE id = $2 AND tenant_id = $3 AND status = 'pending'
         RETURNING client_id`,
        [session.userId, registrationId, session.tenantId],
      );
      if (!result.rows[0]) throw new Error("not found");
      return result.rows[0].client_id;
    });
  } catch {
    redirect("/clients?error=service");
  }

  revalidatePath(`/clients/${clientId}`);
  revalidatePath(`/clients/${clientId}/edit`);
  redirect(`/clients/${clientId}/edit?saved=service-rejected`);
}

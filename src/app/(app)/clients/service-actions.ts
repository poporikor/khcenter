"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { recordAudit } from "@/lib/audit";
import { requireManager, requireSession } from "@/lib/auth";
import { withSession } from "@/lib/db";
import { formatMessage, type Messages } from "@/lib/i18n";
import { getRequestMessages } from "@/lib/i18n/server";
import { isUuid, todayIso, type FormState } from "@/lib/validation";

const text = (formData: FormData, key: string) => String(formData.get(key) ?? "").trim();

class ServiceOverlapError extends Error {}
class ServiceAreaError extends Error {}

function isDateOnly(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function serviceErrorMessage(m: Messages, error: unknown) {
  const forms = m.validation.forms;
  if (error instanceof ServiceOverlapError) {
    return formatMessage(forms.serviceOverlap, { name: error.message });
  }
  if (error instanceof ServiceAreaError) return forms[error.message] ?? forms.serviceSaveFailed;
  const code = (error as { code?: string }).code;
  if (code === "23514") return forms.serviceOverlapBlocked;
  if (code === "23505") return forms.serviceDuplicate;
  if (code === "42501") return forms.servicePermission;
  if (code === "23503") return forms.serviceMissingRefs;
  return forms.serviceSaveFailed;
}

export async function addServiceRegistration(
  clientId: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const session = await requireManager();
  const { messages: m } = await getRequestMessages();
  const forms = m.validation.forms;
  if (!isUuid(clientId)) return { errors: { form: m.actions.clientNotFound } };

  const serviceTypeId = text(formData, "service_type_id");
  const area = text(formData, "area");
  const areaMemo = text(formData, "area_memo");
  const startedOn = text(formData, "started_on") || todayIso();
  const reason = text(formData, "exception_reason");
  const evidence = text(formData, "exception_evidence");

  const errors: Record<string, string> = {};
  if (!isUuid(serviceTypeId)) errors.serviceTypeId = forms.serviceTypeRequired;
  if (area.length > 40) errors.area = forms.serviceAreaRequired;
  if (areaMemo.length > 120) errors.areaMemo = forms.serviceAreaMemoTooLong;
  if (area === "other" && !areaMemo) errors.areaMemo = forms.serviceAreaMemoRequired;
  if (!isDateOnly(startedOn)) errors.startedOn = forms.serviceStartDateInvalid;
  if (reason.length > 1000) errors.exceptionReason = forms.serviceReasonTooLong;
  if (evidence.length > 1000) errors.exceptionEvidence = forms.serviceEvidenceTooLong;
  if ((reason && !evidence) || (!reason && evidence)) {
    errors.exceptionReason = forms.serviceExceptionPair;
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

      if (area) {
        const areaConfig = await db.query(
          "SELECT 1 FROM service_areas WHERE code = $1 AND active",
          [area],
        );
        if (!areaConfig.rowCount) {
          throw new ServiceAreaError("serviceAreaRequired");
        }
      }
      if (area === "other" && !areaMemo) {
        throw new ServiceAreaError("serviceAreaMemoRequired");
      }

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
          throw new ServiceOverlapError(conflict.rows[0].other_name);
        }
        await db.query(
          `INSERT INTO client_service_registrations
             (tenant_id, client_id, service_type_id, area, area_memo, status, started_on,
              exception_reason, exception_evidence, exception_status, requested_by, created_by)
           VALUES ($1, $2, $3, $4, $5, 'pending', $6::date, $7, $8, 'pending', $9, $9)`,
          [
            session.tenantId,
            clientId,
            serviceTypeId,
            area || null,
            area === "other" ? areaMemo : null,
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
           (tenant_id, client_id, service_type_id, area, area_memo, status, started_on,
            exception_status, created_by)
         VALUES ($1, $2, $3, $4, $5, 'active', $6::date, 'none', $7)`,
        [
          session.tenantId,
          clientId,
          serviceTypeId,
          area || null,
          area === "other" ? areaMemo : null,
          startedOn,
          session.userId,
        ],
      );
      return "active";
    });
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (error instanceof ServiceOverlapError || code === "23514") {
      await recordAudit(session, {
        action: "service.overlap_blocked",
        entity: "client",
        entityId: clientId,
        summary: serviceErrorMessage(m, error),
        detail: { serviceTypeId, area },
      }).catch(() => undefined);
    }
    return { errors: { form: serviceErrorMessage(m, error) } };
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

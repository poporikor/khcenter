"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireManager } from "@/lib/auth";
import { withSession } from "@/lib/db";
import {
  isUuid,
  RELATION_OPTIONS,
  validateClientInput,
  type FormState,
} from "@/lib/validation";

const text = (formData: FormData, key: string) => String(formData.get(key) ?? "").trim();
const checked = (formData: FormData, key: string) => formData.get(key) === "on";

function dbErrorMessage(error: unknown) {
  const code = (error as { code?: string }).code;
  if (code === "23503") return "선택한 담당 치료사나 보호자가 이 센터에 없습니다.";
  if (code === "23505") return "이미 같은 보호자 연결이 있습니다. 관계를 확인해 주세요.";
  if (code === "42501") return "권한이 없습니다.";
  return "저장하지 못했습니다. 입력값을 확인해 주세요.";
}

function parseClient(formData: FormData) {
  return {
    name: text(formData, "name"),
    birthDate: text(formData, "birthDate"),
    gender: text(formData, "gender"),
    ageGroup: text(formData, "ageGroup") || "child",
    status: text(formData, "status") || "active",
    primaryStaffId: text(formData, "primary_staff_id"),
    referralSource: text(formData, "referral_source"),
    memo: text(formData, "memo"),
  };
}

export async function createClient(_prev: FormState, formData: FormData): Promise<FormState> {
  const session = await requireManager();
  const input = parseClient(formData);
  const errors = validateClientInput(input);
  if (Object.keys(errors).length > 0) return { errors };

  let id: string;
  try {
    id = await withSession(session, async (db) => {
      const result = await db.query<{ id: string }>(
        `INSERT INTO clients
           (tenant_id, name, birth_date, gender, age_group, status, primary_staff_id,
            referral_source, memo, closed_at)
         VALUES ($1, $2, $3::date, $4, $5, $6, $7, $8, $9,
                 CASE WHEN $6 = 'closed' THEN now() ELSE NULL END)
         RETURNING id`,
        [
          session.tenantId,
          input.name,
          input.birthDate,
          input.gender || null,
          input.ageGroup,
          input.status,
          input.primaryStaffId || null,
          input.referralSource || null,
          input.memo || null,
        ],
      );
      return result.rows[0].id;
    });
  } catch (error) {
    return { errors: { form: dbErrorMessage(error) } };
  }

  revalidatePath("/clients");
  redirect(`/clients/${id}/edit?saved=1`);
}

export async function updateClient(
  clientId: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const session = await requireManager();
  if (!isUuid(clientId)) return { errors: { form: "아동을 찾을 수 없습니다." } };

  const input = parseClient(formData);
  const errors = validateClientInput(input);
  if (Object.keys(errors).length > 0) return { errors };

  try {
    const rowCount = await withSession(session, async (db) => {
      const result = await db.query(
        `UPDATE clients SET
           name = $1, birth_date = $2::date, gender = $3, age_group = $4, status = $5,
           primary_staff_id = $6, referral_source = $7, memo = $8,
           closed_at = CASE WHEN $5 = 'closed' THEN COALESCE(closed_at, now()) ELSE NULL END
         WHERE id = $9 AND tenant_id = $10
         RETURNING id`,
        [
          input.name,
          input.birthDate,
          input.gender || null,
          input.ageGroup,
          input.status,
          input.primaryStaffId || null,
          input.referralSource || null,
          input.memo || null,
          clientId,
          session.tenantId,
        ],
      );
      return result.rowCount ?? 0;
    });
    if (rowCount === 0) return { errors: { form: "아동을 찾을 수 없습니다." } };
  } catch (error) {
    return { errors: { form: dbErrorMessage(error) } };
  }

  revalidatePath("/clients");
  revalidatePath(`/clients/${clientId}`);
  redirect(`/clients/${clientId}/edit?saved=1`);
}

export async function linkGuardian(
  clientId: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const session = await requireManager();
  if (!isUuid(clientId)) return { errors: { form: "아동을 찾을 수 없습니다." } };

  const guardianId = text(formData, "guardian_id");
  const role = text(formData, "role");
  if (!isUuid(guardianId)) return { errors: { guardian_id: "보호자를 선택해 주세요." } };
  if (!RELATION_OPTIONS.some((option) => option.value === role)) {
    return { errors: { role: "관계를 다시 선택해 주세요." } };
  }

  try {
    await withSession(session, async (db) => {
      await db.query(
        `INSERT INTO client_guardians
           (tenant_id, client_id, guardian_id, role, is_legal_rep, is_payer, is_notifier,
            is_signer, can_view_report)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         ON CONFLICT (client_id, guardian_id, role) DO UPDATE SET
           is_legal_rep = EXCLUDED.is_legal_rep,
           is_payer = EXCLUDED.is_payer,
           is_notifier = EXCLUDED.is_notifier,
           is_signer = EXCLUDED.is_signer,
           can_view_report = EXCLUDED.can_view_report`,
        [
          session.tenantId,
          clientId,
          guardianId,
          role,
          checked(formData, "is_legal_rep"),
          checked(formData, "is_payer"),
          checked(formData, "is_notifier"),
          checked(formData, "is_signer"),
          checked(formData, "can_view_report"),
        ],
      );
    });
  } catch (error) {
    return { errors: { form: dbErrorMessage(error) } };
  }

  revalidatePath("/clients");
  revalidatePath(`/clients/${clientId}`);
  redirect(`/clients/${clientId}/edit?saved=1`);
}

export async function updateGuardianLink(
  clientId: string,
  linkId: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const session = await requireManager();
  if (!isUuid(clientId) || !isUuid(linkId)) {
    return { errors: { form: "연결 정보를 찾을 수 없습니다." } };
  }

  const role = text(formData, "role");
  if (!RELATION_OPTIONS.some((option) => option.value === role)) {
    return { errors: { role: "관계를 다시 선택해 주세요." } };
  }

  try {
    const rowCount = await withSession(session, async (db) => {
      const result = await db.query(
        `UPDATE client_guardians SET
           role = $1, is_legal_rep = $2, is_payer = $3, is_notifier = $4,
           is_signer = $5, can_view_report = $6
         WHERE id = $7 AND client_id = $8 AND tenant_id = $9
         RETURNING id`,
        [
          role,
          checked(formData, "is_legal_rep"),
          checked(formData, "is_payer"),
          checked(formData, "is_notifier"),
          checked(formData, "is_signer"),
          checked(formData, "can_view_report"),
          linkId,
          clientId,
          session.tenantId,
        ],
      );
      return result.rowCount ?? 0;
    });
    if (rowCount === 0) return { errors: { form: "연결 정보를 찾을 수 없습니다." } };
  } catch (error) {
    return { errors: { form: dbErrorMessage(error) } };
  }

  revalidatePath("/clients");
  revalidatePath(`/clients/${clientId}`);
  redirect(`/clients/${clientId}/edit?saved=1`);
}

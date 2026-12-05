"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireManager } from "@/lib/auth";
import { withSession } from "@/lib/db";
import { isUuid, validateGuardianInput, type FormState } from "@/lib/validation";

const text = (formData: FormData, key: string) => String(formData.get(key) ?? "").trim();

function dbErrorMessage(error: unknown) {
  const code = (error as { code?: string }).code;
  if (code === "42501") return "권한이 없습니다.";
  return "저장하지 못했습니다. 입력값을 확인해 주세요.";
}

function parseGuardian(formData: FormData) {
  return {
    name: text(formData, "name"),
    relation: text(formData, "relation") || "other",
    phone: text(formData, "phone"),
    email: text(formData, "email"),
  };
}

export async function createGuardian(_prev: FormState, formData: FormData): Promise<FormState> {
  const session = await requireManager();
  const input = parseGuardian(formData);
  const errors = validateGuardianInput(input);
  if (Object.keys(errors).length > 0) return { errors };

  let id: string;
  try {
    id = await withSession(session, async (db) => {
      const result = await db.query<{ id: string }>(
        `INSERT INTO guardians (tenant_id, name, relation, phone, email)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id`,
        [session.tenantId, input.name, input.relation, input.phone || null, input.email || null],
      );
      return result.rows[0].id;
    });
  } catch (error) {
    return { errors: { form: dbErrorMessage(error) } };
  }

  const clientId = text(formData, "clientId");
  revalidatePath("/clients");
  if (isUuid(clientId)) redirect(`/clients/${clientId}/edit?saved=1`);
  redirect(`/guardians/${id}/edit?saved=1`);
}

export async function updateGuardian(
  guardianId: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const session = await requireManager();
  if (!isUuid(guardianId)) return { errors: { form: "보호자를 찾을 수 없습니다." } };

  const input = parseGuardian(formData);
  const errors = validateGuardianInput(input);
  if (Object.keys(errors).length > 0) return { errors };

  try {
    const rowCount = await withSession(session, async (db) => {
      const result = await db.query(
        `UPDATE guardians SET name = $1, relation = $2, phone = $3, email = $4
         WHERE id = $5 AND tenant_id = $6
         RETURNING id`,
        [
          input.name,
          input.relation,
          input.phone || null,
          input.email || null,
          guardianId,
          session.tenantId,
        ],
      );
      return result.rowCount ?? 0;
    });
    if (rowCount === 0) return { errors: { form: "보호자를 찾을 수 없습니다." } };
  } catch (error) {
    return { errors: { form: dbErrorMessage(error) } };
  }

  revalidatePath("/clients");
  redirect(`/guardians/${guardianId}/edit?saved=1`);
}

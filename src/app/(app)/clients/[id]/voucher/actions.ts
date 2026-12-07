"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireManager } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { withSession } from "@/lib/db";
import type { ServiceGrade } from "@/lib/service-profile-rules";
import { validateDeduction, validateVoucherAccountInput } from "@/lib/voucher-rules";
import { isUuid, type FormState } from "@/lib/validation";

const text = (formData: FormData, key: string) => String(formData.get(key) ?? "").trim();

function voucherErrorMessage(error: unknown) {
  const code = (error as { code?: string }).code;
  if (code === "23505") return "이 사업의 잔여 정보가 이미 있습니다.";
  if (code === "23514") return "잔여 정보를 저장할 수 없습니다. 이용 기간과 등급을 확인해 주세요.";
  if (code === "42501") return "권한이 없습니다.";
  return "잔여 정보를 저장하지 못했습니다. 다시 시도해 주세요.";
}

export async function createVoucherAccount(
  clientId: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const session = await requireManager();
  if (!isUuid(clientId)) return { errors: { form: "아동을 찾을 수 없습니다." } };

  const input = {
    gradeCode: text(formData, "grade_code"),
    periodStart: text(formData, "period_start"),
    periodEnd: text(formData, "period_end"),
    monthlyLimit: text(formData, "monthly_limit"),
    remainingSessions: text(formData, "remaining_sessions"),
    expiresOn: text(formData, "expires_on"),
  };
  const registrationId = text(formData, "registration_id");
  const errors = validateVoucherAccountInput(input);
  if (!isUuid(registrationId)) errors.form = "사업을 찾을 수 없습니다.";
  if (Object.keys(errors).length > 0) return { errors };

  try {
    await withSession(session, async (db) => {
      const registration = await db.query<{
        service_type_id: string;
        service_name: string;
        badge_key: string;
      }>(
        `SELECT r.service_type_id, st.name AS service_name, st.badge_key
         FROM client_service_registrations r
         JOIN service_types st ON st.id = r.service_type_id AND st.tenant_id = r.tenant_id
         WHERE r.id = $1 AND r.client_id = $2 AND r.status = 'active'`,
        [registrationId, clientId],
      );
      const row = registration.rows[0];
      if (!row) throw new Error("registration not found");

      const version = await db.query<{
        id: string;
        grade_table: ServiceGrade[];
        term_limit: number | null;
      }>(
        `SELECT id, grade_table, term_session_limit AS term_limit
         FROM service_profile_versions
         WHERE service_type_id = $1 AND effective_from <= $2::date
         ORDER BY effective_from DESC, version DESC
         LIMIT 1`,
        [row.service_type_id, input.periodStart],
      );
      const profile = version.rows[0];
      if (!profile) throw new Error("profile version not found");
      const grade = (profile.grade_table ?? []).find((item) => item.code === input.gradeCode);
      if (!grade) throw new Error("grade not found");

      const account = await db.query<{ id: string }>(
        `INSERT INTO voucher_accounts
           (tenant_id, registration_id, profile_version_id, grade_code, grade_label,
            income_basis, government_support, self_pay, period_start, period_end,
            monthly_limit, term_limit, remaining_sessions, expires_on, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::date, $10::date, $11, $12, $13, $14::date, $15)
         RETURNING id`,
        [
          session.tenantId,
          registrationId,
          profile.id,
          grade.code,
          grade.label,
          grade.incomeBasis,
          grade.governmentSupport,
          grade.selfPay,
          input.periodStart,
          input.periodEnd,
          Number(input.monthlyLimit),
          profile.term_limit,
          Number(input.remainingSessions),
          input.expiresOn,
          session.userId,
        ],
      );

      await writeAudit(db, session, {
        action: "voucher.open",
        entity: "voucher_account",
        entityId: account.rows[0].id,
        summary: `${row.service_name} ${grade.label} 잔여 ${input.remainingSessions}회 등록`,
        detail: { gradeCode: grade.code, remaining: Number(input.remainingSessions) },
      });
    });
  } catch (error) {
    return { errors: { form: voucherErrorMessage(error) } };
  }

  revalidatePath(`/clients/${clientId}`);
  revalidatePath(`/clients/${clientId}/voucher`);
  revalidatePath("/");
  redirect(`/clients/${clientId}/voucher?saved=opened`);
}

export async function deductVoucher(
  clientId: string,
  accountId: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const session = await requireManager();
  if (!isUuid(clientId) || !isUuid(accountId)) {
    return { errors: { form: "잔여 정보를 찾을 수 없습니다." } };
  }
  const amount = text(formData, "amount");
  const memo = text(formData, "memo");
  if (memo.length > 200) return { errors: { memo: "메모는 200자 이내로 입력해 주세요." } };

  try {
    await withSession(session, async (db) => {
      const account = await db.query<{
        remaining_sessions: number;
        service_name: string;
        grade_label: string;
      }>(
        `SELECT va.remaining_sessions, st.name AS service_name, va.grade_label
         FROM voucher_accounts va
         JOIN client_service_registrations r
           ON r.id = va.registration_id AND r.tenant_id = va.tenant_id
         JOIN service_types st ON st.id = r.service_type_id AND st.tenant_id = r.tenant_id
         WHERE va.id = $1 AND va.tenant_id = $2 AND r.client_id = $3
         FOR UPDATE OF va`,
        [accountId, session.tenantId, clientId],
      );
      const row = account.rows[0];
      if (!row) throw new Error("account not found");
      const errors = validateDeduction(amount, row.remaining_sessions);
      if (errors.amount) throw new Error(errors.amount);

      const after = row.remaining_sessions - Number(amount);
      await db.query(
        "UPDATE voucher_accounts SET remaining_sessions = $1, updated_at = now() WHERE id = $2",
        [after, accountId],
      );
      await writeAudit(db, session, {
        action: "voucher.deduct",
        entity: "voucher_account",
        entityId: accountId,
        summary: `${row.service_name} ${row.grade_label} ${amount}회 차감 (${row.remaining_sessions}→${after})`,
        detail: {
          amount: Number(amount),
          before: row.remaining_sessions,
          after,
          memo: memo || null,
        },
      });
    });
  } catch (error) {
    const message = (error as Error).message;
    if (/차감|잔여/.test(message)) return { errors: { amount: message } };
    return { errors: { form: voucherErrorMessage(error) } };
  }

  revalidatePath(`/clients/${clientId}`);
  revalidatePath(`/clients/${clientId}/voucher`);
  revalidatePath("/");
  redirect(`/clients/${clientId}/voucher?saved=deducted`);
}

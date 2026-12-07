"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireManager } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { isMonthKey, monthBounds } from "@/lib/billing-rules";
import { withSession } from "@/lib/db";
import { isUuid, type FormState } from "@/lib/validation";

const text = (formData: FormData, key: string) => String(formData.get(key) ?? "").trim();

const isDateOnly = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

export async function addPayment(_prev: FormState, formData: FormData): Promise<FormState> {
  const session = await requireManager();
  const clientId = text(formData, "client_id");
  const appointmentId = text(formData, "appointment_id");
  const category = text(formData, "category");
  const amount = text(formData, "amount");
  const month = text(formData, "billing_month");
  const paidOn = text(formData, "paid_on");
  const memo = text(formData, "memo");

  const errors: Record<string, string> = {};
  if (!isUuid(clientId)) errors.clientId = "아동을 선택해 주세요.";
  if (appointmentId && !isUuid(appointmentId)) errors.appointmentId = "회기를 다시 선택해 주세요.";
  if (!["private", "copay"].includes(category)) errors.category = "수납 구분을 선택해 주세요.";
  if (!/^\d+$/.test(amount) || Number(amount) <= 0 || Number(amount) > 10_000_000) {
    errors.amount = "금액은 1~10,000,000원 사이 숫자로 입력해 주세요.";
  }
  if (!isMonthKey(month)) errors.billingMonth = "귀속 월을 선택해 주세요.";
  if (!isDateOnly(paidOn)) errors.paidOn = "수납일을 확인해 주세요.";
  if (memo.length > 200) errors.memo = "메모는 200자 이내로 입력해 주세요.";
  if (Object.keys(errors).length > 0) return { errors };

  const { start } = monthBounds(month);
  try {
    await withSession(session, async (db) => {
      let serviceRegistrationId: string | null = null;
      if (appointmentId) {
        const appointment = await db.query<{
          client_id: string;
          service_registration_id: string | null;
        }>(
          "SELECT client_id, service_registration_id FROM appointments WHERE id = $1 AND tenant_id = $2",
          [appointmentId, session.tenantId],
        );
        const row = appointment.rows[0];
        if (!row) throw new Error("appointment not found");
        if (row.client_id !== clientId) throw new Error("appointment client mismatch");
        serviceRegistrationId = row.service_registration_id;
      }

      const payment = await db.query<{ id: string }>(
        `INSERT INTO payments
           (tenant_id, client_id, service_registration_id, appointment_id, billing_month,
            category, amount, paid_on, memo, created_by)
         VALUES ($1, $2, $3, $4, $5::date, $6, $7, $8::date, $9, $10)
         RETURNING id`,
        [
          session.tenantId,
          clientId,
          serviceRegistrationId,
          appointmentId || null,
          start,
          category,
          Number(amount),
          paidOn,
          memo || null,
          session.userId,
        ],
      );

      await writeAudit(db, session, {
        action: "payment.create",
        entity: "payment",
        entityId: payment.rows[0].id,
        summary: `${month} ${category === "private" ? "자비" : "본인부담"} ${amount}원 수납`,
        detail: { clientId, appointmentId: appointmentId || null, amount: Number(amount) },
      });
    });
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (code === "23514") {
      return { errors: { form: "회기와 아동·사업 정보가 맞지 않습니다. 다시 확인해 주세요." } };
    }
    if (code === "42501") return { errors: { form: "권한이 없습니다." } };
    return { errors: { form: "수납을 저장하지 못했습니다. 다시 시도해 주세요." } };
  }

  revalidatePath("/payments");
  revalidatePath("/");
  redirect(`/payments?month=${month}&saved=payment`);
}

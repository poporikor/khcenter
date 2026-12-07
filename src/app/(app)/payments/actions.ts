"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireManager } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { isMonthKey, monthBounds } from "@/lib/billing-rules";
import { withSession } from "@/lib/db";
import { formatMessage } from "@/lib/i18n";
import { getRequestMessages } from "@/lib/i18n/server";
import { isUuid, type FormState } from "@/lib/validation";

const text = (formData: FormData, key: string) => String(formData.get(key) ?? "").trim();

const isDateOnly = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

export async function addPayment(_prev: FormState, formData: FormData): Promise<FormState> {
  const session = await requireManager();
  const { messages: m } = await getRequestMessages();
  const clientId = text(formData, "client_id");
  const appointmentId = text(formData, "appointment_id");
  const category = text(formData, "category");
  const amount = text(formData, "amount");
  const month = text(formData, "billing_month");
  const paidOn = text(formData, "paid_on");
  const memo = text(formData, "memo");

  const errors: Record<string, string> = {};
  if (!isUuid(clientId)) errors.clientId = m.actions.paymentClientRequired;
  if (appointmentId && !isUuid(appointmentId)) errors.appointmentId = m.actions.paymentAppointmentInvalid;
  if (!["private", "copay"].includes(category)) errors.category = m.actions.paymentCategoryRequired;
  if (!/^\d+$/.test(amount) || Number(amount) <= 0 || Number(amount) > 10_000_000) {
    errors.amount = m.actions.paymentAmountInvalid;
  }
  if (!isMonthKey(month)) errors.billingMonth = m.actions.paymentMonthInvalid;
  if (!isDateOnly(paidOn)) errors.paidOn = m.actions.paymentPaidOnInvalid;
  if (memo.length > 200) errors.memo = m.actions.memoTooLong;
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
        summary: formatMessage(m.payments.audit, {
          month,
          category: category === "private" ? m.payments.private : m.payments.copay,
          amount,
        }),
        detail: { clientId, appointmentId: appointmentId || null, amount: Number(amount) },
      });
    });
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (code === "23514") {
      return { errors: { form: m.actions.paymentMismatch } };
    }
    if (code === "42501") return { errors: { form: m.actions.permission } };
    return { errors: { form: m.actions.paymentSaveFailed } };
  }

  revalidatePath("/payments");
  revalidatePath("/");
  redirect(`/payments?month=${month}&saved=payment`);
}

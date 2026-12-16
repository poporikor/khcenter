"use client";

import { useActionState, useState } from "react";
import { FieldError } from "@/components/form-error";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import type { BillableAppointment } from "@/lib/billing";
import type { ClientOption } from "@/lib/data";
import { formatDateTime } from "@/lib/format";
import { useLanguage } from "@/components/language-provider";
import { getMessages } from "@/lib/i18n";
import type { FormState } from "@/lib/validation";


export function PaymentForm({
  action,
  clients,
  appointments,
  month,
  today,
}: {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  clients: ClientOption[];
  appointments: BillableAppointment[];
  month: string;
  today: string;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const { locale } = useLanguage();
  const m = getMessages(locale);
  const errors = state.errors ?? {};
  const f = m.paymentForm;
  const [clientId, setClientId] = useState("");
  const visibleAppointments = clientId
    ? appointments.filter((appointment) => appointment.clientId === clientId)
    : [];

  return (
    <form action={formAction} className="space-y-4">
      {errors.form ? (
        <p
          role="alert"
          className="rounded-lg border border-destructive/30 bg-danger-bg px-4 py-3 text-base text-danger-ink"
        >
          {errors.form}
        </p>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="payment-client" className="text-base">
            {f.client}
          </Label>
          <Select
            id="payment-client"
            name="client_id"
            value={clientId}
            onChange={(event) => setClientId(event.target.value)}
            required
          >
            <option value="">{f.clientPlaceholder}</option>
            {clients.map((client) => (
              <option key={client.id} value={client.id}>
                {client.name}
              </option>
            ))}
          </Select>
          <FieldError message={errors.clientId} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="payment-appointment" className="text-base">
            {f.appointment}
          </Label>
          <Select id="payment-appointment" name="appointment_id" defaultValue="">
            <option value="">{f.monthLevel}</option>
            {visibleAppointments.map((appointment) => (
              <option key={appointment.id} value={appointment.id}>
                {formatDateTime(appointment.startAt, locale)}
              </option>
            ))}
          </Select>
          <FieldError message={errors.appointmentId} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="payment-category" className="text-base">
            {f.category}
          </Label>
          <Select id="payment-category" name="category" defaultValue="copay" required>
            <option value="copay">{f.copay}</option>
            <option value="private">{f.private}</option>
          </Select>
          <FieldError message={errors.category} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="payment-amount" className="text-base">
            {f.amount}
          </Label>
          <Input id="payment-amount" name="amount" inputMode="numeric" required />
          <FieldError message={errors.amount} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="payment-month" className="text-base">
            {f.billingMonth}
          </Label>
          <Input id="payment-month" name="billing_month" type="month" defaultValue={month} required />
          <FieldError message={errors.billingMonth} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="payment-paid-on" className="text-base">
            {f.paidOn}
          </Label>
          <Input id="payment-paid-on" name="paid_on" type="date" defaultValue={today} required />
          <FieldError message={errors.paidOn} />
        </div>
        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="payment-memo" className="text-base">
            {f.memo}
          </Label>
          <Input id="payment-memo" name="memo" maxLength={200} />
          <FieldError message={errors.memo} />
        </div>
        <div className="space-y-2 rounded-xl border border-ivory-300 bg-sage-50 p-3.5 sm:col-span-2">
          <label className="flex min-h-11 items-center gap-2 text-sm font-medium text-ink-900">
            <input type="checkbox" name="is_cancel_repay" className="size-4 accent-sage-600" />
            승인 취소 후 재결제 (AG-07 소급결제 사후 서류 대상)
          </label>
          <Input
            id="payment-retro-reason"
            name="retro_reason"
            maxLength={300}
            placeholder="소급결제(제공일 이후 결제·재결제) 시 사유 입력 — 감사 패키지(AU-09)에 자동 연결됩니다"
          />
        </div>
      </div>
      <Button type="submit" disabled={pending}>
        {pending ? f.saving : f.save}
      </Button>
    </form>
  );
}

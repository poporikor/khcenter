"use client";

import { useActionState, useState } from "react";
import { FieldError } from "@/components/form-error";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import type { BillableAppointment } from "@/lib/billing";
import type { ClientOption } from "@/lib/data";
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
                {new Intl.DateTimeFormat("ko-KR", {
                  timeZone: "Asia/Seoul",
                  month: "numeric",
                  day: "numeric",
                  hour: "2-digit",
                  minute: "2-digit",
                  hour12: false,
                }).format(appointment.startAt)}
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
      </div>
      <Button type="submit" disabled={pending}>
        {pending ? f.saving : f.save}
      </Button>
    </form>
  );
}

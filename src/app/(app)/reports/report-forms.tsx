"use client";

import { useActionState } from "react";
import { FieldError } from "@/components/form-error";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import type { FormState } from "@/lib/validation";

type ClientOption = { id: string; name: string };

export function GenerateReportForm({
  action,
  clients,
  monthKey,
  labels,
}: {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  clients: ClientOption[];
  monthKey: string;
  labels: {
    title: string;
    desc: string;
    client: string;
    clientPlaceholder: string;
    month: string;
    submit: string;
    clientRequired: string;
    monthInvalid: string;
    saveFailed: string;
    permission: string;
  };
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const errors = state.errors ?? {};
  const errorText: Record<string, string> = {
    clientRequired: labels.clientRequired,
    monthInvalid: labels.monthInvalid,
    saveFailed: labels.saveFailed,
    permission: labels.permission,
  };

  return (
    <form action={formAction} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-1.5">
          <Label htmlFor="report-client">{labels.client}</Label>
          <Select id="report-client" name="client_id" defaultValue="" required>
            <option value="" disabled>
              {labels.clientPlaceholder}
            </option>
            {clients.map((client) => (
              <option key={client.id} value={client.id}>
                {client.name}
              </option>
            ))}
          </Select>
          {errors.client_id ? <FieldError message={errorText[errors.client_id] ?? errors.client_id} /> : null}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="report-month">{labels.month}</Label>
          <Input id="report-month" name="month_key" type="month" defaultValue={monthKey} required />
          {errors.month_key ? <FieldError message={errorText[errors.month_key] ?? errors.month_key} /> : null}
        </div>
        <div className="flex items-end">
          <Button type="submit" disabled={pending} className="w-full sm:w-auto">
            {labels.submit}
          </Button>
        </div>
      </div>
      {errors.form ? <FieldError message={errorText[errors.form] ?? errors.form} /> : null}
    </form>
  );
}

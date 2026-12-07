"use client";

import { useActionState } from "react";
import { useLanguage } from "@/components/language-provider";
import { FieldError } from "@/components/form-error";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { getMessages } from "@/lib/i18n";
import {
  AGE_GROUP_OPTIONS,
  CLIENT_STATUS_OPTIONS,
  GENDER_OPTIONS,
  type FormState,
} from "@/lib/validation";

const TEXTAREA_CLASS =
  "w-full rounded-lg border border-line bg-white px-3 py-3 text-base leading-relaxed text-ink-900 placeholder:text-ink-500 focus-visible:border-sage-600 focus-visible:bg-sage-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-ivory";

type StaffOption = { id: string; name: string };

export type ClientFormInitial = {
  name: string;
  birthDate: string;
  gender: string | null;
  ageGroup: string;
  status: string;
  primaryStaffId: string | null;
  referralSource: string | null;
  memo: string | null;
};

export function ClientForm({
  action,
  staff,
  initial,
}: {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  staff: StaffOption[];
  initial?: ClientFormInitial;
}) {
  const { locale } = useLanguage();
  const m = getMessages(locale);
  const [state, formAction, pending] = useActionState(action, {});
  const errors = state.errors ?? {};
  const hasOptional = Boolean(
    initial && (initial.gender || initial.referralSource || initial.memo || initial.ageGroup !== "child"),
  );

  return (
    <form id="client-form" action={formAction} className="space-y-6">
      <p className="text-sm text-ink-700">{m.clientForm.intro}</p>

      {errors.form ? (
        <p
          role="alert"
          className="rounded-xl border border-destructive/30 bg-danger-bg px-4 py-3 text-base text-danger-ink"
        >
          {errors.form}
        </p>
      ) : null}

      <div className="grid gap-5 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="name">{m.clientForm.name}</Label>
          <Input id="name" name="name" defaultValue={initial?.name ?? ""} required maxLength={80} />
          <FieldError message={errors.name} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="birthDate">{m.clientForm.birthDate}</Label>
          <Input
            id="birthDate"
            name="birthDate"
            type="date"
            defaultValue={initial?.birthDate ?? ""}
            required
          />
          <FieldError message={errors.birthDate} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="primary_staff_id">{m.clientForm.therapist}</Label>
          <Select
            id="primary_staff_id"
            name="primary_staff_id"
            defaultValue={initial?.primaryStaffId ?? ""}
          >
            <option value="">{m.clients.unassigned}</option>
            {staff.map((member) => (
              <option key={member.id} value={member.id}>
                {member.name}
              </option>
            ))}
          </Select>
          <FieldError message={errors.primaryStaffId} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="status">{m.clientForm.status}</Label>
          <Select id="status" name="status" defaultValue={initial?.status ?? "active"}>
            {CLIENT_STATUS_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {m.status.client[option.value]}
              </option>
            ))}
          </Select>
          <FieldError message={errors.status} />
        </div>
      </div>

      <details
        open={hasOptional}
        className="rounded-xl border border-ivory-300 bg-ivory-100 p-4"
      >
        <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-ink-900">
          {m.clientForm.extra}
        </summary>
        <div className="mt-4 grid gap-5 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="gender">{m.clientForm.gender}</Label>
            <Select id="gender" name="gender" defaultValue={initial?.gender ?? ""}>
              {GENDER_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {m.genders[(option.value || "none") as keyof typeof m.genders]}
                </option>
              ))}
            </Select>
            <FieldError message={errors.gender} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="ageGroup">{m.clientForm.ageGroup}</Label>
            <Select id="ageGroup" name="ageGroup" defaultValue={initial?.ageGroup ?? "child"}>
              {AGE_GROUP_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {m.ageGroups[option.value]}
                </option>
              ))}
            </Select>
            <FieldError message={errors.ageGroup} />
          </div>
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="referral_source">{m.clientForm.referral}</Label>
            <Input
              id="referral_source"
              name="referral_source"
              defaultValue={initial?.referralSource ?? ""}
              maxLength={200}
              placeholder={m.clientForm.referralPlaceholder}
            />
            <FieldError message={errors.referralSource} />
          </div>
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="memo">{m.clientForm.memo}</Label>
            <textarea
              id="memo"
              name="memo"
              rows={3}
              defaultValue={initial?.memo ?? ""}
              maxLength={2000}
              className={TEXTAREA_CLASS}
            />
            <FieldError message={errors.memo} />
          </div>
        </div>
      </details>

      <Button type="submit" disabled={pending} className="w-full sm:w-auto">
        {pending ? m.common.saving : initial ? m.clientForm.saveUpdate : m.clientForm.create}
      </Button>
    </form>
  );
}

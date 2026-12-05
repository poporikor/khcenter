"use client";

import { useActionState } from "react";
import { FieldError } from "@/components/form-error";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { RELATION_OPTIONS, type FormState } from "@/lib/validation";

export type GuardianFormInitial = {
  name: string;
  relation: string;
  phone: string | null;
  email: string | null;
};

export function GuardianForm({
  action,
  initial,
  clientId,
}: {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  initial?: GuardianFormInitial;
  clientId?: string;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const errors = state.errors ?? {};

  return (
    <form id="guardian-form" action={formAction} className="space-y-5">
      {clientId ? <input type="hidden" name="clientId" value={clientId} /> : null}
      {errors.form ? (
        <p
          role="alert"
          className="rounded-lg border border-destructive/30 bg-danger-bg px-3 py-2 text-sm text-danger-ink"
        >
          {errors.form}
        </p>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="guardian-name">이름</Label>
          <Input
            id="guardian-name"
            name="name"
            defaultValue={initial?.name ?? ""}
            required
            maxLength={80}
          />
          <FieldError message={errors.name} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="guardian-relation">관계</Label>
          <Select
            id="guardian-relation"
            name="relation"
            defaultValue={initial?.relation ?? "mother"}
          >
            {RELATION_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
          <FieldError message={errors.relation} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="guardian-phone">연락처</Label>
          <Input
            id="guardian-phone"
            name="phone"
            type="tel"
            defaultValue={initial?.phone ?? ""}
            placeholder="010-0000-0000"
            maxLength={20}
          />
          <FieldError message={errors.phone} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="guardian-email">이메일</Label>
          <Input
            id="guardian-email"
            name="email"
            type="email"
            defaultValue={initial?.email ?? ""}
            maxLength={120}
          />
          <FieldError message={errors.email} />
        </div>
      </div>

      <Button type="submit" disabled={pending} className="w-full sm:w-auto">
        {pending ? "저장 중…" : initial ? "보호자 정보 저장" : "보호자 등록"}
      </Button>
    </form>
  );
}

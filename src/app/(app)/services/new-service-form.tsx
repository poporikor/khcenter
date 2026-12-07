"use client";

import { useActionState } from "react";
import { FieldError } from "@/components/form-error";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import {
  SERVICE_BADGE_OPTIONS,
  SERVICE_CATEGORY_OPTIONS,
} from "@/lib/service-profile-rules";
import type { ServiceProfile } from "@/lib/service-profiles";
import type { FormState } from "@/lib/validation";

export function NewServiceForm({
  action,
  profiles,
}: {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  profiles: ServiceProfile[];
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const errors = state.errors ?? {};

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
          <Label htmlFor="new-service-name" className="text-base">
            사업명
          </Label>
          <Input id="new-service-name" name="name" maxLength={60} required />
          <FieldError message={errors.name} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="new-service-category" className="text-base">
            사업 유형
          </Label>
          <Select id="new-service-category" name="category" required defaultValue="voucher">
            {SERVICE_CATEGORY_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
          <FieldError message={errors.category} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="new-service-badge" className="text-base">
            배지 색
          </Label>
          <Select id="new-service-badge" name="badge_key" required defaultValue="sage">
            {SERVICE_BADGE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
          <FieldError message={errors.badgeKey} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="new-service-clone" className="text-base">
            복제 원본(선택)
          </Label>
          <Select id="new-service-clone" name="clone_from" defaultValue="">
            <option value="">복제하지 않고 기본값으로 추가</option>
            {profiles.map((profile) => (
              <option key={profile.serviceType.id} value={profile.serviceType.id}>
                {profile.serviceType.name}
              </option>
            ))}
          </Select>
          <FieldError message={errors.cloneFrom} />
        </div>
      </div>
      <Button type="submit" disabled={pending}>
        {pending ? "추가 중…" : "사업 추가"}
      </Button>
    </form>
  );
}

"use client";

import { useActionState } from "react";
import { FieldError } from "@/components/form-error";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { useLanguage } from "@/components/language-provider";
import { getMessages } from "@/lib/i18n";
import { SERVICE_BADGE_KEYS, SERVICE_CATEGORIES } from "@/lib/service-profile-rules";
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
  const { locale } = useLanguage();
  const m = getMessages(locale);
  const errors = state.errors ?? {};
  const f = m.newService;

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
            {f.name}
          </Label>
          <Input id="new-service-name" name="name" maxLength={60} required />
          <FieldError message={errors.name} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="new-service-category" className="text-base">
            {f.category}
          </Label>
          <Select id="new-service-category" name="category" required defaultValue="voucher">
            {SERVICE_CATEGORIES.map((category) => (
              <option key={category} value={category}>
                {m.serviceCategories[category]}
              </option>
            ))}
          </Select>
          <FieldError message={errors.category} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="new-service-badge" className="text-base">
            {f.badge}
          </Label>
          <Select id="new-service-badge" name="badge_key" required defaultValue="sage">
            {SERVICE_BADGE_KEYS.map((badge) => (
              <option key={badge} value={badge}>
                {m.badgeColors[badge]}
              </option>
            ))}
          </Select>
          <FieldError message={errors.badgeKey} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="new-service-clone" className="text-base">
            {f.clone}
          </Label>
          <Select id="new-service-clone" name="clone_from" defaultValue="">
            <option value="">{f.cloneNone}</option>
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
        {pending ? f.adding : f.submit}
      </Button>
    </form>
  );
}

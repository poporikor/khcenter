"use client";

import { useActionState, useState } from "react";
import { useLanguage } from "@/components/language-provider";
import { FieldError } from "@/components/form-error";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { getMessages } from "@/lib/i18n";
import type { ServiceArea, ServiceType } from "@/lib/services";
import type { FormState } from "@/lib/validation";

const TEXTAREA_CLASS =
  "w-full rounded-lg border border-line bg-white px-3 py-3 text-base leading-relaxed text-ink-900 placeholder:text-ink-500 focus-visible:border-sage-600 focus-visible:bg-sage-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-ivory";

export function ServiceRegistrationForm({
  action,
  serviceTypes,
  areas,
  registeredServiceTypeIds,
  today,
}: {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  serviceTypes: ServiceType[];
  areas: ServiceArea[];
  registeredServiceTypeIds: string[];
  today: string;
}) {
  const { locale } = useLanguage();
  const m = getMessages(locale);
  const t = m.serviceReg;
  const [state, formAction, pending] = useActionState(action, {});
  const [area, setArea] = useState("");
  const errors = state.errors ?? {};
  const registered = new Set(registeredServiceTypeIds);
  const available = serviceTypes.filter((type) => !registered.has(type.id));

  if (available.length === 0) {
    return (
      <p className="rounded-lg border border-ivory-300 bg-ivory-100 px-4 py-3 text-base text-ink-700">
        {t.formEmpty}
      </p>
    );
  }

  return (
    <form action={formAction} className="space-y-5">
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
          <Label htmlFor="service_type_id" className="text-base">
            {t.service}
          </Label>
          <Select id="service_type_id" name="service_type_id" required defaultValue="">
            <option value="">{t.chooseService}</option>
            {available.map((type) => (
              <option key={type.id} value={type.id}>
                {type.name}
              </option>
            ))}
          </Select>
          <FieldError message={errors.serviceTypeId} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="area" className="text-base">
            {t.area}
          </Label>
          <Select
            id="area"
            name="area"
            value={area}
            onChange={(event) => setArea(event.target.value)}
          >
            <option value="">{t.areaNone}</option>
            {areas.map((item) => (
              <option key={item.code} value={item.code}>
                {item.label}
              </option>
            ))}
          </Select>
          <FieldError message={errors.area} />
          {area === "other" ? (
            <div className="space-y-2 pt-2">
              <Label htmlFor="area_memo" className="text-base">
                {t.otherMemo}
              </Label>
              <Input
                id="area_memo"
                name="area_memo"
                maxLength={120}
                required
                placeholder={t.otherPlaceholder}
              />
              <FieldError message={errors.areaMemo} />
            </div>
          ) : null}
        </div>
        <div className="space-y-2">
          <Label htmlFor="started_on" className="text-base">
            {t.start}
          </Label>
          <Input id="started_on" name="started_on" type="date" defaultValue={today} required />
          <FieldError message={errors.startedOn} />
        </div>
      </div>

      <details className="rounded-xl border border-ivory-300 bg-ivory-100 p-4">
        <summary className="min-h-11 cursor-pointer py-3 text-base font-semibold text-ink-900">
          {t.exceptionSummary}
        </summary>
        <p className="mt-2 text-base text-ink-700">
          {t.exceptionHelp}
        </p>
        <div className="mt-4 grid gap-4">
          <div className="space-y-2">
            <Label htmlFor="exception_reason" className="text-base">
              {t.reasonLabel}
            </Label>
            <textarea
              id="exception_reason"
              name="exception_reason"
              rows={3}
              maxLength={1000}
              className={TEXTAREA_CLASS}
              placeholder={t.reasonPlaceholder}
            />
            <FieldError message={errors.exceptionReason} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="exception_evidence" className="text-base">
              {t.evidenceLabel}
            </Label>
            <textarea
              id="exception_evidence"
              name="exception_evidence"
              rows={3}
              maxLength={1000}
              className={TEXTAREA_CLASS}
              placeholder={t.evidencePlaceholder}
            />
            <FieldError message={errors.exceptionEvidence} />
          </div>
        </div>
      </details>

      <Button type="submit" disabled={pending} className="w-full sm:w-auto">
        {pending ? t.submitting : t.submit}
      </Button>
    </form>
  );
}

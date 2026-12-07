"use client";

import { useActionState, useState } from "react";
import { useLanguage } from "@/components/language-provider";
import { FieldError } from "@/components/form-error";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { getMessages } from "@/lib/i18n";
import { NOTE_TEXT_FIELDS, type NoteContent } from "@/lib/notes";
import type { ServiceArea } from "@/lib/services";
import type { FormState } from "@/lib/validation";

const TEXTAREA_CLASS =
  "w-full rounded-lg border border-line bg-white px-3 py-3 text-base leading-relaxed text-ink-900 placeholder:text-ink-500 focus-visible:border-sage-600 focus-visible:bg-sage-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-ivory";

export function NoteForm({
  action,
  content,
  areas,
}: {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  content: NoteContent;
  areas: ServiceArea[];
}) {
  const { locale } = useLanguage();
  const m = getMessages(locale);
  const f = m.noteForm;
  const [state, formAction, pending] = useActionState(action, {});
  const [domain, setDomain] = useState(content.domain);
  const errors = state.errors ?? {};

  return (
    <form action={formAction} className="space-y-6">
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
          <Label htmlFor="domain">{f.domain}</Label>
          <Select
            id="domain"
            name="domain"
            value={domain}
            onChange={(event) => setDomain(event.target.value)}
          >
            <option value="">{f.areaNone}</option>
            {areas.map((area) => (
              <option key={area.code} value={area.code}>
                {area.label}
              </option>
            ))}
          </Select>
          <FieldError message={errors.domain} />
          {domain === "other" ? (
            <div className="space-y-2 pt-2">
              <Label htmlFor="domain_memo">{f.otherMemo}</Label>
              <Input
                id="domain_memo"
                name="domain_memo"
                defaultValue={content.domain_memo}
                maxLength={120}
                required
                placeholder={f.otherPlaceholder}
              />
              <FieldError message={errors.domainMemo} />
            </div>
          ) : null}
        </div>
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        {NOTE_TEXT_FIELDS.map((field) => (
          <div key={field.key} className="space-y-2">
            <Label htmlFor={field.key}>{m.noteFields[field.key].label}</Label>
            <textarea
              id={field.key}
              name={field.key}
              rows={field.rows}
              defaultValue={content[field.key]}
              placeholder={m.noteFields[field.key].placeholder}
              className={TEXTAREA_CLASS}
            />
          </div>
        ))}
      </div>

      <p className="text-sm text-ink-700">{f.hint}</p>
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
        <Button
          type="submit"
          name="status"
          value="approved"
          disabled={pending}
          className="w-full sm:w-auto"
        >
          {pending ? m.common.saving : f.save}
        </Button>
        <details className="w-full sm:w-auto">
          <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-sage-700 underline underline-offset-4">
            {f.otherStatus}
          </summary>
          <div className="mt-2 flex flex-col gap-2 sm:flex-row">
            <Button
              type="submit"
              name="status"
              value="review"
              variant="subtle"
              disabled={pending}
              className="w-full sm:w-auto"
            >
              {f.saveReview}
            </Button>
            <Button
              type="submit"
              name="status"
              value="draft"
              variant="outline"
              disabled={pending}
              className="w-full sm:w-auto"
            >
              {f.saveDraft}
            </Button>
          </div>
        </details>
      </div>
    </form>
  );
}

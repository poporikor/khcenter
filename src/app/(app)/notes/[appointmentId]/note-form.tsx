"use client";

import { useActionState, useState } from "react";
import { FieldError } from "@/components/form-error";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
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
          <Label htmlFor="domain">영역</Label>
          <Select
            id="domain"
            name="domain"
            value={domain}
            onChange={(event) => setDomain(event.target.value)}
          >
            <option value="">선택 안 함</option>
            {areas.map((area) => (
              <option key={area.code} value={area.code}>
                {area.label}
              </option>
            ))}
          </Select>
          <FieldError message={errors.domain} />
          {domain === "other" ? (
            <div className="space-y-2 pt-2">
              <Label htmlFor="domain_memo">기타 영역 메모</Label>
              <Input
                id="domain_memo"
                name="domain_memo"
                defaultValue={content.domain_memo}
                maxLength={120}
                required
                placeholder="예: 표현언어, 학습지원"
              />
              <FieldError message={errors.domainMemo} />
            </div>
          ) : null}
        </div>
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        {NOTE_TEXT_FIELDS.map((field) => (
          <div key={field.key} className="space-y-2">
            <Label htmlFor={field.key}>{field.label}</Label>
            <textarea
              id={field.key}
              name={field.key}
              rows={field.rows}
              defaultValue={content[field.key]}
              placeholder={field.placeholder}
              className={TEXTAREA_CLASS}
            />
          </div>
        ))}
      </div>

      <p className="text-sm text-ink-700">
        저장하면 승인으로 기록되고, 미작성 목록에서 빠집니다.
      </p>
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
        <Button
          type="submit"
          name="status"
          value="approved"
          disabled={pending}
          className="w-full sm:w-auto"
        >
          {pending ? "저장 중…" : "저장"}
        </Button>
        <details className="w-full sm:w-auto">
          <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-sage-700 underline underline-offset-4">
            다른 상태로 저장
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
              검토로 저장
            </Button>
            <Button
              type="submit"
              name="status"
              value="draft"
              variant="outline"
              disabled={pending}
              className="w-full sm:w-auto"
            >
              초안으로 저장
            </Button>
          </div>
        </details>
      </div>
    </form>
  );
}

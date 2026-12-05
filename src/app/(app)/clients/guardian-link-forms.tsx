"use client";

import { useActionState } from "react";
import { FieldError } from "@/components/form-error";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { RELATION_LABEL, RELATION_OPTIONS, type FormState } from "@/lib/validation";

type GuardianOption = { id: string; name: string; relation: string; phone: string | null };

function Flag({
  name,
  label,
  defaultChecked = false,
}: {
  name: string;
  label: string;
  defaultChecked?: boolean;
}) {
  return (
    <label className="flex min-h-11 items-center gap-2 text-sm text-ink-900">
      <input
        type="checkbox"
        name={name}
        defaultChecked={defaultChecked}
        className="h-5 w-5 rounded border-line accent-sage-600"
      />
      {label}
    </label>
  );
}

export function GuardianLinkForm({
  action,
  guardians,
}: {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  guardians: GuardianOption[];
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const errors = state.errors ?? {};

  return (
    <form
      id="guardian-link-form"
      action={formAction}
      className="space-y-4 rounded-lg border border-ivory-300 bg-ivory-100 p-4"
    >
      {errors.form ? (
        <p role="alert" className="text-sm font-medium text-danger-ink">
          {errors.form}
        </p>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="guardian_id">보호자</Label>
          <Select id="guardian_id" name="guardian_id" defaultValue="" required>
            <option value="">보호자 선택</option>
            {guardians.map((guardian) => (
              <option key={guardian.id} value={guardian.id}>
                {guardian.name} · {RELATION_LABEL[guardian.relation] ?? guardian.relation}
                {guardian.phone ? ` · ${guardian.phone}` : ""}
              </option>
            ))}
          </Select>
          <FieldError message={errors.guardian_id} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="link-role">관계</Label>
          <Select id="link-role" name="role" defaultValue="mother">
            {RELATION_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
          <FieldError message={errors.role} />
        </div>
      </div>
      <fieldset className="space-y-1">
        <legend className="text-sm font-semibold text-ink-900">역할 지정</legend>
        <div className="flex flex-wrap gap-x-5">
          <Flag name="is_legal_rep" label="법정대리인" />
          <Flag name="is_payer" label="결제" />
          <Flag name="is_notifier" label="알림" />
          <Flag name="is_signer" label="서명" />
          <Flag name="can_view_report" label="리포트 열람" defaultChecked />
        </div>
      </fieldset>
      <Button type="submit" size="sm" variant="outline" disabled={pending}>
        {pending ? "연결 중…" : "보호자 연결"}
      </Button>
    </form>
  );
}

export function GuardianLinkEditor({
  action,
  link,
}: {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  link: {
    guardianName: string;
    role: string;
    isLegalRep: boolean;
    isPayer: boolean;
    isNotifier: boolean;
    isSigner: boolean;
    canViewReport: boolean;
  };
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const errors = state.errors ?? {};

  return (
    <form action={formAction} className="space-y-3 py-4 first:pt-0 last:pb-0">
      {errors.form ? (
        <p role="alert" className="text-sm font-medium text-danger-ink">
          {errors.form}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <span className="font-semibold text-ink-900">{link.guardianName}</span>
        <Select name="role" defaultValue={link.role} aria-label="보호자 관계" className="max-w-48">
          {RELATION_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </Select>
        <FieldError message={errors.role} />
      </div>
      <div className="flex flex-wrap gap-x-5">
        <Flag name="is_legal_rep" label="법정대리인" defaultChecked={link.isLegalRep} />
        <Flag name="is_payer" label="결제" defaultChecked={link.isPayer} />
        <Flag name="is_notifier" label="알림" defaultChecked={link.isNotifier} />
        <Flag name="is_signer" label="서명" defaultChecked={link.isSigner} />
        <Flag name="can_view_report" label="리포트 열람" defaultChecked={link.canViewReport} />
      </div>
      <Button type="submit" size="sm" variant="outline" disabled={pending}>
        {pending ? "저장 중…" : "연결 저장"}
      </Button>
    </form>
  );
}

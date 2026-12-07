"use client";

import { useActionState } from "react";
import { useLanguage } from "@/components/language-provider";
import { FieldError } from "@/components/form-error";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { getMessages } from "@/lib/i18n";
import { RELATION_OPTIONS, type FormState } from "@/lib/validation";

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
  const { locale } = useLanguage();
  const m = getMessages(locale);
  const g = m.guardianLink;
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
          <Label htmlFor="guardian_id">{g.guardian}</Label>
          <Select id="guardian_id" name="guardian_id" defaultValue="" required>
            <option value="">{g.choose}</option>
            {guardians.map((guardian) => (
              <option key={guardian.id} value={guardian.id}>
                {guardian.name} · {m.relations[guardian.relation as keyof typeof m.relations] ?? guardian.relation}
                {guardian.phone ? ` · ${guardian.phone}` : ""}
              </option>
            ))}
          </Select>
          <FieldError message={errors.guardian_id} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="link-role">{g.relation}</Label>
          <Select id="link-role" name="role" defaultValue="mother">
            {RELATION_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {m.relations[option.value]}
              </option>
            ))}
          </Select>
          <FieldError message={errors.role} />
        </div>
      </div>
      <details className="rounded-lg border border-ivory-300 bg-white p-3">
        <summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold text-ink-900">
          {g.extra}
        </summary>
        <p className="text-sm text-ink-700">{g.extraHelp}</p>
        <div className="mt-2 flex flex-wrap gap-x-5">
          <Flag name="is_legal_rep" label={g.legalRep} />
          <Flag name="is_payer" label={g.payer} />
          <Flag name="is_notifier" label={g.notifier} />
          <Flag name="is_signer" label={g.signer} />
          <Flag name="can_view_report" label={g.reportView} defaultChecked />
        </div>
      </details>
      <Button type="submit" variant="outline" disabled={pending} className="w-full sm:w-auto">
        {pending ? g.linking : g.link}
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
  const { locale } = useLanguage();
  const m = getMessages(locale);
  const g = m.guardianLink;
  const [state, formAction, pending] = useActionState(action, {});
  const errors = state.errors ?? {};
  const activeRoles = [
    link.isLegalRep ? g.legalRep : null,
    link.isPayer ? g.payer : null,
    link.isNotifier ? g.notifier : null,
    link.isSigner ? g.signer : null,
    link.canViewReport ? g.reportView : null,
  ].filter(Boolean) as string[];

  return (
    <form action={formAction} className="space-y-3 py-4 first:pt-0 last:pb-0">
      {errors.form ? (
        <p role="alert" className="text-sm font-medium text-danger-ink">
          {errors.form}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <span className="font-semibold text-ink-900">{link.guardianName}</span>
        <Select name="role" defaultValue={link.role} aria-label={g.guardianRelationAria} className="max-w-48">
          {RELATION_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {m.relations[option.value]}
            </option>
          ))}
        </Select>
        <FieldError message={errors.role} />
      </div>
      {activeRoles.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {activeRoles.map((role) => (
            <Badge key={role} variant="neutral">
              {role}
            </Badge>
          ))}
        </div>
      ) : null}
      <details className="rounded-lg border border-ivory-300 bg-white p-3">
        <summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold text-ink-900">
          {g.editPermissions}
        </summary>
        <div className="mt-2 flex flex-wrap gap-x-5">
          <Flag name="is_legal_rep" label={g.legalRep} defaultChecked={link.isLegalRep} />
          <Flag name="is_payer" label={g.payer} defaultChecked={link.isPayer} />
          <Flag name="is_notifier" label={g.notifier} defaultChecked={link.isNotifier} />
          <Flag name="is_signer" label={g.signer} defaultChecked={link.isSigner} />
          <Flag name="can_view_report" label={g.reportView} defaultChecked={link.canViewReport} />
        </div>
      </details>
      <Button type="submit" variant="outline" disabled={pending} className="w-full sm:w-auto">
        {pending ? m.common.saving : g.saveLink}
      </Button>
    </form>
  );
}

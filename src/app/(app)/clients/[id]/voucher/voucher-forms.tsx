"use client";

import { useActionState, useState } from "react";
import { FieldError } from "@/components/form-error";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { formatWon } from "@/lib/billing-rules";
import { useLanguage } from "@/components/language-provider";
import { formatMessage, getMessages } from "@/lib/i18n";
import type { VoucherCandidate } from "@/lib/voucher";
import type { FormState } from "@/lib/validation";


export function VoucherAccountForm({
  action,
  candidate,
  yearStart,
  yearEnd,
}: {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  candidate: VoucherCandidate;
  yearStart: string;
  yearEnd: string;
}) {
  const { locale } = useLanguage();
  const m = getMessages(locale);
  const [state, formAction, pending] = useActionState(action, {});
  const errors = state.errors ?? {};
  const f = m.voucherForm;
  const [gradeCode, setGradeCode] = useState(candidate.grades[0]?.code ?? "");
  const grade = candidate.grades.find((item) => item.code === gradeCode);
  const prefix = `voucher-${candidate.registrationId}`;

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
      <input type="hidden" name="registration_id" value={candidate.registrationId} />
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor={`${prefix}-grade`} className="text-base">
            {f.grade}
          </Label>
          <Select
            id={`${prefix}-grade`}
            name="grade_code"
            value={gradeCode}
            onChange={(event) => setGradeCode(event.target.value)}
            required
          >
            {candidate.grades.map((item) => (
              <option key={item.code} value={item.code}>
                {item.label} · {item.incomeBasis}
              </option>
            ))}
          </Select>
          <FieldError message={errors.gradeCode} />
          {grade ? (
            <p className="text-sm text-ink-700">
              {formatMessage(f.supportPreview, {
                government: formatWon(grade.governmentSupport, locale),
                selfPay: formatWon(grade.selfPay, locale),
              })}
            </p>
          ) : null}
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${prefix}-monthly`} className="text-base">
            {f.monthlyLimit}
          </Label>
          <Input
            id={`${prefix}-monthly`}
            name="monthly_limit"
            inputMode="numeric"
            defaultValue={candidate.monthlyLimit ?? 16}
            required
          />
          <FieldError message={errors.monthlyLimit} />
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${prefix}-start`} className="text-base">
            {f.periodStart}
          </Label>
          <Input
            id={`${prefix}-start`}
            name="period_start"
            type="date"
            defaultValue={yearStart}
            required
          />
          <FieldError message={errors.periodStart} />
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${prefix}-end`} className="text-base">
            {f.periodEnd}
          </Label>
          <Input id={`${prefix}-end`} name="period_end" type="date" defaultValue={yearEnd} required />
          <FieldError message={errors.periodEnd} />
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${prefix}-remaining`} className="text-base">
            {f.remaining}
          </Label>
          <Input
            id={`${prefix}-remaining`}
            name="remaining_sessions"
            inputMode="numeric"
            defaultValue={0}
            required
          />
          <FieldError message={errors.remainingSessions} />
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${prefix}-expires`} className="text-base">
            {f.expiresOn}
          </Label>
          <Input
            id={`${prefix}-expires`}
            name="expires_on"
            type="date"
            defaultValue={yearEnd}
            required
          />
          <FieldError message={errors.expiresOn} />
        </div>
      </div>
      <Button type="submit" disabled={pending}>
        {pending ? f.registering : f.register}
      </Button>
    </form>
  );
}

export function DeductForm({
  action,
  accountId,
}: {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  accountId: string;
}) {
  const { locale } = useLanguage();
  const m = getMessages(locale);
  const [state, formAction, pending] = useActionState(action, {});
  const errors = state.errors ?? {};
  const f = m.voucherForm;

  return (
    <form action={formAction} className="space-y-3 rounded-lg bg-ivory-100 p-4">
      {errors.form ? (
        <p role="alert" className="text-base text-danger-ink">
          {errors.form}
        </p>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-[8rem_1fr_auto]">
        <div className="space-y-1">
          <Label htmlFor={`deduct-${accountId}-amount`} className="text-sm">
            {f.deductAmount}
          </Label>
          <Input
            id={`deduct-${accountId}-amount`}
            name="amount"
            inputMode="numeric"
            defaultValue={1}
            required
          />
          <FieldError message={errors.amount} />
        </div>
        <div className="space-y-1">
          <Label htmlFor={`deduct-${accountId}-memo`} className="text-sm">
            {f.memo}
          </Label>
          <Input id={`deduct-${accountId}-memo`} name="memo" maxLength={200} />
          <FieldError message={errors.memo} />
        </div>
        <Button type="submit" variant="outline" disabled={pending} className="self-end">
          {pending ? f.deducting : f.deduct}
        </Button>
      </div>
    </form>
  );
}

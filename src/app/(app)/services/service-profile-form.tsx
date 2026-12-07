"use client";

import { useActionState } from "react";
import { FieldError } from "@/components/form-error";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import {
  PROFILE_BILLING_CYCLES,
  type ServiceGrade,
} from "@/lib/service-profile-rules";
import type { ServiceProfileVersion } from "@/lib/service-profiles";
import type { FormState } from "@/lib/validation";

const EMPTY_GRADE: ServiceGrade = {
  code: "",
  label: "",
  incomeBasis: "",
  governmentSupport: 0,
  selfPay: 0,
};

export function ServiceProfileForm({
  action,
  serviceTypeId,
  version,
  today,
}: {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  serviceTypeId: string;
  version: ServiceProfileVersion | null;
  today: string;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const errors = state.errors ?? {};
  const grades = version?.grades ?? [EMPTY_GRADE];
  const rowCount = Math.max(4, grades.length);
  const rows = Array.from({ length: rowCount }, (_, index) => grades[index] ?? EMPTY_GRADE);
  const prefix = `profile-${serviceTypeId}`;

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

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div className="space-y-2">
          <Label htmlFor={`${prefix}-effective`} className="text-base">
            적용일
          </Label>
          <Input
            id={`${prefix}-effective`}
            name="effective_from"
            type="date"
            defaultValue={today}
            required
          />
          <FieldError message={errors.effectiveFrom} />
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${prefix}-price`} className="text-base">
            회기 단가(원)
          </Label>
          <Input
            id={`${prefix}-price`}
            name="unit_price"
            inputMode="numeric"
            defaultValue={version?.unitPrice ?? 0}
            required
          />
          <FieldError message={errors.unitPrice} />
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${prefix}-cycle`} className="text-base">
            청구 묶음 주기
          </Label>
          <Select
            id={`${prefix}-cycle`}
            name="billing_cycle"
            defaultValue={version?.billingCycle ?? "monthly"}
          >
            {PROFILE_BILLING_CYCLES.map((cycle) => (
              <option key={cycle.value} value={cycle.value}>
                {cycle.label}
              </option>
            ))}
          </Select>
          <FieldError message={errors.billingCycle} />
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${prefix}-monthly`} className="text-base">
            월 회기 한도
          </Label>
          <Input
            id={`${prefix}-monthly`}
            name="monthly_session_limit"
            inputMode="numeric"
            defaultValue={version?.monthlySessionLimit ?? ""}
            placeholder="제한 없으면 비움"
          />
          <FieldError message={errors.monthlySessionLimit} />
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${prefix}-term`} className="text-base">
            학기 회기 한도
          </Label>
          <Input
            id={`${prefix}-term`}
            name="term_session_limit"
            inputMode="numeric"
            defaultValue={version?.termSessionLimit ?? ""}
            placeholder="제한 없으면 비움"
          />
          <FieldError message={errors.termSessionLimit} />
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${prefix}-form`} className="text-base">
            서식 세트
          </Label>
          <Input
            id={`${prefix}-form`}
            name="form_set"
            defaultValue={version?.formSet ?? ""}
            maxLength={200}
            required
          />
          <FieldError message={errors.formSet} />
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor={`${prefix}-items`} className="text-base">
          기록 항목 (쉼표로 구분)
        </Label>
        <Input
          id={`${prefix}-items`}
          name="record_items"
          defaultValue={(version?.recordItems ?? []).join(", ")}
          required
        />
        <FieldError message={errors.recordItems} />
      </div>

      <fieldset className="space-y-3">
        <legend className="text-base font-semibold text-ink-900">등급표</legend>
        <FieldError message={errors.grades} />
        <div className="space-y-3">
          {rows.map((grade, index) => (
            <div
              key={index}
              className="grid gap-2 rounded-lg border border-ivory-200 bg-ivory-100/60 p-3 sm:grid-cols-5"
            >
              <input type="hidden" name="grade_code" value={grade.code} />
              <div className="space-y-1">
                <Label htmlFor={`${prefix}-grade-label-${index}`} className="text-sm">
                  등급
                </Label>
                <Input
                  id={`${prefix}-grade-label-${index}`}
                  name="grade_label"
                  defaultValue={grade.label}
                  placeholder="가형"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor={`${prefix}-grade-income-${index}`} className="text-sm">
                  소득기준
                </Label>
                <Input
                  id={`${prefix}-grade-income-${index}`}
                  name="grade_income"
                  defaultValue={grade.incomeBasis}
                  placeholder="기준중위 70% 이하"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor={`${prefix}-grade-gov-${index}`} className="text-sm">
                  정부지원(원)
                </Label>
                <Input
                  id={`${prefix}-grade-gov-${index}`}
                  name="grade_government"
                  inputMode="numeric"
                  defaultValue={grade.governmentSupport || ""}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor={`${prefix}-grade-self-${index}`} className="text-sm">
                  본인부담(원)
                </Label>
                <Input
                  id={`${prefix}-grade-self-${index}`}
                  name="grade_self"
                  inputMode="numeric"
                  defaultValue={grade.selfPay || ""}
                />
              </div>
              <p className="self-end text-sm text-ink-700">
                빈 행은 저장하지 않습니다.
              </p>
            </div>
          ))}
        </div>
      </fieldset>

      <Button type="submit" disabled={pending}>
        {pending ? "저장 중…" : "새 버전으로 저장"}
      </Button>
    </form>
  );
}

"use client";

import { useActionState, useState } from "react";
import { FieldError } from "@/components/form-error";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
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
  const [state, formAction, pending] = useActionState(action, {});
  const [area, setArea] = useState("");
  const errors = state.errors ?? {};
  const registered = new Set(registeredServiceTypeIds);
  const available = serviceTypes.filter((type) => !registered.has(type.id));

  if (available.length === 0) {
    return (
      <p className="rounded-lg border border-ivory-300 bg-ivory-100 px-4 py-3 text-base text-ink-700">
        등록 가능한 사업이 없습니다. 승인 대기·이용 중인 사업은 아래 목록에서 확인해 주세요.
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
            사업
          </Label>
          <Select id="service_type_id" name="service_type_id" required defaultValue="">
            <option value="">사업을 선택하세요</option>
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
            영역
          </Label>
          <Select
            id="area"
            name="area"
            value={area}
            onChange={(event) => setArea(event.target.value)}
          >
            <option value="">선택 안 함</option>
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
                기타 영역 메모
              </Label>
              <Input
                id="area_memo"
                name="area_memo"
                maxLength={120}
                required
                placeholder="예: 심리지원, 학습지원"
              />
              <FieldError message={errors.areaMemo} />
            </div>
          ) : null}
        </div>
        <div className="space-y-2">
          <Label htmlFor="started_on" className="text-base">
            시작일
          </Label>
          <Input id="started_on" name="started_on" type="date" defaultValue={today} required />
          <FieldError message={errors.startedOn} />
        </div>
      </div>

      <details className="rounded-xl border border-ivory-300 bg-ivory-100 p-4">
        <summary className="min-h-11 cursor-pointer py-3 text-base font-semibold text-ink-900">
          중복 예외 요청 (중복 조합일 때만)
        </summary>
        <p className="mt-2 text-base text-ink-700">
          사유와 증빙 설명을 모두 입력하면 원장 승인 대기로 등록됩니다. 실장은 승인할 수
          없습니다.
        </p>
        <div className="mt-4 grid gap-4">
          <div className="space-y-2">
            <Label htmlFor="exception_reason" className="text-base">
              예외 사유
            </Label>
            <textarea
              id="exception_reason"
              name="exception_reason"
              rows={3}
              maxLength={1000}
              className={TEXTAREA_CLASS}
              placeholder="예: 보호자 요청으로 두 사업을 병행합니다."
            />
            <FieldError message={errors.exceptionReason} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="exception_evidence" className="text-base">
              증빙 설명
            </Label>
            <textarea
              id="exception_evidence"
              name="exception_evidence"
              rows={3}
              maxLength={1000}
              className={TEXTAREA_CLASS}
              placeholder="예: 보호자 상담 기록 2026-12-04, 기관 승인 메일"
            />
            <FieldError message={errors.exceptionEvidence} />
          </div>
        </div>
      </details>

      <Button type="submit" disabled={pending} className="w-full sm:w-auto">
        {pending ? "등록 중…" : "사업 등록"}
      </Button>
    </form>
  );
}

"use client";

import { useActionState } from "react";
import { FieldError } from "@/components/form-error";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import {
  AGE_GROUP_OPTIONS,
  CLIENT_STATUS_OPTIONS,
  GENDER_OPTIONS,
  type FormState,
} from "@/lib/validation";

const TEXTAREA_CLASS =
  "w-full rounded-lg border border-line bg-white px-3 py-3 text-base leading-relaxed text-ink-900 placeholder:text-ink-500 focus-visible:border-sage-600 focus-visible:bg-sage-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-ivory";

type StaffOption = { id: string; name: string };

export type ClientFormInitial = {
  name: string;
  birthDate: string;
  gender: string | null;
  ageGroup: string;
  status: string;
  primaryStaffId: string | null;
  referralSource: string | null;
  memo: string | null;
};

export function ClientForm({
  action,
  staff,
  initial,
}: {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  staff: StaffOption[];
  initial?: ClientFormInitial;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const errors = state.errors ?? {};
  const hasOptional = Boolean(
    initial && (initial.gender || initial.referralSource || initial.memo || initial.ageGroup !== "child"),
  );

  return (
    <form id="client-form" action={formAction} className="space-y-6">
      <p className="text-sm text-ink-700">이름과 생년월일은 꼭 필요합니다. 나머지는 나중에 채워도 됩니다.</p>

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
          <Label htmlFor="name">이름</Label>
          <Input id="name" name="name" defaultValue={initial?.name ?? ""} required maxLength={80} />
          <FieldError message={errors.name} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="birthDate">생년월일</Label>
          <Input
            id="birthDate"
            name="birthDate"
            type="date"
            defaultValue={initial?.birthDate ?? ""}
            required
          />
          <FieldError message={errors.birthDate} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="primary_staff_id">담당 치료사</Label>
          <Select
            id="primary_staff_id"
            name="primary_staff_id"
            defaultValue={initial?.primaryStaffId ?? ""}
          >
            <option value="">미배정</option>
            {staff.map((member) => (
              <option key={member.id} value={member.id}>
                {member.name}
              </option>
            ))}
          </Select>
          <FieldError message={errors.primaryStaffId} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="status">상태</Label>
          <Select id="status" name="status" defaultValue={initial?.status ?? "active"}>
            {CLIENT_STATUS_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
          <FieldError message={errors.status} />
        </div>
      </div>

      <details
        open={hasOptional}
        className="rounded-xl border border-ivory-300 bg-ivory-100 p-4"
      >
        <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-ink-900">
          추가 정보 (선택)
        </summary>
        <div className="mt-4 grid gap-5 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="gender">성별</Label>
            <Select id="gender" name="gender" defaultValue={initial?.gender ?? ""}>
              {GENDER_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
            <FieldError message={errors.gender} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="ageGroup">아동/성인</Label>
            <Select id="ageGroup" name="ageGroup" defaultValue={initial?.ageGroup ?? "child"}>
              {AGE_GROUP_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
            <FieldError message={errors.ageGroup} />
          </div>
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="referral_source">유입 경로</Label>
            <Input
              id="referral_source"
              name="referral_source"
              defaultValue={initial?.referralSource ?? ""}
              maxLength={200}
              placeholder="예: 지역아동센터, 보호자 소개"
            />
            <FieldError message={errors.referralSource} />
          </div>
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="memo">메모</Label>
            <textarea
              id="memo"
              name="memo"
              rows={3}
              defaultValue={initial?.memo ?? ""}
              maxLength={2000}
              className={TEXTAREA_CLASS}
            />
            <FieldError message={errors.memo} />
          </div>
        </div>
      </details>

      <Button type="submit" disabled={pending} className="w-full sm:w-auto">
        {pending ? "저장 중…" : initial ? "아동 정보 저장" : "아동 등록"}
      </Button>
    </form>
  );
}

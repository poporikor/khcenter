"use client";

import { useActionState, useState } from "react";
import { FieldError } from "@/components/form-error";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import type { PayrollStaffMember } from "@/lib/payroll";
import type { CustomPayrollItem, PayrollPolicy } from "@/lib/payroll-rules";
import type { FormState } from "@/lib/validation";

type CustomRow = {
  key: number;
  label: string;
  kind: "earning" | "deduction";
  defaultAmount: string;
  note: string;
};

export function PayrollPolicyForm({
  action,
  policy,
  serviceTypes,
  today,
}: {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  policy: PayrollPolicy;
  serviceTypes: { code: string; name: string; unitPrice: number }[];
  today: string;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const errors = state.errors ?? {};

  const initialRows: CustomRow[] =
    policy.customItems.length > 0
      ? policy.customItems.map((item: CustomPayrollItem, index: number) => ({
          key: index + 1,
          label: item.label,
          kind: item.kind,
          defaultAmount: String(item.defaultAmount),
          note: item.note,
        }))
      : [{ key: 1, label: "", kind: "earning", defaultAmount: "", note: "" }];

  const [customRows, setCustomRows] = useState<CustomRow[]>(initialRows);
  const [nextKey, setNextKey] = useState(initialRows.length + 1);
  const [centerShare, setCenterShare] = useState(String(policy.centerSharePercent));
  const [therapistShare, setTherapistShare] = useState(String(policy.therapistSharePercent));

  const addRow = () => {
    setCustomRows((rows) => [
      ...rows,
      { key: nextKey, label: "", kind: "earning", defaultAmount: "", note: "" },
    ]);
    setNextKey((k) => k + 1);
  };

  const removeRow = (key: number) => {
    setCustomRows((rows) => (rows.length > 1 ? rows.filter((row) => row.key !== key) : rows));
  };

  const handleCenterShareChange = (value: string) => {
    setCenterShare(value);
    const num = Number(value);
    if (/^\d+$/.test(value) && num >= 0 && num <= 100) {
      setTherapistShare(String(100 - num));
    }
  };

  const handleTherapistShareChange = (value: string) => {
    setTherapistShare(value);
    const num = Number(value);
    if (/^\d+$/.test(value) && num >= 0 && num <= 100) {
      setCenterShare(String(100 - num));
    }
  };

  return (
    <form action={formAction} className="space-y-6">
      {errors.form ? (
        <p
          role="alert"
          className="rounded-lg border border-destructive/30 bg-danger-bg px-4 py-3 text-base text-danger-ink"
        >
          {errors.form}
        </p>
      ) : null}

      <section className="space-y-3 rounded-xl border border-ivory-300 bg-ivory-100/60 p-4">
        <h3 className="text-base font-semibold text-ink-900">1. 적용일 및 급여 방식 (4종)</h3>
        <p className="text-sm text-ink-700">
          변경 사항은 기존 버전을 덮어쓰지 않고 적용일이 있는 새 버전으로 저장됩니다. 과거 마감된 기간에는 영향을 주지 않습니다.
        </p>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="pol-effective">적용일 (effective_from)</Label>
            <Input
              id="pol-effective"
              name="effective_from"
              type="date"
              defaultValue={today}
              required
            />
            <FieldError message={errors.effectiveFrom} />
          </div>

          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="pol-mode">기본 급여 방식</Label>
            <Select id="pol-mode" name="pay_mode" defaultValue={policy.payMode}>
              <option value="per_session">회기당 단가제 (회기당 고정 지급 단가)</option>
              <option value="revenue_share">매출 배분제 (센터:치료사 배분율 적용)</option>
              <option value="hourly">시급제 (실제 출퇴근 근무시간 기준)</option>
              <option value="mixed">혼합제 (고정급 + 회기당/시급 병행)</option>
            </Select>
            <FieldError message={errors.payMode} />
          </div>
        </div>
      </section>

      <section className="space-y-3 rounded-xl border border-ivory-300 p-4">
        <h3 className="text-base font-semibold text-ink-900">2. 단가 · 배분율 · 고정급</h3>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <div className="space-y-1.5">
            <Label htmlFor="pol-unit">회기당 기본 단가 (원)</Label>
            <Input
              id="pol-unit"
              name="default_session_unit_amount"
              inputMode="numeric"
              defaultValue={policy.defaultSessionUnitAmount}
              required
            />
            <FieldError message={errors.defaultSessionUnitAmount} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pol-center-share">센터 배분율 (%)</Label>
            <Input
              id="pol-center-share"
              name="center_share_percent"
              inputMode="numeric"
              value={centerShare}
              onChange={(e) => handleCenterShareChange(e.target.value)}
              required
            />
            <FieldError message={errors.centerSharePercent} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pol-therapist-share">치료사 배분율 (%)</Label>
            <Input
              id="pol-therapist-share"
              name="therapist_share_percent"
              inputMode="numeric"
              value={therapistShare}
              onChange={(e) => handleTherapistShareChange(e.target.value)}
              required
            />
            <FieldError message={errors.therapistSharePercent} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pol-hourly">시급 단가 (원)</Label>
            <Input
              id="pol-hourly"
              name="hourly_rate"
              inputMode="numeric"
              defaultValue={policy.hourlyRate}
              required
            />
            <FieldError message={errors.hourlyRate} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pol-base">혼합제 고정급 (월 원)</Label>
            <Input
              id="pol-base"
              name="base_monthly_salary"
              inputMode="numeric"
              defaultValue={policy.baseMonthlySalary}
              required
            />
            <FieldError message={errors.baseMonthlySalary} />
          </div>
        </div>

        {serviceTypes.length > 0 ? (
          <div className="pt-2">
            <p className="text-sm font-medium text-ink-900">사업별 지급 단가 / 배분율 오버라이드 (선택)</p>
            <p className="text-xs text-ink-700">
              비워 두면 위 기본 단가·배분율을 사용합니다.
            </p>
            <div className="mt-2 overflow-x-auto rounded-lg border border-ivory-200">
              <table className="w-full min-w-[32rem] text-left text-sm">
                <thead className="bg-sage-50 text-ink-700">
                  <tr>
                    <th className="px-3 py-2 font-semibold">사업명</th>
                    <th className="px-3 py-2 font-semibold">현재 사업 단가</th>
                    <th className="px-3 py-2 font-semibold">치료사 회기 단가 (원)</th>
                    <th className="px-3 py-2 font-semibold">치료사 배분율 (%)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ivory-200">
                  {serviceTypes.map((svc) => {
                    const existing = policy.serviceRateOverrides[svc.code];
                    return (
                      <tr key={svc.code}>
                        <td className="px-3 py-2 font-medium text-ink-900">
                          {svc.name}
                          <input type="hidden" name="override_code" value={svc.code} />
                        </td>
                        <td className="px-3 py-2 tabular-nums text-ink-700">
                          {svc.unitPrice.toLocaleString("ko-KR")}원
                        </td>
                        <td className="px-3 py-2">
                          <Input
                            name="override_unit"
                            inputMode="numeric"
                            defaultValue={existing?.sessionUnitAmount ?? ""}
                            placeholder="기본값"
                          />
                        </td>
                        <td className="px-3 py-2">
                          <Input
                            name="override_share"
                            inputMode="numeric"
                            defaultValue={existing?.therapistSharePercent ?? ""}
                            placeholder="기본값"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}
      </section>

      <section className="space-y-3 rounded-xl border border-ivory-300 p-4">
        <h3 className="text-base font-semibold text-ink-900">3. 당일취소 · 노쇼 · 보강 상계 (PE-01 / PE-02)</h3>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1.5">
            <Label htmlFor="pol-cutoff">당일취소 기준 시각 (HH:MM)</Label>
            <Input
              id="pol-cutoff"
              name="same_day_cancel_cutoff_time"
              type="time"
              defaultValue={policy.sameDayCancelCutoffTime}
              required
            />
            <p className="text-xs text-ink-700">당일 해당 시각 이후 취소를 당일취소로 판정 (00:00=당일 전체)</p>
            <FieldError message={errors.sameDayCancelCutoffTime} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pol-cancel-rate">당일취소 지급률 (%)</Label>
            <Input
              id="pol-cancel-rate"
              name="cancel_pay_rate"
              inputMode="numeric"
              defaultValue={policy.cancelPayRate}
              required
            />
            <FieldError message={errors.cancelPayRate} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pol-noshow-rate">노쇼 지급률 (%)</Label>
            <Input
              id="pol-noshow-rate"
              name="no_show_pay_rate"
              inputMode="numeric"
              defaultValue={policy.noShowPayRate}
              required
            />
            <FieldError message={errors.noShowPayRate} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pol-standby">고정 대기수당 (원, 0이면 비율 적용)</Label>
            <Input
              id="pol-standby"
              name="fixed_standby_allowance"
              inputMode="numeric"
              defaultValue={policy.fixedStandbyAllowance}
              required
            />
            <FieldError message={errors.fixedStandbyAllowance} />
          </div>
        </div>
        <div className="flex flex-wrap gap-6 pt-1">
          <label className="flex min-h-11 items-center gap-2 text-sm font-medium text-ink-900">
            <input
              type="checkbox"
              name="makeup_offset_enabled"
              defaultChecked={policy.makeupOffsetEnabled}
              className="size-4 accent-sage-600"
            />
            보강 완료 시 이전 취소·노쇼 수당 자동 상계 (PE-02, 1회 한정)
          </label>
          <label className="flex min-h-11 items-center gap-2 text-sm font-medium text-ink-900">
            <input
              type="checkbox"
              name="require_note_approval"
              defaultChecked={policy.requireNoteApproval}
              className="size-4 accent-sage-600"
            />
            일지 승인 조건 ON (체크 해제 시 OFF: 미승인 경고만 표시)
          </label>
        </div>
      </section>

      <section className="space-y-3 rounded-xl border border-ivory-300 p-4">
        <h3 className="text-base font-semibold text-ink-900">4. 마감일 · 지급일 · 집계 축 (PE-04)</h3>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1.5">
            <Label htmlFor="pol-closing">마감일 (0=매월 말일, 1~31)</Label>
            <Input
              id="pol-closing"
              name="closing_day"
              inputMode="numeric"
              defaultValue={policy.closingDay}
              required
            />
            <FieldError message={errors.closingDay} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pol-payday-offset">지급월 기준</Label>
            <Select
              id="pol-payday-offset"
              name="payday_month_offset"
              defaultValue={String(policy.paydayMonthOffset)}
            >
              <option value="1">익월 지급 (기본)</option>
              <option value="0">당월 지급</option>
            </Select>
            <FieldError message={errors.paydayMonthOffset} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pol-payday">지급일 (1~31일)</Label>
            <Input
              id="pol-payday"
              name="payday_day"
              inputMode="numeric"
              defaultValue={policy.paydayDay}
              required
            />
            <FieldError message={errors.paydayDay} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pol-axis">기본 마감 축</Label>
            <Select
              id="pol-axis"
              name="default_period_axis"
              defaultValue={policy.defaultPeriodAxis}
            >
              <option value="attribution">귀속월 기준 (기본)</option>
              <option value="pay">결제월 기준</option>
            </Select>
            <FieldError message={errors.defaultPeriodAxis} />
          </div>
        </div>
        <label className="flex min-h-11 items-center gap-2 text-sm font-medium text-ink-900">
          <input
            type="checkbox"
            name="allow_manager_close"
            defaultChecked={policy.allowManagerClose}
            className="size-4 accent-sage-600"
          />
          실장에게 기간 마감 권한 위임 (체크 해제 시 원장만 마감 가능, 마감 재개는 항상 원장 전용)
        </label>
      </section>

      <section className="space-y-3 rounded-xl border border-ivory-300 p-4">
        <h3 className="text-base font-semibold text-ink-900">5. 대기 · 휴게 시간 차감 (시급·혼합제)</h3>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="pol-waiting">1일 대기시간 차감 (분)</Label>
            <Input
              id="pol-waiting"
              name="waiting_deduction_minutes"
              inputMode="numeric"
              defaultValue={policy.waitingDeductionMinutes}
              required
            />
            <FieldError message={errors.waitingDeductionMinutes} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pol-break">1일 휴게시간 차감 (분)</Label>
            <Input
              id="pol-break"
              name="break_deduction_minutes"
              inputMode="numeric"
              defaultValue={policy.breakDeductionMinutes}
              required
            />
            <FieldError message={errors.breakDeductionMinutes} />
          </div>
        </div>
        <label className="flex min-h-11 items-center gap-2 text-sm font-medium text-ink-900">
          <input
            type="checkbox"
            name="deduct_session_overlap_from_hourly"
            defaultChecked={policy.deductSessionOverlapFromHourly}
            className="size-4 accent-sage-600"
          />
          시급 근무시간에서 회기 진행 시간 중복 차감 (겹쳐 계산 방지)
        </label>
      </section>

      <section className="space-y-3 rounded-xl border border-ivory-300 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold text-ink-900">6. 커스텀 수당 · 차감 항목</h3>
            <p className="text-xs text-ink-700">
              직책수당, 교통비, 교구비 지원 등 센터별 자유 항목을 추가합니다. (세금·4대보험은 범위 밖)
            </p>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={addRow}>
            항목 추가
          </Button>
        </div>
        <FieldError message={errors.customItems} />
        <div className="space-y-2">
          {customRows.map((row) => (
            <div key={row.key} className="grid gap-2 rounded-lg border border-ivory-200 bg-ivory-100/50 p-3 sm:grid-cols-12">
              <div className="sm:col-span-3">
                <Input
                  name="custom_label"
                  defaultValue={row.label}
                  placeholder="항목명 (예: 교통비)"
                  aria-label="커스텀 항목명"
                />
              </div>
              <div className="sm:col-span-2">
                <Select name="custom_kind" defaultValue={row.kind} aria-label="지급 또는 차감">
                  <option value="earning">지급 (+)</option>
                  <option value="deduction">차감 (-)</option>
                </Select>
              </div>
              <div className="sm:col-span-2">
                <Input
                  name="custom_amount"
                  inputMode="numeric"
                  defaultValue={row.defaultAmount}
                  placeholder="금액(원)"
                  aria-label="커스텀 금액"
                />
              </div>
              <div className="sm:col-span-4">
                <Input
                  name="custom_note"
                  defaultValue={row.note}
                  placeholder="근거 메모 (선택)"
                  aria-label="커스텀 메모"
                />
              </div>
              <div className="flex items-center justify-end sm:col-span-1">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => removeRow(row.key)}
                  disabled={customRows.length <= 1}
                >
                  삭제
                </Button>
              </div>
            </div>
          ))}
        </div>
      </section>

      <div className="space-y-1.5">
        <Label htmlFor="pol-note">버전 변경 메모</Label>
        <Input
          id="pol-note"
          name="note"
          defaultValue=""
          placeholder="예: 2027년 1월 원장 확정 기준 반영"
        />
        <FieldError message={errors.note} />
      </div>

      <Button type="submit" disabled={pending}>
        {pending ? "새 정책 버전 저장 중…" : "새 적용일 정책 버전으로 저장"}
      </Button>
    </form>
  );
}

export function StaffPayrollProfileForm({
  action,
  staffMembers,
  today,
}: {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  staffMembers: PayrollStaffMember[];
  today: string;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const errors = state.errors ?? {};

  return (
    <form action={formAction} className="space-y-4">
      {errors.form ? (
        <p
          role="alert"
          className="rounded-lg border border-destructive/30 bg-danger-bg px-4 py-3 text-sm text-danger-ink"
        >
          {errors.form}
        </p>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-1.5">
          <Label htmlFor="sp-staff">치료사</Label>
          <Select id="sp-staff" name="staff_id" defaultValue={staffMembers[0]?.userId ?? ""}>
            {staffMembers.map((m) => (
              <option key={m.userId} value={m.userId}>
                {m.name} ({m.role})
              </option>
            ))}
          </Select>
          <FieldError message={errors.staffId} />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="sp-effective">적용일</Label>
          <Input id="sp-effective" name="effective_from" type="date" defaultValue={today} required />
          <FieldError message={errors.effectiveFrom} />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="sp-mode">개별 급여 방식 (비우면 센터 기본)</Label>
          <Select id="sp-mode" name="pay_mode" defaultValue="">
            <option value="">센터 기본값 상속</option>
            <option value="per_session">회기당 단가제</option>
            <option value="revenue_share">매출 배분제</option>
            <option value="hourly">시급제</option>
            <option value="mixed">혼합제</option>
          </Select>
          <FieldError message={errors.payMode} />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="sp-unit">개별 회기 단가 (원)</Label>
          <Input id="sp-unit" name="session_unit_amount" inputMode="numeric" placeholder="센터 기본" />
          <FieldError message={errors.sessionUnitAmount} />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="sp-cshare">개별 센터 배분율 (%)</Label>
          <Input id="sp-cshare" name="center_share_percent" inputMode="numeric" placeholder="센터 기본" />
          <FieldError message={errors.centerSharePercent} />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="sp-tshare">개별 치료사 배분율 (%)</Label>
          <Input id="sp-tshare" name="therapist_share_percent" inputMode="numeric" placeholder="센터 기본" />
          <FieldError message={errors.therapistSharePercent} />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="sp-hourly">개별 시급 (원)</Label>
          <Input id="sp-hourly" name="hourly_rate" inputMode="numeric" placeholder="센터 기본" />
          <FieldError message={errors.hourlyRate} />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="sp-base">개별 고정급 (원)</Label>
          <Input id="sp-base" name="base_monthly_salary" inputMode="numeric" placeholder="센터 기본" />
          <FieldError message={errors.baseMonthlySalary} />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="sp-cancel">개별 당일취소 지급률 (%)</Label>
          <Input id="sp-cancel" name="cancel_pay_rate" inputMode="numeric" placeholder="센터 기본" />
          <FieldError message={errors.cancelPayRate} />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="sp-noshow">개별 노쇼 지급률 (%)</Label>
          <Input id="sp-noshow" name="no_show_pay_rate" inputMode="numeric" placeholder="센터 기본" />
          <FieldError message={errors.noShowPayRate} />
        </div>

        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="sp-note">메모</Label>
          <Input id="sp-note" name="note" placeholder="예: 경력 치료사 단가 우대 (센터 확정 전)" />
          <FieldError message={errors.note} />
        </div>
      </div>

      <Button type="submit" variant="outline" disabled={pending}>
        {pending ? "저장 중…" : "치료사 개별 기준 버전 추가"}
      </Button>
    </form>
  );
}

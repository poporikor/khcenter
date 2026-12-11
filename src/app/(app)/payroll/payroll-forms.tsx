"use client";

import { useActionState } from "react";
import { FieldError } from "@/components/form-error";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import type { PayrollEventRecord, PayrollStaffMember } from "@/lib/payroll";
import type { FormState } from "@/lib/validation";

const EVENT_KIND_OPTIONS = [
  { value: "adjustment", label: "정정 / 커스텀 항목 (adjustment)" },
  { value: "substitute", label: "대타 귀속 (PE-03 substitute)" },
  { value: "handover", label: "리퍼 귀속 (PE-03 handover)" },
  { value: "cancel", label: "당일취소 수당 (PE-01 cancel)" },
  { value: "no_show", label: "노쇼 수당 (PE-01 no_show)" },
  { value: "makeup", label: "보강 회기 (makeup)" },
  { value: "session", label: "정규 회기 (session)" },
  { value: "hourly", label: "시급 근무 (hourly)" },
] as const;

export function PayrollEventForm({
  action,
  staffMembers,
  month,
  isClosed,
  cancelEvents,
}: {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  staffMembers: PayrollStaffMember[];
  month: string;
  isClosed: boolean;
  cancelEvents: PayrollEventRecord[];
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

      {isClosed ? (
        <p className="rounded-lg border border-warning-ink/20 bg-warning-bg px-4 py-2.5 text-sm text-warning-ink">
          마감된 기간입니다. 기존 원장 행은 수정·삭제할 수 없으며, 원장 권한으로 정정(adjustment) 행만 추가할 수 있습니다.
        </p>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-1.5">
          <Label htmlFor="ev-staff">귀속 치료사</Label>
          <Select id="ev-staff" name="staff_id" defaultValue={staffMembers[0]?.userId ?? ""}>
            {staffMembers.map((member) => (
              <option key={member.userId} value={member.userId}>
                {member.name} ({member.role})
              </option>
            ))}
          </Select>
          <FieldError message={errors.staffId} />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="ev-kind">항목 구분</Label>
          {isClosed ? (
            <>
              <input type="hidden" name="kind" value="adjustment" />
              <Input id="ev-kind" value="정정 (adjustment · 마감 후 전용)" readOnly />
            </>
          ) : (
            <Select id="ev-kind" name="kind" defaultValue="adjustment">
              {EVENT_KIND_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </Select>
          )}
          <FieldError message={errors.kind} />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="ev-attr">귀속월 (PE-04)</Label>
          <Input id="ev-attr" name="attribution_month" type="month" defaultValue={month} required />
          <FieldError message={errors.attributionMonth} />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="ev-pay">결제월 (PE-04)</Label>
          <Input id="ev-pay" name="pay_month" type="month" defaultValue={month} required />
          <FieldError message={errors.payMonth} />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="ev-qty">수량 / 시간</Label>
          <Input id="ev-qty" name="quantity" defaultValue="1" inputMode="decimal" required />
          <FieldError message={errors.quantity} />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="ev-unit">단가 (원)</Label>
          <Input id="ev-unit" name="unit_amount" inputMode="numeric" placeholder="비우면 지급액과 동일" />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="ev-amount">실제 지급액 (음수 가능)</Label>
          <Input
            id="ev-amount"
            name="settled_amount"
            inputMode="numeric"
            placeholder="예: 25000 또는 -12500"
            required
          />
          <FieldError message={errors.settledAmount} />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="ev-orig-staff">원 담당 치료사 (PE-03 대타·리퍼)</Label>
          <Select id="ev-orig-staff" name="original_staff_id" defaultValue="">
            <option value="">해당 없음</option>
            {staffMembers.map((member) => (
              <option key={member.userId} value={member.userId}>
                {member.name}
              </option>
            ))}
          </Select>
          <FieldError message={errors.originalStaffId} />
        </div>
      </div>

      {cancelEvents.length > 0 && !isClosed ? (
        <div className="space-y-1.5">
          <Label htmlFor="ev-offset">보강 상계 대상 취소·노쇼 행 (PE-02 선택)</Label>
          <Select id="ev-offset" name="offset_of_event_id" defaultValue="">
            <option value="">상계 대상 없음</option>
            {cancelEvents.map((ev) => (
              <option key={ev.id} value={ev.id}>
                {ev.staffName} · {ev.explanation} ({ev.settledAmount.toLocaleString("ko-KR")}원)
              </option>
            ))}
          </Select>
          <FieldError message={errors.offsetOfEventId} />
        </div>
      ) : null}

      <div className="space-y-1.5">
        <Label htmlFor="ev-explanation">산출 근거 문장 (명세서에 그대로 표시)</Label>
        <Input
          id="ev-explanation"
          name="explanation"
          placeholder="예: 당일취소 50% 1건 12,500원 / 취소수당 상계 -12,500원(보강 완료) / 대타(박치료→최치료)"
        />
        <FieldError message={errors.explanation} />
      </div>

      <Button type="submit" disabled={pending}>
        {pending ? "저장 중…" : isClosed ? "마감 후 정정 행 추가" : "원장 행 추가"}
      </Button>
    </form>
  );
}

export function PayrollEventEditForm({
  action,
  event,
  month,
}: {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  event: PayrollEventRecord;
  month: string;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const errors = state.errors ?? {};

  return (
    <form action={formAction} className="mt-2 space-y-3 rounded-lg border border-ivory-300 bg-ivory-100 p-3">
      <input type="hidden" name="event_id" value={event.id} />
      <input type="hidden" name="month" value={month} />
      {errors.form ? (
        <p role="alert" className="text-sm font-medium text-danger-ink">
          {errors.form}
        </p>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-1">
          <Label htmlFor={`edit-amt-${event.id}`}>지급액 (원)</Label>
          <Input
            id={`edit-amt-${event.id}`}
            name="settled_amount"
            defaultValue={event.settledAmount}
            inputMode="numeric"
            required
          />
          <FieldError message={errors.settledAmount} />
        </div>
        <div className="space-y-1 sm:col-span-2">
          <Label htmlFor={`edit-exp-${event.id}`}>산출 근거 문장</Label>
          <Input
            id={`edit-exp-${event.id}`}
            name="explanation"
            defaultValue={event.explanation}
            required
          />
          <FieldError message={errors.explanation} />
        </div>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-[16rem] flex-1 space-y-1">
          <Label htmlFor={`edit-reason-${event.id}`}>수정 사유 (감사로그 기록 필수)</Label>
          <Input
            id={`edit-reason-${event.id}`}
            name="reason"
            placeholder="예: 당일취소 기준 시각 확인 후 조정"
            required
          />
          <FieldError message={errors.reason} />
        </div>
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? "저장 중…" : "수정 저장"}
        </Button>
      </div>
    </form>
  );
}

export function ExternalDeductionForm({
  action,
  statementId,
  month,
  amount,
  note,
}: {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  statementId: string;
  month: string;
  amount: number;
  note: string;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const errors = state.errors ?? {};

  return (
    <form action={formAction} className="mt-3 space-y-3 rounded-lg border border-ivory-300 bg-ivory-100 p-3">
      <input type="hidden" name="statement_id" value={statementId} />
      <input type="hidden" name="month" value={month} />
      {errors.form ? (
        <p role="alert" className="text-sm font-medium text-danger-ink">
          {errors.form}
        </p>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-1">
          <Label htmlFor={`ded-amt-${statementId}`}>외부 공제 참고액 (원)</Label>
          <Input
            id={`ded-amt-${statementId}`}
            name="external_deduction_amount"
            defaultValue={amount}
            inputMode="numeric"
          />
          <FieldError message={errors.externalDeductionAmount} />
        </div>
        <div className="space-y-1 sm:col-span-2">
          <Label htmlFor={`ded-note-${statementId}`}>외부 공제 안내문 (회계·세무 수기)</Label>
          <Input
            id={`ded-note-${statementId}`}
            name="external_deduction_note"
            defaultValue={note}
            placeholder="예: 세무 대리인 3.3% 원천징수 참고 입력"
          />
          <FieldError message={errors.externalDeductionNote} />
        </div>
      </div>
      <Button type="submit" size="sm" variant="outline" disabled={pending}>
        {pending ? "저장 중…" : "외부 공제 참고값 저장"}
      </Button>
    </form>
  );
}

export function ShiftForm({
  action,
  staffMembers,
  month,
  today,
}: {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  staffMembers: PayrollStaffMember[];
  month: string;
  today: string;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const errors = state.errors ?? {};

  return (
    <form action={formAction} className="space-y-3">
      <input type="hidden" name="month" value={month} />
      {errors.form ? (
        <p role="alert" className="text-sm font-medium text-danger-ink">
          {errors.form}
        </p>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <div className="space-y-1">
          <Label htmlFor="shift-staff">치료사</Label>
          <Select id="shift-staff" name="staff_id" defaultValue={staffMembers[0]?.userId ?? ""}>
            {staffMembers.map((m) => (
              <option key={m.userId} value={m.userId}>
                {m.name}
              </option>
            ))}
          </Select>
          <FieldError message={errors.staffId} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="shift-date">근무일</Label>
          <Input id="shift-date" name="date" type="date" defaultValue={today} required />
          <FieldError message={errors.date} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="shift-start">시작</Label>
          <Input id="shift-start" name="start_time" type="time" defaultValue="09:00" required />
          <FieldError message={errors.startTime} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="shift-end">종료</Label>
          <Input id="shift-end" name="end_time" type="time" defaultValue="18:00" required />
          <FieldError message={errors.endTime} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="shift-kind">구분</Label>
          <Select id="shift-kind" name="kind" defaultValue="regular">
            <option value="regular">정규 근무</option>
            <option value="substitute">대타 근무</option>
            <option value="training">교육·회의</option>
            <option value="etc">기타</option>
          </Select>
        </div>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-[14rem] flex-1 space-y-1">
          <Label htmlFor="shift-note">메모</Label>
          <Input id="shift-note" name="note" placeholder="선택 입력" />
        </div>
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? "등록 중…" : "예정 근무표 추가"}
        </Button>
      </div>
    </form>
  );
}

export function AttendanceForm({
  action,
  staffMembers,
  month,
  today,
  therapistSelf = false,
}: {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  staffMembers?: PayrollStaffMember[];
  month: string;
  today: string;
  therapistSelf?: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const errors = state.errors ?? {};

  return (
    <form action={formAction} className="space-y-3">
      <input type="hidden" name="month" value={month} />
      {errors.form ? (
        <p role="alert" className="text-sm font-medium text-danger-ink">
          {errors.form}
        </p>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {!therapistSelf && staffMembers ? (
          <div className="space-y-1">
            <Label htmlFor="att-staff">치료사</Label>
            <Select id="att-staff" name="staff_id" defaultValue={staffMembers[0]?.userId ?? ""}>
              {staffMembers.map((m) => (
                <option key={m.userId} value={m.userId}>
                  {m.name}
                </option>
              ))}
            </Select>
            <FieldError message={errors.staffId} />
          </div>
        ) : null}
        <div className="space-y-1">
          <Label htmlFor="att-kind">구분</Label>
          <Select id="att-kind" name="kind" defaultValue="in">
            <option value="in">출근 (in)</option>
            <option value="out">퇴근 (out)</option>
          </Select>
          <FieldError message={errors.kind} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="att-date">날짜</Label>
          <Input id="att-date" name="date" type="date" defaultValue={today} required />
          <FieldError message={errors.date} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="att-time">시각</Label>
          <Input id="att-time" name="time" type="time" defaultValue="09:00" required />
          <FieldError message={errors.time} />
        </div>
        {!therapistSelf ? (
          <div className="space-y-1">
            <Label htmlFor="att-source">출처</Label>
            <Select id="att-source" name="source" defaultValue="manual">
              <option value="manual">수동 보정 (사유 필수)</option>
              <option value="face_terminal">얼굴인식 단말</option>
              <option value="nfc">NFC 카드</option>
            </Select>
          </div>
        ) : (
          <input type="hidden" name="source" value="manual" />
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        {!therapistSelf ? (
          <>
            <div className="space-y-1">
              <Label htmlFor="att-conf">얼굴인식 신뢰도 (0~1, 선택)</Label>
              <Input id="att-conf" name="confidence" placeholder="예: 0.96 (0.85 미만 확인 필요)" />
              <FieldError message={errors.confidence} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="att-dev">단말기 ID (중복 제거용, 선택)</Label>
              <Input id="att-dev" name="device_id" placeholder="예: dev-front-01" />
            </div>
          </>
        ) : null}
        <div className={therapistSelf ? "sm:col-span-3 space-y-1" : "space-y-1"}>
          <Label htmlFor="att-reason">보정 사유 (수동 입력 시 필수)</Label>
          <Input
            id="att-reason"
            name="adjust_reason"
            placeholder="예: 단말기 인식 누락으로 출퇴근 보정 요청"
            required={therapistSelf}
          />
          <FieldError message={errors.adjustReason} />
        </div>
      </div>

      <Button type="submit" size="sm" disabled={pending}>
        {pending ? "저장 중…" : therapistSelf ? "출퇴근 보정 요청 (승인 대기)" : "출퇴근 기록 저장"}
      </Button>
    </form>
  );
}

export function DisputeCreateForm({
  action,
  month,
  periodId,
  events,
}: {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  month: string;
  periodId: string | null;
  events: PayrollEventRecord[];
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const errors = state.errors ?? {};

  return (
    <form action={formAction} className="space-y-3">
      <input type="hidden" name="month" value={month} />
      {periodId ? <input type="hidden" name="period_id" value={periodId} /> : null}
      {errors.form ? (
        <p role="alert" className="text-sm font-medium text-danger-ink">
          {errors.form}
        </p>
      ) : null}

      <div className="space-y-1">
        <Label htmlFor="dispute-event">관련 원장 행 (선택)</Label>
        <Select id="dispute-event" name="event_id" defaultValue="">
          <option value="">기간 전체 명세에 대한 이의</option>
          {events.map((ev) => (
            <option key={ev.id} value={ev.id}>
              {ev.explanation} ({ev.settledAmount.toLocaleString("ko-KR")}원)
            </option>
          ))}
        </Select>
        <FieldError message={errors.eventId} />
      </div>

      <div className="space-y-1">
        <Label htmlFor="dispute-body">이의·정정 요청 내용</Label>
        <textarea
          id="dispute-body"
          name="body"
          rows={3}
          required
          className="w-full rounded-lg border border-input bg-white px-3 py-2 text-base text-ink-900 focus:border-sage-600 focus:outline-none"
          placeholder="예: 12/08 노쇼 건은 보호자 당일 취소로 대기 수당 확인 요청드립니다."
        />
        <FieldError message={errors.body} />
      </div>

      <Button type="submit" size="sm" disabled={pending}>
        {pending ? "접수 중…" : "이의 제기 접수"}
      </Button>
    </form>
  );
}

export function DisputeResolveForm({
  action,
  disputeId,
  month,
}: {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  disputeId: string;
  month: string;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const errors = state.errors ?? {};

  return (
    <form action={formAction} className="mt-3 space-y-3 rounded-lg border border-ivory-300 bg-ivory-100 p-3">
      <input type="hidden" name="dispute_id" value={disputeId} />
      <input type="hidden" name="month" value={month} />
      {errors.form ? (
        <p role="alert" className="text-sm font-medium text-danger-ink">
          {errors.form}
        </p>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-1">
          <Label htmlFor={`res-dec-${disputeId}`}>처리 결정</Label>
          <Select id={`res-dec-${disputeId}`} name="decision" defaultValue="accepted">
            <option value="accepted">수용 (다음 기간 정정 반영 가능)</option>
            <option value="rejected">기각</option>
          </Select>
          <FieldError message={errors.decision} />
        </div>
        <div className="space-y-1">
          <Label htmlFor={`res-amt-${disputeId}`}>다음 기간 정정 금액 (원, 선택)</Label>
          <Input
            id={`res-amt-${disputeId}`}
            name="adjustment_amount"
            inputMode="numeric"
            placeholder="수용 시 예: 12500"
          />
          <FieldError message={errors.adjustmentAmount} />
        </div>
        <div className="space-y-1">
          <Label htmlFor={`res-note-${disputeId}`}>처리 사유</Label>
          <Input
            id={`res-note-${disputeId}`}
            name="resolution"
            placeholder="예: 확인 완료, 익월 정정 반영"
            required
          />
          <FieldError message={errors.resolution} />
        </div>
      </div>

      <Button type="submit" size="sm" disabled={pending}>
        {pending ? "처리 중…" : "이의 처리 확정"}
      </Button>
    </form>
  );
}

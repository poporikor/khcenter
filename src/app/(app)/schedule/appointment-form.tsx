"use client";

import { useActionState, useState } from "react";
import { FieldError } from "@/components/form-error";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { SCHEDULE_STATUS_OPTIONS, WEEKDAYS } from "@/lib/schedule";
import type { FormState } from "@/lib/validation";

type StaffOption = { id: string; name: string };
type ClientOption = { id: string; name: string };

export type AppointmentFormInitial = {
  clientId: string;
  clientName: string;
  staffId: string;
  room: string;
  date: string;
  startTime: string;
  durationMinutes: number;
  seriesId: string | null;
  makeupForId?: string | null;
};

export function AppointmentForm({
  action,
  mode,
  staff,
  clients = [],
  rooms = [],
  initial,
}: {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  mode: "create" | "edit" | "makeup";
  staff: StaffOption[];
  clients?: ClientOption[];
  rooms?: string[];
  initial: AppointmentFormInitial;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const [repeat, setRepeat] = useState<"single" | "weekly">("single");
  const [scope, setScope] = useState<"one" | "future">("one");
  const errors = state.errors ?? {};
  const defaultWeekday = new Date(`${initial.date}T00:00:00+09:00`).getDay();
  const isSeries = Boolean(initial.seriesId) && mode === "edit";

  return (
    <form id="appointment-form" action={formAction} className="space-y-6">
      {errors.form ? (
        <p
          role="alert"
          className="rounded-lg border border-destructive/30 bg-danger-bg px-4 py-3 text-base text-danger-ink"
        >
          {errors.form}
        </p>
      ) : null}

      <div className="grid gap-5 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="client_id" className="text-base">
            아동
          </Label>
          {mode === "create" ? (
            <>
              <Select id="client_id" name="client_id" defaultValue={initial.clientId} required>
                <option value="">아동을 선택하세요</option>
                {clients.map((client) => (
                  <option key={client.id} value={client.id}>
                    {client.name}
                  </option>
                ))}
              </Select>
              <FieldError message={errors.clientId} />
            </>
          ) : (
            <>
              <p className="flex min-h-12 items-center rounded-lg border border-ivory-300 bg-ivory-100 px-3 text-base text-ink-900">
                {initial.clientName}
              </p>
              <input type="hidden" name="client_id" value={initial.clientId} />
            </>
          )}
        </div>

        <div className="space-y-2">
          <Label htmlFor="staff_id" className="text-base">
            담당 치료사
          </Label>
          <Select id="staff_id" name="staff_id" defaultValue={initial.staffId} required>
            <option value="">치료사를 선택하세요</option>
            {staff.map((member) => (
              <option key={member.id} value={member.id}>
                {member.name}
              </option>
            ))}
          </Select>
          <FieldError message={errors.staffId} />
        </div>

        <div className="space-y-2">
          <Label htmlFor="room" className="text-base">
            치료실
          </Label>
          <Input
            id="room"
            name="room"
            defaultValue={initial.room}
            list="room-options"
            maxLength={40}
            placeholder="예: 1층 언어실 (선택)"
          />
          <datalist id="room-options">
            {rooms.map((room) => (
              <option key={room} value={room} />
            ))}
          </datalist>
          <FieldError message={errors.room} />
        </div>

        <div className="space-y-2">
          <Label htmlFor="date" className="text-base">
            날짜
          </Label>
          <Input id="date" name="date" type="date" defaultValue={initial.date} required />
          <FieldError message={errors.date} />
        </div>

        <div className="space-y-2">
          <Label htmlFor="start_time" className="text-base">
            시작 시각
          </Label>
          <Input
            id="start_time"
            name="start_time"
            type="time"
            defaultValue={initial.startTime}
            required
          />
          <FieldError message={errors.startTime} />
        </div>

        <div className="space-y-2">
          <Label htmlFor="duration" className="text-base">
            회기 길이(분)
          </Label>
          <Input
            id="duration"
            name="duration"
            type="number"
            min={10}
            max={240}
            step={10}
            defaultValue={initial.durationMinutes}
            required
          />
          <FieldError message={errors.durationMinutes} />
        </div>
      </div>

      {mode === "create" ? (
        <fieldset className="space-y-4 rounded-xl border border-ivory-300 bg-ivory-100 p-4">
          <legend className="px-1 text-base font-semibold text-ink-900">반복</legend>
          <div className="flex flex-col gap-3 sm:flex-row sm:gap-6">
            <label className="flex min-h-11 items-center gap-2 text-base text-ink-900">
              <input
                type="radio"
                name="repeat"
                value="single"
                checked={repeat === "single"}
                onChange={() => setRepeat("single")}
                className="size-5 accent-sage-600"
              />
              단발 회기
            </label>
            <label className="flex min-h-11 items-center gap-2 text-base text-ink-900">
              <input
                type="radio"
                name="repeat"
                value="weekly"
                checked={repeat === "weekly"}
                onChange={() => setRepeat("weekly")}
                className="size-5 accent-sage-600"
              />
              매주 반복
            </label>
          </div>

          {repeat === "weekly" ? (
            <div className="space-y-4">
              <div className="space-y-2">
                <p className="text-base font-semibold text-ink-900">반복 요일</p>
                <div className="flex flex-wrap gap-2">
                  {WEEKDAYS.map((day) => (
                    <label
                      key={day.value}
                      className="flex min-h-11 min-w-11 cursor-pointer items-center justify-center gap-2 rounded-full border border-line bg-white px-3 text-base text-ink-900 has-[:checked]:border-sage-600 has-[:checked]:bg-sage-100 has-[:checked]:text-sage-800"
                    >
                      <input
                        type="checkbox"
                        name="weekdays"
                        value={day.value}
                        defaultChecked={day.value === defaultWeekday}
                        className="size-4 accent-sage-600"
                      />
                      {day.label}
                    </label>
                  ))}
                </div>
                <FieldError message={errors.weekdays} />
              </div>
              <div className="space-y-2 sm:max-w-xs">
                <Label htmlFor="until" className="text-base">
                  반복 종료일
                </Label>
                <Input id="until" name="until" type="date" defaultValue={initial.date} required />
                <FieldError message={errors.until} />
              </div>
            </div>
          ) : null}
          <FieldError message={errors.repeat} />
        </fieldset>
      ) : (
        <input type="hidden" name="repeat" value="single" />
      )}

      {mode === "makeup" ? (
        <input type="hidden" name="makeup_for_id" value={initial.makeupForId ?? ""} />
      ) : null}

      {isSeries ? (
        <fieldset className="space-y-3 rounded-xl border border-ivory-300 bg-ivory-100 p-4">
          <legend className="px-1 text-base font-semibold text-ink-900">수정 범위</legend>
          <label className="flex min-h-11 items-center gap-2 text-base text-ink-900">
            <input
              type="radio"
              name="scope"
              value="one"
              checked={scope === "one"}
              onChange={() => setScope("one")}
              className="size-5 accent-sage-600"
            />
            이 회기만 (반복에서 분리)
          </label>
          <label className="flex min-h-11 items-center gap-2 text-base text-ink-900">
            <input
              type="radio"
              name="scope"
              value="future"
              checked={scope === "future"}
              onChange={() => setScope("future")}
              className="size-5 accent-sage-600"
            />
            이 회기부터 전체
          </label>
          {scope === "future" ? (
            <p className="text-base text-ink-700">
              반복 전체를 수정하면 날짜는 그대로 두고 시작 시각·길이·치료사·치료실만 바뀝니다.
            </p>
          ) : null}
        </fieldset>
      ) : null}

      <div className="flex flex-col gap-3 sm:flex-row">
        <Button type="submit" disabled={pending} className="w-full sm:w-auto">
          {pending ? "저장 중…" : mode === "makeup" ? "보강 일정 저장" : "일정 저장"}
        </Button>
      </div>
    </form>
  );
}

export function AttendanceForm({
  action,
  appointmentId,
  status,
  disabled,
}: {
  action: (formData: FormData) => void | Promise<void>;
  appointmentId: string;
  status: string;
  disabled?: boolean;
}) {
  const selectId = `status-${appointmentId}`;
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <label className="text-base text-ink-900" htmlFor={selectId}>
        출결
      </label>
      <Select
        id={selectId}
        name="status"
        defaultValue={status}
        disabled={disabled}
        className="h-11 w-auto min-w-28"
      >
        {SCHEDULE_STATUS_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </Select>
      <Button type="submit" variant="outline" size="sm" disabled={disabled}>
        기록
      </Button>
    </form>
  );
}

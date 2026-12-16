"use client";

import { useActionState, useState } from "react";
import { useLanguage } from "@/components/language-provider";
import { FieldError } from "@/components/form-error";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { formatMessage, getMessages } from "@/lib/i18n";
import { WEEKDAYS } from "@/lib/schedule";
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
  // 이 회기부터 반복: 바뀌는 예정 회기 수 / 그대로 남는 완료·결석·취소 회기 수
  scopeCounts?: { changing: number; kept: number };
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
  const { locale } = useLanguage();
  const m = getMessages(locale);
  const f = m.appointmentForm;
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
            {f.client}
          </Label>
          {mode === "create" ? (
            <>
              <Select id="client_id" name="client_id" defaultValue={initial.clientId} required>
                <option value="">{f.chooseClient}</option>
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
            {f.therapist}
          </Label>
          <Select id="staff_id" name="staff_id" defaultValue={initial.staffId} required>
            <option value="">{f.chooseTherapist}</option>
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
            {f.room}
          </Label>
          <Input
            id="room"
            name="room"
            defaultValue={initial.room}
            list="room-options"
            maxLength={40}
            placeholder={f.roomPlaceholder}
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
            {f.date}
          </Label>
          <Input id="date" name="date" type="date" defaultValue={initial.date} required />
          <FieldError message={errors.date} />
        </div>

        <div className="space-y-2">
          <Label htmlFor="start_time" className="text-base">
            {f.startTime}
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
            {f.duration}
          </Label>
          <Input
            id="duration"
            name="duration"
            type="number"
            min={10}
            max={240}
            step={10}
            defaultValue={initial.durationMinutes}
            readOnly={mode === "makeup"}
            required
          />
          {mode === "makeup" ? <p className="text-base text-ink-700">{f.durationHelp}</p> : null}
          <FieldError message={errors.durationMinutes} />
        </div>
      </div>

      {mode === "create" ? (
        <fieldset className="space-y-4 rounded-xl border border-ivory-300 bg-ivory-100 p-4">
          <legend className="px-1 text-base font-semibold text-ink-900">{f.repeat}</legend>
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
              {f.single}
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
              {f.weekly}
            </label>
          </div>

          {repeat === "weekly" ? (
            <div className="space-y-4">
              <div className="space-y-2">
                <p className="text-base font-semibold text-ink-900">{f.repeatWeekday}</p>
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
                      {m.weekdays[day.key]}
                    </label>
                  ))}
                </div>
                <FieldError message={errors.weekdays} />
              </div>
              <div className="space-y-2 sm:max-w-xs">
                <Label htmlFor="until" className="text-base">
                  {f.repeatUntil}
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
          <legend className="px-1 text-base font-semibold text-ink-900">{f.scope}</legend>
          <label className="flex min-h-11 items-center gap-2 text-base text-ink-900">
            <input
              type="radio"
              name="scope"
              value="one"
              checked={scope === "one"}
              onChange={() => setScope("one")}
              className="size-5 accent-sage-600"
            />
            {f.scopeOne}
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
            {f.scopeFuture}
          </label>
          {scope === "future" ? (
            <p className="text-base text-ink-700">
              {f.scopeFutureHelp}
              {initial.scopeCounts
                ? formatMessage(f.scopeFutureCount, {
                    changing: initial.scopeCounts.changing,
                    kept: initial.scopeCounts.kept,
                  })
                : ""}
            </p>
          ) : (
            <p className="text-base text-ink-700">{f.scopeOneHelp}</p>
          )}
        </fieldset>
      ) : null}

      <div className="space-y-2 rounded-xl border border-ivory-300 bg-sage-50 p-4">
        <Label htmlFor="guard_reason" className="text-base">
          감사 방어 예외 사유 (AG-01 평일 오전 · AG-06 5분 이내 연속 회기 시 필수)
        </Label>
        <Input
          id="guard_reason"
          name="guard_reason"
          maxLength={200}
          placeholder="예: 방학 기간 / 인접 교실 이동 없이 대기 / 보호자 요청"
        />
        <p className="text-xs text-ink-700">
          학령기 아동 평일 오전(09:00~12:00) 배정 또는 동일 치료사 5분 이내 연속 회기 시 사유를 남기면 감사로그와 감사 패키지에 기록됩니다.
        </p>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row">
        <Button type="submit" disabled={pending} className="w-full sm:w-auto">
          {pending ? m.common.saving : mode === "makeup" ? f.saveMakeup : f.save}
        </Button>
      </div>
    </form>
  );
}

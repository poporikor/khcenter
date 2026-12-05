"use client";

import { useId, useOptimistic, useRef, useState, useTransition } from "react";
import { recordAttendance } from "@/app/(app)/schedule/actions";
import { Select } from "@/components/ui/select";
import { SCHEDULE_STATUS_OPTIONS } from "@/lib/schedule";

export function AttendanceSelect({
  appointmentId,
  status,
  subject,
}: {
  appointmentId: string;
  status: string;
  subject: string;
}) {
  const selectId = useId();
  // Falls back to the server value when the transition ends, so a failed save reverts by itself.
  const [shown, setShown] = useOptimistic(status);
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<{ ok: boolean; error?: string } | null>(null);
  // Windows fires change on every arrow key in a closed select. Keep that as a draft
  // and save only when the choice is confirmed (pointer pick, Enter, or focus leaving).
  const [draft, setDraft] = useState<string | null>(null);
  const pointerRef = useRef(false);
  const savedRef = useRef(status);

  function save(next: string) {
    setDraft(null);
    if (next === savedRef.current) return;
    savedRef.current = next;
    setResult(null);
    startTransition(async () => {
      setShown(next);
      try {
        const response = await recordAttendance(appointmentId, next);
        setResult(response);
        if (!response.ok) savedRef.current = status;
      } catch {
        savedRef.current = status;
        setResult({ ok: false, error: "연결을 확인해 주세요." });
      }
    });
  }

  const state = pending ? "saving" : result ? (result.ok ? "saved" : "error") : "idle";
  const value = draft ?? shown;

  return (
    <div className="flex flex-wrap items-center gap-2" data-attendance-state={state}>
      <label className="text-base text-ink-900" htmlFor={selectId}>
        출결<span className="sr-only"> ({subject})</span>
      </label>
      <Select
        id={selectId}
        name="status"
        value={value}
        aria-busy={pending}
        onPointerDown={() => {
          pointerRef.current = true;
        }}
        onKeyDown={(event) => {
          pointerRef.current = false;
          if (event.key === "Escape") {
            setDraft(null);
            return;
          }
          if (event.key === "Enter") {
            save(event.currentTarget.value);
          }
        }}
        onChange={(event) => {
          const next = event.target.value;
          if (pointerRef.current) save(next);
          else setDraft(next);
        }}
        onBlur={(event) => {
          if (draft !== null) save(event.currentTarget.value);
          else setDraft(null);
        }}
        className="h-11 w-auto min-w-28"
      >
        {SCHEDULE_STATUS_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </Select>
      <span
        role="status"
        className={`text-base font-medium ${state === "error" ? "text-danger-ink" : "text-success-ink"}`}
      >
        {state === "saving" ? "저장 중…" : null}
        {state === "saved" ? "✓ 저장됨" : null}
        {state === "error" ? `저장 실패: ${result?.error} 이전 값으로 되돌렸습니다.` : null}
      </span>
    </div>
  );
}

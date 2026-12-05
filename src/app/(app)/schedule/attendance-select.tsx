"use client";

import { useId, useOptimistic, useState, useTransition } from "react";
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

  function save(next: string) {
    setResult(null);
    startTransition(async () => {
      setShown(next);
      try {
        setResult(await recordAttendance(appointmentId, next));
      } catch {
        setResult({ ok: false, error: "연결을 확인해 주세요." });
      }
    });
  }

  const state = pending ? "saving" : result ? (result.ok ? "saved" : "error") : "idle";

  return (
    <div className="flex flex-wrap items-center gap-2" data-attendance-state={state}>
      <label className="text-base text-ink-900" htmlFor={selectId}>
        출결<span className="sr-only"> ({subject})</span>
      </label>
      <Select
        id={selectId}
        name="status"
        value={shown}
        aria-busy={pending}
        onChange={(event) => save(event.target.value)}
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

"use client";

import { useId, useOptimistic, useRef, useState, useTransition } from "react";
import { recordAttendance } from "@/app/(app)/schedule/actions";
import { useLanguage } from "@/components/language-provider";
import { Select } from "@/components/ui/select";
import { formatMessage, getMessages } from "@/lib/i18n";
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
  const { locale } = useLanguage();
  const m = getMessages(locale);
  const a = m.attendance;
  // Falls back to the server value when the transition ends, so a failed save reverts by itself.
  const [shown, setShown] = useOptimistic(status);
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<{ ok: boolean; error?: string } | null>(null);
  // Windows fires change on every arrow key in a closed select. Keep that as a draft
  // and save only when the choice is confirmed (pointer pick, Enter, or focus leaving).
  const [draft, setDraft] = useState<string | null>(null);
  const pointerRef = useRef(false);

  function save(next: string) {
    setDraft(null);
    // Compare with what is on screen now: another copy of this select may have changed the status.
    if (next === shown) return;
    setResult(null);
    startTransition(async () => {
      setShown(next);
      try {
        setResult(await recordAttendance(appointmentId, next));
      } catch {
        setResult({ ok: false, error: a.connection });
      }
    });
  }

  const state = pending ? "saving" : result ? (result.ok ? "saved" : "error") : "idle";
  const value = draft ?? shown;
  const unsaved = value !== shown;

  return (
    <div className="flex flex-wrap items-center gap-2" data-attendance-state={state}>
      <label className="text-base text-ink-900" htmlFor={selectId}>
        {a.label}<span className="sr-only"> ({subject})</span>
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
            {m.status.appointment[option.value]}
          </option>
        ))}
      </Select>
      <span
        role="status"
        className={`text-base font-medium ${
          unsaved ? "text-ink-900" : state === "error" ? "text-danger-ink" : "text-success-ink"
        }`}
      >
        {unsaved ? a.unsaved : null}
        {!unsaved && state === "saving" ? a.saving : null}
        {!unsaved && state === "saved" ? a.saved : null}
        {!unsaved && state === "error" ? formatMessage(a.error, { error: result?.error ?? "" }) : null}
      </span>
    </div>
  );
}

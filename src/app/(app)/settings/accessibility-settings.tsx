"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { setPinchZoomPreference } from "@/components/accessibility-viewport-sync";
import { LanguageSwitcher } from "@/components/language-switcher";
import { StatusMessage } from "@/components/status-message";
import { Badge } from "@/components/ui/badge";
import { PINCH_ZOOM_EVENT } from "@/lib/accessibility";
import { cn } from "@/lib/utils";

type AccessibilityLabels = {
  pinchZoomLabel: string;
  pinchZoomDesc: string;
  pinchZoomStatusOn: string;
  pinchZoomStatusOff: string;
  pinchZoomNotice: string;
  pinchZoomSavedOn: string;
  pinchZoomSavedOff: string;
  languageLabel: string;
  languageDesc: string;
};

export function AccessibilitySettings({
  initialAllowed,
  labels,
  languageSwitcherLabel,
}: {
  initialAllowed: boolean;
  labels: AccessibilityLabels;
  languageSwitcherLabel: string;
}) {
  const [allowed, setAllowed] = useState(initialAllowed);
  const [savedTone, setSavedTone] = useState<"on" | "off" | null>(null);
  const router = useRouter();

  useEffect(() => {
    const onChange = (event: Event) => {
      const detail = (event as CustomEvent<{ allowed?: boolean }>).detail;
      if (typeof detail?.allowed === "boolean") {
        setAllowed(detail.allowed);
      }
    };
    window.addEventListener(PINCH_ZOOM_EVENT, onChange);
    return () => window.removeEventListener(PINCH_ZOOM_EVENT, onChange);
  }, []);

  const handleToggle = () => {
    const next = !allowed;
    setAllowed(next);
    setPinchZoomPreference(next);
    setSavedTone(next ? "on" : "off");
    router.refresh();
  };

  return (
    <div className="space-y-5">
      {savedTone ? (
        <StatusMessage tone="success">
          {savedTone === "on" ? labels.pinchZoomSavedOn : labels.pinchZoomSavedOff}
        </StatusMessage>
      ) : null}

      <div className="flex flex-col gap-4 rounded-xl border border-ivory-200 bg-sage-25 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="pinch-zoom-toggle" className="text-base font-semibold text-ink-900">
              {labels.pinchZoomLabel}
            </label>
            <Badge variant={allowed ? "success" : "neutral"}>
              {allowed ? labels.pinchZoomStatusOn : labels.pinchZoomStatusOff}
            </Badge>
          </div>
          <p className="text-sm text-ink-700">{labels.pinchZoomDesc}</p>
        </div>

        <button
          id="pinch-zoom-toggle"
          type="button"
          role="switch"
          aria-checked={allowed}
          aria-label={labels.pinchZoomLabel}
          onClick={handleToggle}
          className={cn(
            "relative inline-flex h-8 w-14 shrink-0 cursor-pointer items-center rounded-full border transition-colors duration-200 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-600 focus-visible:ring-offset-2 focus-visible:ring-offset-ivory",
            allowed ? "border-sage-600 bg-sage-600" : "border-ivory-300 bg-ivory-200",
          )}
        >
          <span
            aria-hidden="true"
            className={cn(
              "inline-block h-6 w-6 rounded-full bg-white shadow-sm transition-transform duration-200 ease-out",
              allowed ? "translate-x-7" : "translate-x-1",
            )}
          />
        </button>
      </div>

      <div className="rounded-xl border border-ivory-200 bg-ivory-100 px-4 py-3 text-xs text-ink-700">
        {labels.pinchZoomNotice}
      </div>

      <div className="flex flex-col gap-3 rounded-xl border border-ivory-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <p className="text-base font-semibold text-ink-900">{labels.languageLabel}</p>
          <p className="text-sm text-ink-700">{labels.languageDesc}</p>
        </div>
        <LanguageSwitcher label={languageSwitcherLabel} className="w-full sm:w-auto" />
      </div>
    </div>
  );
}

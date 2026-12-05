import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

const TONES = {
  success: "border-success-ink/25 bg-success-bg text-success-ink",
  error: "border-danger-ink/25 bg-danger-bg text-danger-ink",
  info: "border-sage-200 bg-sage-50 text-sage-800",
} as const;

export function StatusMessage({
  tone = "info",
  children,
  className,
}: {
  tone?: keyof typeof TONES;
  children: ReactNode;
  className?: string;
}) {
  return (
    <p
      role={tone === "error" ? "alert" : "status"}
      className={cn("rounded-xl border px-4 py-3 text-base font-medium", TONES[tone], className)}
    >
      {children}
    </p>
  );
}

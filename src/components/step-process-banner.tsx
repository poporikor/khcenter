import Link from "next/link";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function StepProcessBanner({
  ariaLabel,
  steps,
  className,
}: {
  ariaLabel: string;
  steps: string[];
  className?: string;
}) {
  return (
    <section
      aria-label={ariaLabel}
      className={cn(
        "rounded-2xl border border-sage-200 bg-sage-25/80 px-4 py-3 sm:px-5",
        className,
      )}
    >
      <ol className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {steps.map((step, index) => (
          <li key={step} className="flex items-center gap-2 text-sm font-medium text-ink-900">
            <span
              aria-hidden="true"
              className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-sage-600 text-xs font-bold text-white tabular-nums"
            >
              {index + 1}
            </span>
            <span>{step}</span>
            {index < steps.length - 1 ? (
              <span aria-hidden="true" className="ml-1 text-sage-500">
                →
              </span>
            ) : null}
          </li>
        ))}
      </ol>
    </section>
  );
}

export type NextStepAction = {
  label: string;
  href: string;
  variant?: "default" | "outline" | "subtle";
};

export function NextStepBanner({
  badge,
  title,
  description,
  actions,
  className,
}: {
  badge: string;
  title: string;
  description?: string;
  actions: NextStepAction[];
  className?: string;
}) {
  return (
    <section
      aria-label={title}
      className={cn(
        "flex flex-col gap-3 rounded-2xl border border-sage-300 bg-sage-50/80 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5",
        className,
      )}
    >
      <div className="space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center justify-center rounded-full bg-sage-600 px-2.5 py-1 text-xs font-semibold leading-none text-white">
            {badge}
          </span>
          <h2 className="text-base font-semibold text-ink-900">{title}</h2>
        </div>
        {description ? <p className="text-sm text-ink-700">{description}</p> : null}
      </div>
      <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
        {actions.map((action) => (
          <Button key={action.href + action.label} asChild size="sm" variant={action.variant ?? "default"}>
            <Link href={action.href}>{action.label}</Link>
          </Button>
        ))}
      </div>
    </section>
  );
}

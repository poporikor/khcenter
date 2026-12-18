import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import type { Role } from "@/lib/auth";
import { formatMessage, type Messages } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export type WorkflowStep = {
  key: string;
  href: string;
  label: string;
  description: string;
  badgeText: string;
  badgeVariant: "success" | "warning" | "info" | "neutral";
  completed: boolean;
  secondaryLink?: { href: string; label: string };
};

export type WorkflowStats = {
  todayTotal: number;
  todayScheduled: number;
  todayDone: number;
  missingNotesCount: number;
  unpaidCount: number;
  lowBalanceCount: number;
  auditIncompleteCount: number | null;
  guardianReportsCount: number;
  guardianPendingMissions: number;
  guardianTotalMissions: number;
  guardianSigned: boolean;
};

function buildSteps(role: Role, stats: WorkflowStats, m: Messages): WorkflowStep[] {
  const wf = m.workflow;
  const cases = (count: number) => formatMessage(m.common.cases, { count });

  if (role === "owner" || role === "manager") {
    const scheduleDone = stats.todayTotal > 0 && stats.todayScheduled === 0;
    const notesDone = stats.missingNotesCount === 0;
    const paymentPending = stats.unpaidCount + stats.lowBalanceCount;
    const paymentsDone = paymentPending === 0;
    const auditPending = stats.auditIncompleteCount ?? 0;
    const auditDone = stats.auditIncompleteCount !== null && auditPending === 0;

    return [
      {
        key: "schedule",
        href: "/schedule",
        label: wf.owner.schedule,
        description: wf.ownerDesc.schedule,
        badgeText: scheduleDone ? wf.done : cases(stats.todayTotal),
        badgeVariant: scheduleDone ? "success" : stats.todayScheduled > 0 ? "info" : "neutral",
        completed: scheduleDone,
      },
      {
        key: "notes",
        href: stats.missingNotesCount > 0 ? "/notes?missing=1" : "/notes",
        label: wf.owner.notes,
        description: wf.ownerDesc.notes,
        badgeText: notesDone ? wf.done : cases(stats.missingNotesCount),
        badgeVariant: notesDone ? "success" : "warning",
        completed: notesDone,
      },
      {
        key: "payments",
        href: "/payments",
        label: wf.owner.payments,
        description: wf.ownerDesc.payments,
        badgeText: paymentsDone ? wf.done : cases(paymentPending),
        badgeVariant: paymentsDone ? "success" : "warning",
        completed: paymentsDone,
      },
      {
        key: "reports-audit",
        href: "/reports",
        label: wf.owner.reportsAudit,
        description: wf.ownerDesc.reportsAudit,
        badgeText: auditDone ? wf.done : stats.auditIncompleteCount !== null ? cases(auditPending) : wf.pending,
        badgeVariant: auditDone ? "success" : auditPending > 0 ? "warning" : "neutral",
        completed: auditDone,
        secondaryLink: { href: "/audit", label: wf.auditLink },
      },
    ];
  }

  if (role === "therapist") {
    const scheduleDone = stats.todayTotal > 0 && stats.todayScheduled === 0;
    const notesDone = stats.missingNotesCount === 0;
    const missionsDone = stats.todayDone > 0 && notesDone;

    return [
      {
        key: "schedule",
        href: "/schedule",
        label: wf.therapist.schedule,
        description: wf.therapistDesc.schedule,
        badgeText: scheduleDone ? wf.done : cases(stats.todayTotal),
        badgeVariant: scheduleDone ? "success" : stats.todayScheduled > 0 ? "info" : "neutral",
        completed: scheduleDone,
      },
      {
        key: "notes",
        href: stats.missingNotesCount > 0 ? "/notes?missing=1" : "/notes",
        label: wf.therapist.notes,
        description: wf.therapistDesc.notes,
        badgeText: notesDone ? wf.done : cases(stats.missingNotesCount),
        badgeVariant: notesDone ? "success" : "warning",
        completed: notesDone,
      },
      {
        key: "missions",
        href: "/reports",
        label: wf.therapist.missions,
        description: wf.therapistDesc.missions,
        badgeText: missionsDone ? wf.done : wf.pending,
        badgeVariant: missionsDone ? "success" : "neutral",
        completed: missionsDone,
      },
    ];
  }

  const reportsDone = stats.guardianReportsCount > 0;
  const missionsDone = stats.guardianTotalMissions > 0 && stats.guardianPendingMissions === 0;

  return [
    {
      key: "reports",
      href: "/reports",
      label: wf.guardian.reports,
      description: wf.guardianDesc.reports,
      badgeText: reportsDone ? cases(stats.guardianReportsCount) : cases(0),
      badgeVariant: reportsDone ? "success" : "neutral",
      completed: reportsDone,
    },
    {
      key: "missions",
      href: "/guardian",
      label: wf.guardian.missions,
      description: wf.guardianDesc.missions,
      badgeText: missionsDone ? wf.done : cases(stats.guardianPendingMissions),
      badgeVariant: missionsDone ? "success" : stats.guardianPendingMissions > 0 ? "info" : "neutral",
      completed: missionsDone,
    },
    {
      key: "signature",
      href: "/guardian",
      label: wf.guardian.signature,
      description: wf.guardianDesc.signature,
      badgeText: stats.guardianSigned ? wf.signed : wf.unsigned,
      badgeVariant: stats.guardianSigned ? "success" : "warning",
      completed: stats.guardianSigned,
    },
  ];
}

function CheckIcon() {
  return (
    <svg
      className="h-3.5 w-3.5 shrink-0"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3.5 8.5 6.5 11.5 12.5 4.5" />
    </svg>
  );
}

export function WorkflowGuide({
  role,
  stats,
  messages: m,
}: {
  role: Role;
  stats: WorkflowStats;
  messages: Messages;
}) {
  const steps = buildSteps(role, stats, m);
  const doneCount = steps.filter((s) => s.completed).length;
  const allDone = doneCount === steps.length;

  return (
    <section
      aria-label={m.workflow.ariaLabel}
      className="rounded-xl border border-ivory-300 bg-white p-4 shadow-soft sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold text-ink-900 sm:text-base">{m.workflow.title}</h2>
          <Badge variant="neutral">{m.roles[role]}</Badge>
        </div>
        <Badge variant={allDone ? "success" : "info"} className="tabular-nums">
          {formatMessage(m.workflow.progress, { done: doneCount, total: steps.length })}
        </Badge>
      </div>

      <ol
        className={cn(
          "mt-3 grid gap-2.5",
          steps.length === 4 ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4" : "grid-cols-1 sm:grid-cols-3",
        )}
      >
        {steps.map((step, index) => (
          <li key={step.key} className="min-w-0">
            <div
              className={cn(
                "flex h-full flex-col justify-between gap-2.5 rounded-xl border p-3 transition-colors duration-150",
                step.completed
                  ? "border-sage-200 bg-sage-50/80"
                  : "border-ivory-300 bg-ivory/70 hover:border-sage-300",
              )}
            >
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      aria-hidden="true"
                      className={cn(
                        "flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums",
                        step.completed
                          ? "bg-sage-600 text-white"
                          : "bg-sage-100 text-sage-700",
                      )}
                    >
                      {step.completed ? <CheckIcon /> : index + 1}
                    </span>
                    <span className="truncate text-sm font-semibold text-ink-900">
                      {step.label}
                    </span>
                  </div>
                  <Badge variant={step.badgeVariant} className="shrink-0 tabular-nums">
                    {step.badgeText}
                  </Badge>
                </div>
                <p className="truncate pl-8 text-xs text-ink-600">{step.description}</p>
              </div>

              <div className="flex items-center justify-end gap-1.5 pl-8">
                {step.secondaryLink ? (
                  <Link
                    href={step.secondaryLink.href}
                    className="inline-flex h-7 items-center justify-center rounded-full border border-ivory-300 bg-white px-2.5 text-xs font-medium leading-none text-ink-700 transition-colors hover:border-sage-300 hover:bg-sage-50 hover:text-sage-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500"
                  >
                    {step.secondaryLink.label}
                  </Link>
                ) : null}
                <Link
                  href={step.href}
                  className={cn(
                    "inline-flex h-7 items-center justify-center rounded-full px-3 text-xs font-semibold leading-none transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500",
                    step.completed
                      ? "bg-white text-sage-700 border border-sage-200 hover:bg-sage-50"
                      : "bg-primary text-primary-foreground hover:bg-sage-700",
                  )}
                >
                  {m.workflow.shortcut}
                </Link>
              </div>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

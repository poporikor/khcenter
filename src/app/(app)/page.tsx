import Link from "next/link";
import { AppointmentList } from "@/components/appointment-list";
import { ServiceBadge } from "@/components/service-badge";
import { NoteStatusBadge } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { WorkflowGuide } from "@/components/workflow-guide";
import { requireSession } from "@/lib/auth";
import { getPaymentOverview } from "@/lib/billing";
import { currentMonthKey, formatWon } from "@/lib/billing-rules";
import {
  countActiveClients,
  countScheduledUpcoming,
  getMissingNotes,
  getTodayAppointments,
  listClients,
  type ClientSummary,
} from "@/lib/data";
import { getGuardianSummary } from "@/lib/expansion";
import { weeklyActions, weeklyMetrics, type WeeklyMetrics } from "@/lib/intelligence-rules";
import { formatDateWithYear, formatTime } from "@/lib/format";
import { formatMessage, type Messages } from "@/lib/i18n";
import { getRequestMessages } from "@/lib/i18n/server";
import {
  daysUntilText,
  getOwnerAuditSummary,
  type OwnerAuditSummary,
} from "@/lib/audit-package";
import { getOwnerMonthlyPayrollEstimate, type OwnerPayrollEstimate } from "@/lib/payroll";
import { listLowBalanceVouchers, type LowBalanceVoucher } from "@/lib/voucher";

export const metadata = { title: "대시보드" };

function Stat({
  label,
  value,
  hint,
  tone = "sage",
}: {
  label: string;
  value: string | number;
  hint?: string;
  tone?: "sage" | "info" | "warning";
}) {
  const toneClass = {
    sage: "bg-sage-50",
    info: "bg-info-bg",
    warning: "bg-warning-bg",
  }[tone];

  return (
    <div className={`rounded-xl border border-ivory-300/90 ${toneClass} p-4 shadow-soft`}>
      <p className="text-xs font-medium text-ink-700 sm:text-sm">{label}</p>
      <p className="mt-1 text-2xl leading-tight font-semibold tabular-nums text-ink-900 sm:text-3xl">
        {value}
      </p>
      {hint ? <p className="mt-1 text-xs text-ink-700">{hint}</p> : null}
    </div>
  );
}

function WeeklyImprovementCard({
  metrics,
  messages: m,
  locale,
}: {
  metrics: WeeklyMetrics;
  messages: Messages;
  locale: string;
}) {
  const w = m.reports.weekly;
  const actions = weeklyActions(metrics);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{w.title}</CardTitle>
        <CardDescription>{w.desc}</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
          {[
            { label: w.conversionRate, value: `${metrics.conversionRate}%` },
            { label: w.missingNotes, value: metrics.missingNotes },
            { label: w.outstanding, value: formatWon(metrics.outstandingAmount, locale) },
            { label: w.usageRate, value: `${metrics.usageRate}%` },
          ].map((item) => (
            <div key={item.label} className="rounded-xl border border-ivory-300 bg-sage-50 p-4">
              <p className="text-xs font-medium text-ink-700">{item.label}</p>
              <p className="mt-1 text-xl font-semibold tabular-nums text-ink-900">{item.value}</p>
            </div>
          ))}
        </div>
        <p className="mt-5 text-sm font-semibold text-ink-900">{w.actionsTitle}</p>
        <ul className="mt-2 list-inside list-decimal space-y-1.5 text-sm text-ink-700">
          {actions.map((action) => (
            <li key={action.kind}>{w.action[action.kind]}</li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-ink-500">{w.mockNotice}</p>
      </CardContent>
    </Card>
  );
}

function CenterSummaryCards({
  expected,
  unpaid,
  lowBalance,
  payrollEstimate,
  auditSummary,
  messages: m,
  locale,
}: {
  expected: number;
  unpaid: number;
  lowBalance: LowBalanceVoucher[];
  payrollEstimate: OwnerPayrollEstimate | null;
  auditSummary: OwnerAuditSummary | null;
  messages: Messages;
  locale: string;
}) {
  const h = m.ownerHome;
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Link
          href="/payments"
          className="block rounded-xl border border-ivory-300 bg-white p-4 shadow-soft transition-colors hover:border-sage-300"
        >
          <p className="text-xs font-medium text-ink-700">{h.expected}</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-ink-900">
            {formatWon(expected, locale)}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-ink-700">
            <span>
              {h.unpaid}: <strong className="tabular-nums text-ink-900">{formatWon(unpaid, locale)}</strong>
            </span>
            <span>
              {h.lowBalance}:{" "}
              <strong className="tabular-nums text-ink-900">
                {formatMessage(m.common.people, { count: lowBalance.length })}
              </strong>
            </span>
          </div>
        </Link>

        {payrollEstimate ? (
          <Link
            href="/payroll"
            className="block rounded-xl border border-ivory-300 bg-sage-50 p-4 shadow-soft transition-colors hover:border-sage-300"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-xs font-medium text-ink-700">{h.payrollEstimate}</p>
                <p className="mt-1 text-2xl font-semibold tabular-nums text-ink-900">
                  {formatWon(payrollEstimate.totalEstimated, locale)}
                </p>
              </div>
              <Badge variant={payrollEstimate.periodStatus === "closed" ? "success" : "info"}>
                {payrollEstimate.periodStatus === "closed" ? "마감" : "진행중"}
              </Badge>
            </div>
            <p className="mt-2 text-xs text-ink-700">
              {formatMessage(h.payrollHint, {
                staff: payrollEstimate.staffCount,
                exceptions: payrollEstimate.exceptionCount,
              })}
            </p>
          </Link>
        ) : null}

        {auditSummary ? (
          <Link
            href="/audit?tab=overview"
            className={`block rounded-xl border border-ivory-300 p-4 shadow-soft transition-colors hover:border-sage-300 ${
              auditSummary.incompleteCount > 0 ? "bg-warning-bg" : "bg-sage-50"
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-xs font-medium text-ink-700">{h.auditTitle}</p>
                <p className="mt-1 text-2xl font-semibold tabular-nums text-ink-900">
                  {auditSummary.incompleteCount === 0
                    ? h.auditReady
                    : formatMessage(h.auditIncomplete, { count: auditSummary.incompleteCount })}
                </p>
              </div>
              <Badge variant={auditSummary.incompleteCount === 0 ? "success" : "warning"}>
                {daysUntilText(auditSummary.inspectionDaysLeft)}
              </Badge>
            </div>
            <p className="mt-2 text-xs text-ink-700">
              {formatMessage(h.auditDdayHint, {
                inspection: daysUntilText(auditSummary.inspectionDaysLeft),
                quality: daysUntilText(auditSummary.qualityEvalDaysLeft),
              })}
            </p>
          </Link>
        ) : null}
      </div>

      {lowBalance.length > 0 ? (
        <div className="rounded-xl border border-warning-ink/20 bg-warning-bg p-4">
          <p className="text-sm font-semibold text-warning-ink">{h.lowBalanceTitle}</p>
          <ul className="mt-2 grid gap-1.5 sm:grid-cols-3">
            {lowBalance.slice(0, 3).map((voucher) => (
              <li key={`${voucher.clientId}-${voucher.serviceName}`}>
                <Link
                  href={`/clients/${voucher.clientId}/voucher`}
                  className="flex min-h-9 items-center justify-between gap-2 rounded-lg bg-white/70 px-3 py-1.5 text-sm text-ink-900 hover:bg-white"
                >
                  <span className="truncate font-medium">{voucher.clientName}</span>
                  <ServiceBadge badgeKey={voucher.badgeKey}>
                    {formatMessage(h.remaining, { count: voucher.remainingSessions })}
                  </ServiceBadge>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

function ChildrenCard({ clients, messages: m }: { clients: ClientSummary[]; messages: Messages }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{m.guardian.childrenTitle}</CardTitle>
        <CardDescription>{m.guardian.childrenDescription}</CardDescription>
      </CardHeader>
      <CardContent>
        {clients.length === 0 ? (
          <p className="py-10 text-center text-base text-ink-700">{m.guardian.noChildren}</p>
        ) : (
          <ul className="divide-y divide-ivory-200">
            {clients.map((client) => (
              <li key={client.id} className="flex items-center justify-between gap-3 py-4">
                <div>
                  <Link
                    href={`/clients/${client.id}`}
                    className="font-semibold text-ink-900 underline-offset-4 hover:underline"
                  >
                    {client.name}
                  </Link>
                  <p className="text-sm text-ink-700">
                    {client.therapistName ?? m.guardian.therapistUnassigned}
                  </p>
                  <Link
                    href={`/consent/${client.id}/privacy`}
                    className="inline-flex min-h-11 items-center text-base font-semibold text-sage-700 underline underline-offset-4"
                  >
                    {m.guardian.consentLink}
                  </Link>
                </div>
                <Badge variant="neutral" className="tabular-nums">
                  {formatMessage(m.guardian.guardianCount, { count: client.guardianCount })}
                </Badge>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

export default async function DashboardPage() {
  const session = await requireSession();
  const { locale, messages: m } = await getRequestMessages();
  const isGuardian = session.role === "guardian";
  const isOwner = session.role === "owner";
  const isManagerOrOwner = isOwner || session.role === "manager";
  const month = currentMonthKey();

  const [today, missing, clientCount, ownerPayment, lowBalance, payrollEstimate, auditSummary, scheduledUpcoming, guardianSummary] = await Promise.all([
    getTodayAppointments(session),
    getMissingNotes(session),
    countActiveClients(session),
    isManagerOrOwner ? getPaymentOverview(session, month) : Promise.resolve(null),
    isManagerOrOwner ? listLowBalanceVouchers(session) : Promise.resolve([]),
    isOwner ? getOwnerMonthlyPayrollEstimate(session, month) : Promise.resolve(null),
    isManagerOrOwner ? getOwnerAuditSummary(session) : Promise.resolve(null),
    isOwner ? countScheduledUpcoming(session, 7) : Promise.resolve(0),
    isGuardian ? getGuardianSummary(session) : Promise.resolve(null),
  ]);
  const clients = isGuardian ? (await listClients(session, { pageSize: 200 })).items : [];
  const weekly = isOwner
    ? weeklyMetrics({
        consultScheduled: 0,
        consultTotal: 0,
        missingNotes: missing.length,
        expectedAmount: ownerPayment?.summary.totalExpected ?? 0,
        paidAmount: ownerPayment?.summary.totalPaid ?? 0,
        activeClients: clientCount,
        scheduledSessions: scheduledUpcoming,
      })
    : null;

  const done = today.filter((item) => item.status === "done").length;
  const scheduled = today.filter((item) => item.status === "scheduled").length;
  const progress = today.length === 0 ? 0 : Math.round((done / today.length) * 100);
  const unpaidCount = ownerPayment?.summary.rows.filter((row) => row.unpaid > 0).length ?? 0;
  const guardianPendingMissions = guardianSummary?.missions.filter((mi) => mi.status !== "done").length ?? 0;

  return (
    <div className="space-y-8">
      <section aria-label={m.dashboard.actionSectionTitle} className="space-y-6">
        <div className="flex flex-col gap-1">
          <p className="text-sm font-medium text-ink-700">{formatDateWithYear(new Date(), locale)}</p>
          <div className="flex flex-wrap items-baseline gap-2.5">
            <h1 className="font-display text-2xl font-bold text-ink-900 sm:text-3xl">
              {m.dashboard.title}
            </h1>
            <Badge variant="info">{m.dashboard.actionSectionTitle}</Badge>
          </div>
          <p className="text-sm text-ink-700">
            {formatMessage(m.dashboard.loggedInAs, { name: session.name, role: m.roles[session.role] })}
          </p>
        </div>

        <WorkflowGuide
          role={session.role}
          stats={{
            todayTotal: today.length,
            todayScheduled: scheduled,
            todayDone: done,
            missingNotesCount: missing.length,
            unpaidCount,
            lowBalanceCount: lowBalance.length,
            auditIncompleteCount: auditSummary ? auditSummary.incompleteCount : null,
            guardianReportsCount: guardianSummary?.reports.length ?? 0,
            guardianPendingMissions,
            guardianTotalMissions: guardianSummary?.missions.length ?? 0,
            guardianSigned: Boolean(guardianSummary?.signature.signedAt),
          }}
          messages={m}
        />

        <div className="grid gap-6 lg:grid-cols-[1.5fr_1fr]">
          <Card>
            <CardHeader className="flex-row items-start justify-between gap-4">
              <div>
                <CardTitle>{m.dashboard.todayCard}</CardTitle>
                <CardDescription>
                  {isGuardian ? m.dashboard.todayDescGuardian : m.dashboard.todayDescStaff}
                </CardDescription>
              </div>
              <Link
                href="/schedule"
                className="inline-flex min-h-11 shrink-0 items-center px-1 text-sm font-semibold text-sage-600 underline"
              >
                {m.dashboard.thisWeek}
              </Link>
            </CardHeader>
            <CardContent>
              <AppointmentList
                items={today}
                canWriteNotes={!isGuardian}
                emptyMessage={m.dashboard.noAppointments}
              />
            </CardContent>
          </Card>

          <div className="space-y-5">
            {isGuardian ? (
              <ChildrenCard clients={clients} messages={m} />
            ) : (
              <Card>
                <CardHeader className="flex-row items-start justify-between gap-4">
                  <div>
                    <CardTitle>{m.dashboard.missingCard}</CardTitle>
                    <CardDescription>{m.dashboard.missingDesc}</CardDescription>
                  </div>
                  {missing.length > 0 ? (
                    <Link
                      href="/notes?missing=1"
                      className="inline-flex min-h-11 shrink-0 items-center px-1 text-sm font-semibold text-sage-600 underline"
                    >
                      {m.dashboard.viewAllMissing}
                    </Link>
                  ) : null}
                </CardHeader>
                <CardContent>
                  {missing.length === 0 ? (
                    <p className="py-10 text-center text-base text-ink-700">{m.dashboard.noMissing}</p>
                  ) : (
                    <ul className="divide-y divide-ivory-200">
                      {missing.map((item) => (
                        <li key={item.id} className="py-4">
                          <div className="flex items-center justify-between gap-2">
                            <Link
                              href={`/notes/${item.id}`}
                              className="font-semibold text-ink-900 underline-offset-4 hover:underline"
                            >
                              {item.clientName}
                            </Link>
                            {item.noteStatus ? (
                              <NoteStatusBadge status={item.noteStatus} />
                            ) : (
                              <Badge variant="warning">
                                <span aria-hidden>!</span>
                                {m.dashboard.missingBadge}
                              </Badge>
                            )}
                          </div>
                          <p className="mt-0.5 text-sm text-ink-700">
                            {item.therapistName} · {formatDateWithYear(item.startAt, locale)}{" "}
                            {formatTime(item.startAt, locale)}
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                </CardContent>
              </Card>
            )}
          </div>
        </div>
      </section>

      <section
        aria-label={isGuardian ? m.dashboard.summarySectionGuardianTitle : m.dashboard.summarySectionTitle}
        className="space-y-5 border-t border-ivory-300 pt-8"
      >
        <div>
          <h2 className="font-display text-xl font-bold text-ink-900">
            {isGuardian ? m.dashboard.summarySectionGuardianTitle : m.dashboard.summarySectionTitle}
          </h2>
          {isGuardian ? null : (
            <p className="mt-0.5 text-sm text-ink-600">{m.dashboard.summarySectionDesc}</p>
          )}
        </div>

        <div className={`grid gap-3 ${isGuardian ? "grid-cols-2 lg:grid-cols-3" : "grid-cols-2 lg:grid-cols-4"}`}>
          <Stat
            label={isGuardian ? m.dashboard.statLinkedChildren : m.dashboard.statManagedChildren}
            value={clientCount}
          />
          <Stat
            label={m.dashboard.statTodaySchedule}
            value={today.length}
            hint={formatMessage(m.dashboard.hintScheduled, { count: scheduled })}
            tone="info"
          />
          <Stat
            label={m.dashboard.statTodayDone}
            value={done}
            hint={formatMessage(m.dashboard.hintProgress, { progress })}
          />
          {isGuardian ? null : (
            <Stat
              label={m.dashboard.statMissingNotes}
              value={missing.length}
              hint={m.dashboard.hintRecentTwoWeeks}
              tone="warning"
            />
          )}
        </div>

        {isManagerOrOwner ? (
          <CenterSummaryCards
            expected={ownerPayment?.summary.totalExpected ?? 0}
            unpaid={ownerPayment?.summary.totalUnpaid ?? 0}
            lowBalance={lowBalance}
            payrollEstimate={payrollEstimate}
            auditSummary={auditSummary}
            messages={m}
            locale={locale}
          />
        ) : null}

        {weekly ? (
          <details className="group rounded-xl border border-ivory-300 bg-white shadow-soft">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4 text-sm font-semibold text-ink-900 select-none hover:text-sage-700">
              <span>{m.dashboard.weeklyReportToggle}</span>
              <span className="text-xs font-medium text-ink-500 transition-transform duration-200 group-open:rotate-180">
                ▼
              </span>
            </summary>
            <div className="border-t border-ivory-200 p-4 sm:p-5">
              <WeeklyImprovementCard metrics={weekly} messages={m} locale={locale} />
            </div>
          </details>
        ) : null}
      </section>
    </div>
  );
}

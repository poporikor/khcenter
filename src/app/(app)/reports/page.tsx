import Link from "next/link";
import { GuardianSignatureForm } from "@/components/guardian-signature-form";
import { SignatureEvidence } from "@/components/signature-evidence";
import { StatusMessage } from "@/components/status-message";
import { StepProcessBanner } from "@/components/step-process-banner";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireSession } from "@/lib/auth";
import { currentMonthKey } from "@/lib/billing-rules";
import { listClients } from "@/lib/data";
import { getGuardianPackageForGuardian } from "@/lib/guardian-package";
import { formatMessage } from "@/lib/i18n";
import { getRequestMessages } from "@/lib/i18n/server";
import { listReports } from "@/lib/reports";
import { listGrowthReports } from "@/lib/growth";
import { GenerateReportForm } from "./report-forms";
import { generateReportDraftAction, sendGuardianPackageAction, signGuardianPackageAction } from "./actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "리포트" };

const STATUS_VARIANT: Record<string, "neutral" | "success" | "warning" | "danger" | "info"> = {
  draft: "neutral",
  review: "warning",
  approved: "info",
  rejected: "danger",
  published: "success",
};

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ signed?: string; signError?: string }>;
}) {
  const session = await requireSession();
  const { locale, messages: m } = await getRequestMessages();
  const { signed, signError } = await searchParams;
  const p = m.reports.parent;
  const isGuardian = session.role === "guardian";
  const reports = await listReports(session);
  const clients = isGuardian ? [] : (await listClients(session)).items.map((c) => ({ id: c.id, name: c.name }));
  const guardianClient = isGuardian ? (await listClients(session)).items[0] : null;
  const growthReports = await listGrowthReports(session);
  const pkg =
    isGuardian && guardianClient
      ? await getGuardianPackageForGuardian(session, guardianClient.id, currentMonthKey())
      : null;
  const g = m.reports.guardianPackage;
  const s = m.reports.sign;
  const signErrorText = signError
    ? s.errors[
        (signError === "save_failed" ? "saveFailed" : signError) as keyof typeof s.errors
      ] ?? s.errors.saveFailed
    : null;

  return (
    <div className="space-y-8">
      <header className="space-y-1.5">
        <h1 className="font-display text-3xl font-bold text-ink-900">{p.title}</h1>
        <p className="text-base text-ink-700">{p.desc}</p>
      </header>

      {signed === "1" ? <StatusMessage tone="success">{s.signed}</StatusMessage> : null}
      {signErrorText ? <StatusMessage tone="error">{signErrorText}</StatusMessage> : null}

      {!isGuardian ? (
        <StepProcessBanner
          ariaLabel={m.reports.process.ariaLabel}
          steps={[m.reports.process.step1, m.reports.process.step2, m.reports.process.step3]}
        />
      ) : null}

      {!isGuardian ? (
        <Card>
          <CardHeader>
            <CardTitle>{p.generateTitle}</CardTitle>
            <CardDescription>{p.generateDesc}</CardDescription>
          </CardHeader>
          <CardContent>
            {clients.length === 0 ? (
              <p className="text-sm text-ink-700">{p.noClients}</p>
            ) : (
              <GenerateReportForm
                action={generateReportDraftAction}
                clients={clients}
                monthKey={currentMonthKey()}
                labels={{
                  title: p.generateTitle,
                  desc: p.generateDesc,
                  client: p.client,
                  clientPlaceholder: p.clientPlaceholder,
                  month: p.month,
                  submit: p.generate,
                  clientRequired: p.clientRequired,
                  monthInvalid: p.monthInvalid,
                  saveFailed: p.saveFailed,
                  permission: m.actions.permission,
                }}
              />
            )}
          </CardContent>
        </Card>
      ) : null}

      {!isGuardian ? (
        <Card>
          <CardHeader>
            <CardTitle>{m.reports.growth.title}</CardTitle>
            <CardDescription>{m.reports.growth.desc}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center gap-4">
            <Link
              href="/reports/growth"
              className="inline-flex min-h-11 items-center text-sm font-semibold text-sage-600 underline underline-offset-4"
            >
              {m.reports.growth.open}
            </Link>
            <Link
              href="/notes/print"
              className="inline-flex min-h-11 items-center text-sm font-semibold text-ink-700 underline underline-offset-4"
            >
              {m.notes.monthlyPrintButton}
            </Link>
          </CardContent>
        </Card>
      ) : null}

      {isGuardian ? (
        <Card>
          <CardHeader>
            <CardTitle>{m.reports.growth.title}</CardTitle>
            <CardDescription>{m.reports.growth.desc}</CardDescription>
          </CardHeader>
          <CardContent>
            {growthReports.length === 0 ? (
              <p className="text-sm text-ink-700">{m.reports.parent.empty}</p>
            ) : (
              <ul className="divide-y divide-ivory-300">
                {growthReports.map((report) => (
                  <li key={report.id} className="py-3">
                    <Link
                    href={`/reports/${report.id}`}
                    className="-mx-2 flex flex-wrap items-center gap-2 rounded-lg px-2 py-1 transition-all duration-150 hover:-translate-y-0.5 hover:bg-ivory-100/70"
                  >
                      <span className="tabular-nums text-sm text-ink-700">
                        {report.period_start} ~ {report.period_end}
                      </span>
                      <Badge variant={STATUS_VARIANT[report.status] ?? "neutral"}>
                        {m.reports.status[report.status as keyof typeof m.reports.status] ?? report.status}
                      </Badge>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      ) : null}

      {isGuardian && pkg ? (
        <Card>
          <CardHeader>
            <CardTitle>{g.title}</CardTitle>
            <CardDescription>{g.desc}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-sm text-ink-700">
            <div>
              <p className="font-semibold text-ink-900">{g.voucherTitle}</p>
              {pkg.voucher ? (
                <p>
                  {pkg.voucher.gradeLabel} · {formatMessage(g.remaining, { count: pkg.voucher.remainingSessions })}
                  {" · "}
                  {pkg.voucher.expiryState === "expired"
                    ? g.expired
                    : pkg.voucher.expiryState === "soon"
                      ? g.expiringSoon
                      : g.ok}
                </p>
              ) : (
                <p>{g.noVoucher}</p>
              )}
            </div>
            <div>
              <p className="font-semibold text-ink-900">{g.missionTitle}</p>
              {pkg.missions.length === 0 ? (
                <p>{g.noMissions}</p>
              ) : (
                <ul className="list-disc pl-5">
                  {pkg.missions.map((mission) => (
                    <li key={mission.id}>
                      {mission.title} ({formatMessage(g.minutes, { count: mission.durationMinutes })})
                      {mission.status === "done" ? ` · ${g.done}` : ""}
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div>
              <p className="font-semibold text-ink-900">{g.changeTitle}</p>
              <p>
                {formatMessage(g.sessions, {
                  thisMonth: pkg.sessionsThisMonth,
                  prevMonth: pkg.sessionsPrevMonth,
                })}
                {pkg.latestScore !== null && pkg.prevLatestScore !== null
                  ? ` · ${formatMessage(g.score, { diff: pkg.latestScore - pkg.prevLatestScore })}`
                  : ""}
              </p>
            </div>
            <div>
              <p className="font-semibold text-ink-900">{s.title}</p>
              {pkg.signed && pkg.signedAt ? (
                <div className="mt-2 space-y-2">
                  <SignatureEvidence
                    locale={locale}
                    signedLabel={m.guardianApp.signed}
                    signedAt={pkg.signedAt}
                    signerName={pkg.signerName}
                    signatureDataUrl={pkg.signatureDataUrl}
                    signatureSha256={pkg.signatureSha256}
                    contentSha256={pkg.contentSha256}
                    labels={{
                      previewAlt: s.previewAlt,
                      imageHash: s.imageHash,
                      contentHash: s.contentHash,
                      version: s.version,
                    }}
                  />
                  <p className="text-sm text-ink-700">{s.signed}</p>
                </div>
              ) : (
                <GuardianSignatureForm
                  clientId={pkg.clientId}
                  monthKey={pkg.monthKey}
                  returnTo="/reports"
                  action={signGuardianPackageAction}
                  labels={{
                    signerLabel: s.signerLabel,
                    signerPlaceholder: s.signerPlaceholder,
                    padLabel: s.padLabel,
                    padHint: s.padHint,
                    clear: s.clear,
                    submit: s.button,
                    requiredError: s.requiredError,
                  }}
                />
              )}
            </div>
          </CardContent>
        </Card>
      ) : null}

      {!isGuardian ? (
        <Card>
          <CardHeader>
            <CardTitle>{g.title}</CardTitle>
            <CardDescription>{g.staffDesc}</CardDescription>
          </CardHeader>
          <CardContent>
            {clients.length === 0 ? (
              <p className="text-sm text-ink-700">{p.noClients}</p>
            ) : (
              <GenerateReportForm
                action={sendGuardianPackageAction}
                clients={clients}
                monthKey={currentMonthKey()}
                labels={{
                  title: g.title,
                  desc: g.staffDesc,
                  client: p.client,
                  clientPlaceholder: p.clientPlaceholder,
                  month: p.month,
                  submit: g.send,
                  clientRequired: p.clientRequired,
                  monthInvalid: p.monthInvalid,
                  saveFailed: p.saveFailed,
                  permission: m.actions.permission,
                }}
              />
            )}
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>{p.listTitle}</CardTitle>
        </CardHeader>
        <CardContent>
          {reports.length === 0 ? (
            <p className="py-8 text-center text-sm text-ink-700">{p.empty}</p>
          ) : (
            <ul className="divide-y divide-ivory-300">
              {reports.map((report) => (
                <li key={report.id} className="py-3">
                  <Link
                    href={`/reports/${report.id}`}
                    className="-mx-2 flex flex-wrap items-center gap-2 rounded-lg px-2 py-1 transition-all duration-150 hover:-translate-y-0.5 hover:bg-ivory-100/70"
                  >
                    <span className="font-medium text-ink-900">{report.client_name ?? "—"}</span>
                    <span className="text-sm text-ink-700">
                      {report.period_start} ~ {report.period_end}
                    </span>
                    <Badge variant={STATUS_VARIANT[report.status] ?? "neutral"}>
                      {m.reports.status[report.status as keyof typeof m.reports.status] ?? report.status}
                    </Badge>
                    <Badge variant="neutral">{p.aiDraftBadge}</Badge>
                    {report.rejected_reason ? (
                      <span className="text-xs text-danger-ink">
                        {p.rejectedReason}: {report.rejected_reason}
                      </span>                    ) : null}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

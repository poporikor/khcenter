import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireSession } from "@/lib/auth";
import { currentMonthKey } from "@/lib/billing-rules";
import { listClients } from "@/lib/data";
import { getRequestMessages } from "@/lib/i18n/server";
import { listReports } from "@/lib/reports";
import { GenerateReportForm } from "./report-forms";
import { generateReportDraftAction } from "./actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "리포트" };

const STATUS_VARIANT: Record<string, "neutral" | "success" | "warning" | "danger" | "info"> = {
  draft: "neutral",
  review: "warning",
  approved: "info",
  rejected: "danger",
  published: "success",
};

export default async function ReportsPage() {
  const session = await requireSession();
  const { messages: m } = await getRequestMessages();
  const p = m.reports.parent;
  const isGuardian = session.role === "guardian";
  const reports = await listReports(session);
  const clients = isGuardian ? [] : (await listClients(session)).items.map((c) => ({ id: c.id, name: c.name }));

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold text-ink-900">{p.title}</h1>
        <p className="text-sm text-ink-700">{p.desc}</p>
      </header>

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
                  <Link href={`/reports/${report.id}`} className="flex flex-wrap items-center gap-2 hover:underline">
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

import type { Metadata } from "next";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireSession } from "@/lib/auth";
import { getGrowthOverview, listGrowthReports } from "@/lib/growth";
import { formatMessage } from "@/lib/i18n";
import { getRequestMessages } from "@/lib/i18n/server";
import { generateGrowthReportAction } from "./actions";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { messages } = await getRequestMessages();
  return { title: messages.reports.growth.title };
}

const STATUS_VARIANT: Record<string, "neutral" | "success" | "warning" | "danger" | "info"> = {
  draft: "neutral",
  review: "warning",
  approved: "info",
  rejected: "danger",
  published: "success",
};

export default async function GrowthReportsPage() {
  const session = await requireSession();
  const { messages: m } = await getRequestMessages();
  const t = m.reports.growth;
  const p = m.reports.parent;
  const isGuardian = session.role === "guardian";
  const canManage = session.role === "owner" || session.role === "manager";

  const reports = await listGrowthReports(session);
  const overview = isGuardian ? [] : await getGrowthOverview(session);
  const dueClients = overview.filter((item) => item.due && !item.hasCurrentDraft);

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold text-ink-900">{t.title}</h1>
        <p className="text-sm text-ink-700">{t.desc}</p>
      </header>

      {canManage ? (
        <Card>
          <CardHeader>
            <CardTitle>{t.dueTitle}</CardTitle>
            <CardDescription>{t.dueDesc}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {dueClients.length === 0 ? (
              <p className="text-sm text-ink-700">{t.noDue}</p>
            ) : (
              <ul className="space-y-2">
                {dueClients.map((item) => (
                  <li key={item.clientId} className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-semibold text-ink-900">{item.clientName}</span>
                    <span className="tabular-nums text-ink-700">
                      {item.periodStart} ~ {item.periodEnd}
                    </span>
                    <Badge variant="warning">{formatMessage(t.d30, { date: item.d30 })}</Badge>
                  </li>
                ))}
              </ul>
            )}
            <form action={generateGrowthReportAction} className="flex flex-wrap items-end gap-3">
              <div className="space-y-1.5">
                <label htmlFor="growth_client" className="text-sm font-semibold text-ink-700">
                  {p.client}
                </label>
                <select
                  id="growth_client"
                  name="client_id"
                  required
                  className="min-h-11 rounded-lg border border-ivory-300 bg-white px-3 text-base"
                >
                  <option value="">{p.clientPlaceholder}</option>
                  {overview.map((item) => (
                    <option key={item.clientId} value={item.clientId}>
                      {item.clientName}
                    </option>
                  ))}
                </select>
              </div>
              <Button type="submit">{t.generate}</Button>
            </form>
            <p className="text-xs text-ink-700">{t.mockNotice}</p>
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

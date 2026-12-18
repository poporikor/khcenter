import { notFound } from "next/navigation";
import Link from "next/link";
import { reportTransitionAction } from "../actions";
import { PrintButton } from "@/app/(app)/notes/[appointmentId]/print/print-button";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { requireSession } from "@/lib/auth";
import { getRequestMessages } from "@/lib/i18n/server";
import { getReport } from "@/lib/reports";
import { normalizeGrowthPayload } from "@/lib/growth";

export const dynamic = "force-dynamic";

export default async function ReportDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requireSession();
  const { messages: m } = await getRequestMessages();
  const p = m.reports.parent;
  const report = await getReport(session, id);
  if (!report || (report.kind !== "parent_monthly" && report.kind !== "growth_6m")) notFound();
  const isGrowth = report.kind === "growth_6m";
  const normalized = normalizeGrowthPayload(report.payload, {
    clientName: report.client_name,
    periodStart: report.period_start,
    periodEnd: report.period_end,
  });
  const growth = isGrowth ? normalized : null;
  const sentences = normalized.sentences;

  const canDecide = (session.role === "owner" || session.role === "manager") && report.status !== "published";
  const canEditDraft =
    report.status === "draft" &&
    (session.role === "owner" || session.role === "manager" || session.role === "therapist");

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold text-ink-900">
          {normalized.clientName || report.client_name || "—"} · {isGrowth ? m.reports.growth.title : p.title}
        </h1>
        <p className="text-sm text-ink-700">
          {String(report.period_start)} ~ {String(report.period_end)} · {p.aiDraftBadge} ({report.model ?? "mock"}) ·{" "}
          {m.reports.status[report.status] ?? report.status}
        </p>
      </header>

      {report.status === "rejected" && report.rejected_reason ? (
        <p
          role="alert"
          className="rounded-lg border border-destructive/30 bg-danger-bg px-4 py-3 text-sm text-danger-ink"
        >
          {p.rejectedReason}: {report.rejected_reason}
        </p>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>{p.previewTitle}</CardTitle>
          <CardDescription>{p.previewDesc}</CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="space-y-2">
            {sentences.map((sentence, index) => (
              <li key={index} className="rounded-lg border border-ivory-300 bg-ivory-50 px-4 py-2.5 text-sm text-ink-900">
                {sentence}
              </li>
            ))}
            {sentences.length === 0 ? (
              <li className="text-sm text-ink-700">{m.reports.parent.empty}</li>
            ) : null}
          </ul>
          {!isGrowth ? (
            <p className="mt-4 text-xs text-ink-700">
              {p.sessionCount}: {report.payload?.sessionCount ?? 0} / {report.payload?.scheduledCount ?? 0}
            </p>
          ) : null}
          {isGrowth && growth ? (
            <>
              <p className="mt-4 text-xs tabular-nums text-ink-700">
                {m.reports.growth.sessionCount}: {growth.sessionCount} / {growth.scheduledCount}
              </p>
              {growth.goalSeries.length > 0 ? (
                <ul className="mt-2 space-y-1 text-sm tabular-nums text-ink-900">
                  {growth.goalSeries.map((series) => (
                    <li key={series.goalId}>
                      {series.goalId}: {series.points.map((point) => point.score).join(" → ")}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-sm text-ink-700">{m.reports.growth.noGoalData}</p>
              )}
              <div className="no-print mt-4 flex flex-col items-start gap-2">
                <Link
                  href={`/reports/growth/${report.id}/print`}
                  className="inline-flex min-h-11 items-center text-sm font-semibold text-sage-600 underline underline-offset-4"
                >
                  {m.reports.growth.printTitle}
                </Link>
                <PrintButton />
              </div>
            </>
          ) : null}
        </CardContent>
      </Card>

      {canEditDraft ? (
        <form action={reportTransitionAction} className="flex flex-wrap items-end gap-3">
          <input type="hidden" name="id" value={report.id} />
          <input type="hidden" name="action" value="submit" />
          <Button type="submit">{p.submitReview}</Button>
        </form>
      ) : null}

      {canDecide ? (
        <Card>
          <CardHeader>
            <CardTitle>{p.decisionTitle}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {report.status === "review" ? (
              <form action={reportTransitionAction} className="space-y-3">
                <input type="hidden" name="id" value={report.id} />
                <input type="hidden" name="action" value="reject" />
                <div className="space-y-1.5">
                  <Label htmlFor="rejected_reason">{p.rejectedReason}</Label>
                  <Input id="rejected_reason" name="rejected_reason" maxLength={500} required />
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button type="submit" variant="outline">
                    {p.reject}
                  </Button>
                </div>
              </form>
            ) : null}
            {report.status === "review" ? (
              <form action={reportTransitionAction}>
                <input type="hidden" name="id" value={report.id} />
                <input type="hidden" name="action" value="approve" />
                <Button type="submit">{p.approve}</Button>
              </form>
            ) : null}
            {report.status === "approved" ? (
              <form action={reportTransitionAction}>
                <input type="hidden" name="id" value={report.id} />
                <input type="hidden" name="action" value="publish" />
                <Button type="submit">{p.publish}</Button>
              </form>
            ) : null}
            <p className="text-xs text-ink-700">{p.publishNote}</p>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

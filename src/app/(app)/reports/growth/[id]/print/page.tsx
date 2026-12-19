import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PrintButton } from "@/app/(app)/notes/[appointmentId]/print/print-button";
import { requireSession } from "@/lib/auth";
import { getOrgDisplayInfo } from "@/lib/data";
import { getGrowthReport } from "@/lib/growth";
import { getRequestMessages } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { messages } = await getRequestMessages();
  return { title: messages.reports.growth.printTitle };
}

// [서식 11-1호] 6개월 성장 리포트 인쇄 — 실물 양식 좌표 정합은 미구현(Q), 1차는 기존 인쇄/PDF 패턴.
export default async function GrowthReportPrintPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireSession();
  const { id } = await params;
  const { messages: m } = await getRequestMessages();
  const t = m.reports.growth;
  const [detail, org] = await Promise.all([
    getGrowthReport(session, id),
    getOrgDisplayInfo(session),
  ]);
  if (!detail) notFound();
  const { row, payload } = detail;

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <Link
          href={`/reports/${id}`}
          className="inline-flex min-h-11 items-center text-sm font-semibold text-sage-600 underline underline-offset-4"
        >
          {t.back}
        </Link>
        <PrintButton />
      </div>

      <article
        aria-labelledby="growth-sheet-title"
        className="mx-auto max-w-3xl rounded-2xl border border-ivory-300 bg-white p-6 sm:p-10 print:max-w-none print:rounded-none print:border-0 print:p-0"
      >
        <p className="text-sm font-semibold text-sage-600">{org.orgName}</p>
        <h1 id="growth-sheet-title" className="mt-1 font-display text-2xl font-bold text-ink-900">
          {t.printTitle}
        </h1>

        <dl className="mt-6 grid grid-cols-[8rem_1fr] gap-y-2 border-y border-ivory-300 py-4 text-base">
          <dt className="font-semibold text-ink-700">{t.child}</dt>
          <dd>{payload.clientName || row.client_name}</dd>
          <dt className="font-semibold text-ink-700">{t.period}</dt>
          <dd className="tabular-nums">
            {row.period_start} ~ {row.period_end}
          </dd>
          <dt className="font-semibold text-ink-700">{t.sessionCount}</dt>
          <dd className="tabular-nums">
            {payload.sessionCount} / {payload.scheduledCount}
          </dd>
        </dl>

        <h2 className="mt-6 text-base font-semibold text-ink-900">{t.goalTrendTitle}</h2>
        <ul className="mt-2 space-y-1 text-base text-ink-900">
          {payload.goalSeries.map((series) => (
            <li key={series.goalId} className="tabular-nums">
              {series.goalId}: {series.points.map((point) => point.score).join(" → ")}
            </li>
          ))}
          {payload.goalSeries.length === 0 ? <li className="text-ink-700">{t.noGoalData}</li> : null}
        </ul>

        <h2 className="mt-6 text-base font-semibold text-ink-900">{t.summaryTitle}</h2>
        <ul className="mt-2 space-y-2">
          {payload.sentences.map((sentence, index) => (
            <li key={index} className="whitespace-pre-wrap text-base text-ink-900">
              · {sentence}
            </li>
          ))}
        </ul>

        <div className="mt-12 grid grid-cols-2 gap-8 break-inside-avoid text-sm text-ink-700">
          <div className="border-t border-ink-900 pt-2">{t.signatureCenter}</div>
          <div className="border-t border-ink-900 pt-2">{t.signatureGuardian}</div>
        </div>
      </article>
    </div>
  );
}

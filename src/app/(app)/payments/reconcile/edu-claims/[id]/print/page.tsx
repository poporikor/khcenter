import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PrintButton } from "@/app/(app)/notes/[appointmentId]/print/print-button";
import { requireManager } from "@/lib/auth";
import { formatWon } from "@/lib/billing-rules";
import { getEduClaimExportDetail } from "@/lib/expansion";
import { formatDateTime } from "@/lib/format";
import { formatMessage } from "@/lib/i18n";
import { getRequestMessages } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { messages } = await getRequestMessages();
  return { title: messages.eduClaimPrint.metaTitle };
}

export default async function EduClaimPrintPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requireManager();
  const { locale, messages: m } = await getRequestMessages();
  const t = m.eduClaimPrint;
  const { id } = await params;
  const detail = await getEduClaimExportDetail(session, id);
  if (!detail) notFound();

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <Link
          href={`/payments/reconcile?month=${detail.periodMonth}`}
          className="inline-flex min-h-11 items-center text-sm font-semibold text-sage-600 underline underline-offset-4"
        >
          {t.back}
        </Link>
        <PrintButton />
      </div>

      <article
        aria-labelledby="edu-claim-title"
        className="mx-auto max-w-3xl rounded-2xl border border-ivory-300 bg-white p-6 sm:p-10 print:max-w-none print:rounded-none print:border-0 print:p-0"
      >
        <header className="border-b-2 border-ink-900 pb-4">
          <p className="text-sm font-semibold text-sage-600">{detail.orgName}</p>
          <h1 id="edu-claim-title" className="mt-1 font-display text-2xl font-bold text-ink-900">
            {t.title}
          </h1>
          <p className="mt-1 text-sm text-ink-700">{t.subtitle}</p>
        </header>

        <dl className="mt-5 grid grid-cols-1 gap-x-6 gap-y-2 border border-ink-900/25 bg-ivory-100/60 p-4 text-sm sm:grid-cols-2 print:bg-white">
          <div className="grid grid-cols-[6.5rem_1fr] gap-2">
            <dt className="font-semibold text-ink-700">{t.orgName}</dt>
            <dd className="font-semibold text-ink-900">{detail.orgName}</dd>
          </div>
          <div className="grid grid-cols-[6.5rem_1fr] gap-2">
            <dt className="font-semibold text-ink-700">{t.regNo}</dt>
            <dd className="tabular-nums text-ink-900">
              {detail.providerRegNo || detail.businessRegNo || "—"}
            </dd>
          </div>
          <div className="grid grid-cols-[6.5rem_1fr] gap-2">
            <dt className="font-semibold text-ink-700">{t.officeCode}</dt>
            <dd className="font-mono font-semibold text-ink-900">{detail.officeCode}</dd>
          </div>
          <div className="grid grid-cols-[6.5rem_1fr] gap-2">
            <dt className="font-semibold text-ink-700">{t.periodMonth}</dt>
            <dd className="font-semibold tabular-nums text-ink-900">{detail.periodMonth}</dd>
          </div>
          <div className="grid grid-cols-[6.5rem_1fr] gap-2">
            <dt className="font-semibold text-ink-700">{t.createdAt}</dt>
            <dd className="tabular-nums text-ink-900">
              {formatDateTime(new Date(detail.createdAt), locale)}
            </dd>
          </div>
          <div className="grid grid-cols-[6.5rem_1fr] gap-2">
            <dt className="font-semibold text-ink-700">{t.summaryLabel}</dt>
            <dd className="font-semibold tabular-nums text-ink-900">
              {formatMessage(m.common.cases, { count: detail.itemCount })} ·{" "}
              {formatMessage(m.common.sessions, { count: detail.totalSessions })} ·{" "}
              {formatWon(detail.totalAmount, locale)}
            </dd>
          </div>
        </dl>

        <div className="mt-6 overflow-x-auto">
          <table className="w-full border-collapse border border-ink-900/30 text-sm">
            <thead>
              <tr className="bg-ivory-100 text-left text-ink-900">
                <th className="w-[4.5rem] min-w-[4.5rem] whitespace-nowrap border border-ink-900/25 px-3 py-2 text-center font-semibold">
                  {t.colNo}
                </th>
                <th className="border border-ink-900/25 px-3 py-2 font-semibold">{t.colClient}</th>
                <th className="w-28 min-w-28 whitespace-nowrap border border-ink-900/25 px-3 py-2 text-right font-semibold">
                  {t.colSessions}
                </th>
                <th className="w-36 min-w-36 whitespace-nowrap border border-ink-900/25 px-3 py-2 text-right font-semibold">
                  {t.colAmount}
                </th>
              </tr>
            </thead>
            <tbody>
              {detail.rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={4}
                    className="border border-ink-900/25 px-3 py-8 text-center text-ink-700"
                  >
                    {t.noRows}
                  </td>
                </tr>
              ) : (
                detail.rows.map((row, idx) => (
                  <tr key={`${row.clientName}-${idx}`} className="break-inside-avoid">
                    <td className="whitespace-nowrap border border-ink-900/25 px-3 py-2 text-center tabular-nums text-ink-700">
                      {idx + 1}
                    </td>
                    <td className="border border-ink-900/25 px-3 py-2 text-ink-900">
                      {row.clientName}
                    </td>
                    <td className="whitespace-nowrap border border-ink-900/25 px-3 py-2 text-right tabular-nums text-ink-900">
                      {row.sessions}
                    </td>
                    <td className="whitespace-nowrap border border-ink-900/25 px-3 py-2 text-right tabular-nums text-ink-900">
                      {formatWon(row.amount, locale)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            <tfoot>
              <tr className="bg-ivory-100 font-semibold text-ink-900">
                <td colSpan={2} className="border border-ink-900/25 px-3 py-2.5">
                  {t.totalRow} ({formatMessage(m.common.cases, { count: detail.itemCount })})
                </td>
                <td className="whitespace-nowrap border border-ink-900/25 px-3 py-2.5 text-right tabular-nums">
                  {detail.totalSessions}
                </td>
                <td className="whitespace-nowrap border border-ink-900/25 px-3 py-2.5 text-right tabular-nums">
                  {formatWon(detail.totalAmount, locale)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        <footer className="mt-10 break-inside-avoid space-y-6">
          {detail.address ? <p className="text-xs text-ink-700">{detail.address}</p> : null}
          <div className="grid grid-cols-2 gap-8 text-sm text-ink-700">
            <div className="border-t border-ink-900 pt-2">
              {t.authorConfirm} {t.stampSuffix}
            </div>
            <div className="border-t border-ink-900 pt-2">
              {t.ownerConfirm}
              {detail.representativeName ? ` (${detail.representativeName})` : ""} {t.stampSuffix}
            </div>
          </div>
        </footer>
      </article>
    </div>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { requireManager } from "@/lib/auth";
import { StatusMessage } from "@/components/status-message";
import { StepProcessBanner } from "@/components/step-process-banner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatWon } from "@/lib/billing-rules";
import { isMonthKey, currentMonthKey, shiftMonthKey } from "@/lib/billing-rules";
import { formatDateOnly } from "@/lib/format";
import { formatMessage } from "@/lib/i18n";
import { getRequestMessages } from "@/lib/i18n/server";
import { getReconcileView } from "@/lib/expansion";
import { todayIso } from "@/lib/validation";
import { exportEduClaim, ingestTxn, runReconcile } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const { messages } = await getRequestMessages();
  return { title: messages.reconcile.metaTitle };
}

const savedMessages = ["txn", "reconciled", "export"] as const;
const errorMessages = ["txn_error", "export_error"] as const;

const inputClass =
  "min-h-11 w-full rounded-xl border border-ivory-300 bg-white px-3 py-2 text-base text-ink-900 placeholder:text-ink-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500";

export default async function ReconcilePage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; saved?: string }>;
}) {
  const session = await requireManager();
  const { locale, messages: m } = await getRequestMessages();
  const params = await searchParams;
  const month = params.month && isMonthKey(params.month) ? params.month : currentMonthKey();
  const data = await getReconcileView(session, month);
  const saved = params.saved && savedMessages.includes(params.saved as (typeof savedMessages)[number]);
  const failed = params.saved && errorMessages.includes(params.saved as (typeof errorMessages)[number]);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-ink-900">{m.reconcile.title}</h1>
          <p className="mt-1 text-base text-ink-700">{m.reconcile.intro}</p>
        </div>
        <div className="grid grid-cols-3 gap-2">
          <Button asChild variant="outline" size="sm">
            <Link href={`/payments/reconcile?month=${shiftMonthKey(month, -1)}`}>{m.common.previous}</Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href={`/payments/reconcile?month=${currentMonthKey()}`}>{m.common.today}</Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href={`/payments/reconcile?month=${shiftMonthKey(month, 1)}`}>{m.common.next}</Link>
          </Button>
        </div>
      </div>

      {saved ? <StatusMessage tone="success">{m.reconcile.savedDone}</StatusMessage> : null}
      {failed ? <StatusMessage tone="error">{m.reconcile.savedError}</StatusMessage> : null}

      <StepProcessBanner
        ariaLabel={m.reconcile.process.ariaLabel}
        steps={[m.reconcile.process.step1, m.reconcile.process.step2, m.reconcile.process.step3]}
      />

      <p className="text-lg font-semibold text-ink-900">
        {formatMessage(m.reconcile.summary, { matched: data.matched, unmatched: data.unmatched })}
      </p>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>{m.reconcile.ingestTitle}</CardTitle>
            <CardDescription>{m.reconcile.ingestDescription}</CardDescription>
          </CardHeader>
          <CardContent>
            <form action={ingestTxn} className="grid gap-3">
              <input type="hidden" name="month" value={month} />
              <label className="grid gap-1 text-sm font-medium text-ink-700">
                {m.reconcile.fintechUseNum}
                <input name="fintech_use_num" required className={inputClass} placeholder="FU-2026-0001" />
              </label>
              <label className="grid gap-1 text-sm font-medium text-ink-700">
                {m.reconcile.accountNumber}
                <input name="account_number" required className={inputClass} placeholder="110-****-123456" />
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="grid gap-1 text-sm font-medium text-ink-700">
                  {m.reconcile.txnDate}
                  <input name="txn_date" type="date" required defaultValue={`${month}-01`} className={inputClass} />
                </label>
                <label className="grid gap-1 text-sm font-medium text-ink-700">
                  {m.reconcile.amount}
                  <input name="amount" type="number" min="1" required className={inputClass} />
                </label>
              </div>
              <label className="grid gap-1 text-sm font-medium text-ink-700">
                {m.reconcile.counterparty}
                <input name="counterparty" className={inputClass} />
              </label>
              <Button type="submit" className="justify-self-start">
                {m.reconcile.ingest}
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{m.reconcile.eduTitle}</CardTitle>
            <CardDescription>{m.reconcile.eduDescription}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <form action={exportEduClaim} className="flex flex-wrap items-end gap-3">
              <input type="hidden" name="month" value={month} />
              <label className="grid flex-1 gap-1 text-sm font-medium text-ink-700">
                {m.reconcile.officeCode}
                <input name="office_code" required className={inputClass} placeholder="edu_office" />
              </label>
              <Button type="submit">{m.reconcile.createExport}</Button>
            </form>

            <div id="edu-claim-print" className="rounded-xl border border-ivory-300 p-4">
              <p className="text-sm font-semibold text-ink-900">
                {m.reconcile.exportsTitle} · {month}
              </p>
              {data.exports.length === 0 ? (
                <p className="py-6 text-center text-base text-ink-700">{m.reconcile.noExports}</p>
              ) : (
                <ul className="mt-2 divide-y divide-ivory-200">
                  {data.exports.map((e) => (
                    <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                      <div>
                        <span className="font-medium text-ink-900">{e.officeCode}</span>
                        <span className="ml-2 text-sm tabular-nums text-ink-700">
                          {formatMessage(m.common.cases, { count: e.itemCount })} ·{" "}
                          {formatMessage(m.common.sessions, { count: e.totalSessions })} ·{" "}
                          {formatWon(e.totalAmount, locale)}
                        </span>
                      </div>
                      <Button asChild variant="outline" size="sm">
                        <Link href={`/payments/reconcile/edu-claims/${e.id}/print`}>
                          {m.reconcile.printClaim}
                        </Link>
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-3">
          <CardTitle>
            {m.reconcile.ingestTitle} — {month}
          </CardTitle>
          <form action={runReconcile}>
            <input type="hidden" name="month" value={month} />
            <Button type="submit" variant="outline" size="sm">
              {m.reconcile.reconcileNow}
            </Button>
          </form>
        </CardHeader>
        <CardContent>
          {data.txns.length === 0 ? (
            <p className="py-8 text-center text-base text-ink-700">{m.reconcile.noTxns}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-ivory-300 text-left text-ink-700">
                    <th className="py-2 pr-3 font-medium">{m.reconcile.colDate}</th>
                    <th className="py-2 pr-3 font-medium">{m.reconcile.colAccount}</th>
                    <th className="py-2 pr-3 font-medium">{m.reconcile.colAmount}</th>
                    <th className="py-2 pr-3 font-medium">{m.reconcile.colCounterparty}</th>
                    <th className="py-2 font-medium">{m.reconcile.colStatus}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ivory-200">
                  {data.txns.map((t) => (
                    <tr key={t.id}>
                      <td className="py-2 pr-3 tabular-nums">{formatDateOnly(t.txnDate, locale)}</td>
                      <td className="py-2 pr-3 font-mono tabular-nums">{t.accountMasked}</td>
                      <td className="py-2 pr-3 tabular-nums">{formatWon(t.amount, locale)}</td>
                      <td className="py-2 pr-3">{t.counterparty || "—"}</td>
                      <td className="py-2">
                        <Badge variant={t.status === "matched" ? "success" : "warning"}>
                          {t.status === "matched" ? m.reconcile.statusMatched : m.reconcile.statusUnmatched}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <p className="text-sm text-ink-700">
        <Link href="/payments" className="underline underline-offset-4">
          {m.reconcile.backToPayments}
        </Link>{" "}
        · {todayIso()}
      </p>
    </div>
  );
}

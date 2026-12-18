import type { Metadata } from "next";
import Link from "next/link";
import { requireManager } from "@/lib/auth";
import { StatusMessage } from "@/components/status-message";
import { NextStepBanner } from "@/components/step-process-banner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getPaymentOverview } from "@/lib/billing";
import {
  currentMonthKey,
  formatWon,
  isMonthKey,
  shiftMonthKey,
} from "@/lib/billing-rules";
import { formatDateOnly } from "@/lib/format";
import { formatMessage } from "@/lib/i18n";
import { getRequestMessages } from "@/lib/i18n/server";
import { todayIso } from "@/lib/validation";
import { addPayment } from "./actions";
import { PaymentForm } from "./payment-form";

export async function generateMetadata(): Promise<Metadata> {
  const { messages } = await getRequestMessages();
  return { title: messages.payments.metaTitle };
}

function SummaryCard({
  label,
  value,
  hint,
  tone = "sage",
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: "sage" | "info" | "warning";
}) {
  const toneClass = {
    sage: "bg-sage-50",
    info: "bg-info-bg",
    warning: "bg-warning-bg",
  }[tone];
  return (
    <div className={`rounded-xl border border-ivory-300 ${toneClass} p-4`}>
      <p className="text-sm font-medium text-ink-700">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums text-ink-900">{value}</p>
      {hint ? <p className="mt-1 text-xs text-ink-700">{hint}</p> : null}
    </div>
  );
}

export default async function PaymentsPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; saved?: string }>;
}) {
  const session = await requireManager();
  const { locale, messages: m } = await getRequestMessages();
  const params = await searchParams;
  const month = params.month && isMonthKey(params.month) ? params.month : currentMonthKey();
  const data = await getPaymentOverview(session, month);
  const savedMessages: Record<string, string> = {
    payment: m.payments.savedPayment,
    retro:
      "수납을 저장했습니다. AG-07 소급결제가 감지되어 사후 서류 케이스가 생성되었습니다 — 당일 내에 [감사 > 가드·소급결제]에서 사유서와 제공기록지 연결을 완료해 주세요.",
  };
  const message = params.saved ? savedMessages[params.saved] : undefined;
  const unpaidRows = data.summary.rows.filter((row) => row.unpaid > 0);
  const [year, monthNumber] = month.split("-");
  const monthText = formatMessage(m.common.monthLabel, { year, month: monthNumber });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-ink-900">{m.payments.title}</h1>
          <p className="mt-1 text-base text-ink-700">{m.payments.intro}</p>
        </div>
        <div className="grid grid-cols-3 gap-2">
          <Button asChild variant="outline" size="sm">
            <Link href={`/payments?month=${shiftMonthKey(month, -1)}`}>
              {m.payments.previous}
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href={`/payments?month=${currentMonthKey()}`}>{m.payments.thisMonth}</Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href={`/payments?month=${shiftMonthKey(month, 1)}`}>{m.payments.next}</Link>
          </Button>
        </div>
      </div>

      {message ? <StatusMessage tone="success">{message}</StatusMessage> : null}

      <NextStepBanner
        badge={m.common.nextStep}
        title={m.payments.nextStepTitle}
        description={m.payments.nextStepDesc}
        actions={[
          {
            label: m.payments.nextStepAction,
            href: `/payments/reconcile?month=${month}`,
            variant: "default",
          },
        ]}
      />

      <p className="text-lg font-semibold text-ink-900">{monthText}</p>

      <div className="grid gap-3 sm:grid-cols-3">
        <SummaryCard
          label={m.payments.expected}
          value={formatWon(data.summary.totalExpected, locale)}
          hint={m.payments.expectedHint}
          tone="info"
        />
        <SummaryCard label={m.payments.paid} value={formatWon(data.summary.totalPaid, locale)} />
        <SummaryCard
          label={m.payments.unpaid}
          value={formatWon(data.summary.totalUnpaid, locale)}
          hint={formatMessage(m.payments.unpaidCount, { count: unpaidRows.length })}
          tone={data.summary.totalUnpaid > 0 ? "warning" : "sage"}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{m.payments.entryTitle}</CardTitle>
          <CardDescription>{m.payments.entryDescription}</CardDescription>
        </CardHeader>
        <CardContent>
          <PaymentForm
            action={addPayment}
            clients={data.clients}
            appointments={data.appointments}
            month={month}
            today={todayIso()}
          />
        </CardContent>
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>{m.payments.unpaidTitle}</CardTitle>
            <CardDescription>{m.payments.unpaidDescription}</CardDescription>
          </CardHeader>
          <CardContent>
            {unpaidRows.length === 0 ? (
              <p className="py-8 text-center text-base text-ink-700">{m.payments.noUnpaid}</p>
            ) : (
              <ul className="divide-y divide-ivory-200">
                {unpaidRows.map((row) => (
                  <li key={row.clientId} className="flex items-center justify-between gap-3 py-3">
                    <div>
                      <Link
                        href={`/clients/${row.clientId}/voucher`}
                        className="font-semibold text-ink-900 underline-offset-4 hover:underline"
                      >
                        {row.clientName}
                      </Link>
                      <p className="text-sm tabular-nums text-ink-700">
                        {formatMessage(m.payments.expectedPaid, {
                          expected: formatWon(row.expected, locale),
                          paid: formatWon(row.paid, locale),
                        })}
                      </p>
                    </div>
                    <Badge variant="warning" className="shrink-0">
                      {formatWon(row.unpaid, locale)}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{m.payments.paymentsTitle}</CardTitle>
            <CardDescription>
              {formatMessage(m.payments.paymentsDescription, { month: monthText })}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {data.payments.length === 0 ? (
              <p className="py-8 text-center text-base text-ink-700">{m.payments.noPayments}</p>
            ) : (
              <ul className="divide-y divide-ivory-200">
                {data.payments.map((payment) => (
                  <li key={payment.id} className="py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-ink-900">{payment.clientName}</span>
                      <span className="font-semibold tabular-nums text-ink-900">
                        {formatWon(payment.amount, locale)}
                      </span>
                    </div>
                    <p className="text-sm text-ink-700">
                      {payment.category === "private" ? m.payments.private : m.payments.copay}
                      {payment.serviceName ? ` · ${payment.serviceName}` : ""} · {formatDateOnly(payment.paidOn, locale)}
                      {payment.memo ? ` · ${payment.memo}` : ""}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <p className="text-sm text-ink-700">{m.payments.m2Note}</p>
    </div>
  );
}

import Link from "next/link";
import { requireManager } from "@/lib/auth";
import { StatusMessage } from "@/components/status-message";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getPaymentOverview } from "@/lib/billing";
import {
  currentMonthKey,
  formatWon,
  isMonthKey,
  monthLabel,
  shiftMonthKey,
} from "@/lib/billing-rules";
import { todayIso } from "@/lib/validation";
import { addPayment } from "./actions";
import { PaymentForm } from "./payment-form";

export const metadata = { title: "수납" };

const SAVED_MESSAGE: Record<string, string> = {
  payment: "수납을 저장했습니다.",
};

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
  const params = await searchParams;
  const month = params.month && isMonthKey(params.month) ? params.month : currentMonthKey();
  const data = await getPaymentOverview(session, month);
  const message = params.saved ? SAVED_MESSAGE[params.saved] : undefined;
  const unpaidRows = data.summary.rows.filter((row) => row.unpaid > 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-ink-900">수납</h1>
          <p className="mt-1 text-base text-ink-700">
            자비·본인부담 결제를 회기·월 단위로 입력하고 간이 미수금을 확인합니다.
          </p>
        </div>
        <div className="grid grid-cols-3 gap-2">
          <Button asChild variant="outline" size="sm">
            <Link href={`/payments?month=${shiftMonthKey(month, -1)}`}>이전</Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href={`/payments?month=${currentMonthKey()}`}>이번 달</Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href={`/payments?month=${shiftMonthKey(month, 1)}`}>다음</Link>
          </Button>
        </div>
      </div>

      {message ? <StatusMessage tone="success">{message}</StatusMessage> : null}

      <p className="text-lg font-semibold text-ink-900">{monthLabel(month)}</p>

      <div className="grid gap-3 sm:grid-cols-3">
        <SummaryCard
          label="이번 달 예상 수입(간이)"
          value={formatWon(data.summary.totalExpected)}
          hint="완료·예정 회기 × 단가·본인부담"
          tone="info"
        />
        <SummaryCard label="수납" value={formatWon(data.summary.totalPaid)} />
        <SummaryCard
          label="미수금"
          value={formatWon(data.summary.totalUnpaid)}
          hint={`미수 ${unpaidRows.length}명`}
          tone={data.summary.totalUnpaid > 0 ? "warning" : "sage"}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>수납 입력</CardTitle>
          <CardDescription>
            회기를 고르면 그 회기의 사업으로 귀속됩니다. 회기를 비우면 월 단위 수납입니다.
          </CardDescription>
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
            <CardTitle>미수금</CardTitle>
            <CardDescription>완료·예정 회기 예상액에서 수납액을 뺀 간이 값입니다.</CardDescription>
          </CardHeader>
          <CardContent>
            {unpaidRows.length === 0 ? (
              <p className="py-8 text-center text-base text-ink-700">미수금이 없습니다.</p>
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
                        예상 {formatWon(row.expected)} · 수납 {formatWon(row.paid)}
                      </p>
                    </div>
                    <Badge variant="warning" className="shrink-0">
                      {formatWon(row.unpaid)}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>수납 내역</CardTitle>
            <CardDescription>{monthLabel(month)}에 입력한 수납입니다.</CardDescription>
          </CardHeader>
          <CardContent>
            {data.payments.length === 0 ? (
              <p className="py-8 text-center text-base text-ink-700">수납 내역이 없습니다.</p>
            ) : (
              <ul className="divide-y divide-ivory-200">
                {data.payments.map((payment) => (
                  <li key={payment.id} className="py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-ink-900">{payment.clientName}</span>
                      <span className="font-semibold tabular-nums text-ink-900">
                        {formatWon(payment.amount)}
                      </span>
                    </div>
                    <p className="text-sm text-ink-700">
                      {payment.category === "private" ? "자비" : "본인부담"}
                      {payment.serviceName ? ` · ${payment.serviceName}` : ""} · {payment.paidOn}
                      {payment.memo ? ` · ${payment.memo}` : ""}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <p className="text-sm text-ink-700">
        이상 결제 감지·3중 대사·급여·명세서는 다음 단계(M2)입니다. 지금은 입력과 간이 집계만
        합니다.
      </p>
    </div>
  );
}

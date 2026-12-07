import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ServiceBadge } from "@/components/service-badge";
import { StatusMessage } from "@/components/status-message";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireSession } from "@/lib/auth";
import { formatWon } from "@/lib/billing-rules";
import { formatDateOnly, formatDateWithYear } from "@/lib/format";
import { formatMessage } from "@/lib/i18n";
import { getRequestMessages } from "@/lib/i18n/server";
import { getClientVoucherData } from "@/lib/voucher";
import { canManageClients, todayIso } from "@/lib/validation";
import { createVoucherAccount, deductVoucher } from "./actions";
import { DeductForm, VoucherAccountForm } from "./voucher-forms";

export async function generateMetadata(): Promise<Metadata> {
  const { messages } = await getRequestMessages();
  return { title: messages.voucher.metaTitle };
}

export default async function ClientVoucherPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string }>;
}) {
  const session = await requireSession();
  const { locale, messages: m } = await getRequestMessages();
  const { id } = await params;
  const { saved } = await searchParams;
  const data = await getClientVoucherData(session, id);
  if (!data) notFound();

  const canManage = canManageClients(session.role);
  const today = todayIso();
  const yearStart = `${today.slice(0, 4)}-01-01`;
  const yearEnd = `${today.slice(0, 4)}-12-31`;
  const savedMessages: Record<string, string> = {
    opened: m.voucher.savedOpened,
    deducted: m.voucher.savedDeducted,
  };
  const message = saved ? savedMessages[saved] : undefined;

  return (
    <div className="space-y-6">
      <div>
        <Link
          href={`/clients/${id}`}
          className="inline-flex min-h-11 items-center text-sm font-semibold text-sage-600 underline underline-offset-4"
        >
          {formatMessage(m.voucher.back, { name: data.clientName })}
        </Link>
        <h1 className="mt-2 font-display text-3xl font-bold text-ink-900">{m.voucher.title}</h1>
        <p className="mt-1 text-base text-ink-700">{m.voucher.intro}</p>
      </div>

      {message ? <StatusMessage tone="success">{message}</StatusMessage> : null}

      {data.accounts.length === 0 && data.candidates.length === 0 ? (
        <Card>
          <CardContent className="p-6">
            <p className="text-base text-ink-700">{m.voucher.noServices}</p>
            {canManage ? (
              <Button asChild className="mt-4">
                <Link href={`/clients/${id}/edit`}>{m.voucher.registerService}</Link>
              </Button>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      <div className="space-y-5">
        {data.accounts.map((account) => (
          <Card key={account.id}>
            <CardHeader>
              <div className="flex flex-wrap items-center gap-2">
                <ServiceBadge badgeKey={account.badgeKey}>{account.serviceName}</ServiceBadge>
                <Badge variant="neutral">{account.gradeLabel}</Badge>
                {account.expiryState !== "ok" ? (
                  <Badge variant={account.expiryState === "expired" ? "danger" : "warning"}>
                    {account.expiryState === "expired" ? m.voucher.expired : m.voucher.expiring}
                  </Badge>
                ) : null}
              </div>
              <CardTitle className="text-xl">
                {formatMessage(m.voucher.remaining, { remaining: account.remainingSessions })}
                <span className="ml-2 text-base font-normal text-ink-700">
                  {formatMessage(m.voucher.monthlyLimit, { limit: account.monthlyLimit })}
                </span>
              </CardTitle>
              <CardDescription>
                {formatMessage(m.voucher.support, {
                  incomeBasis: account.incomeBasis,
                  government: formatWon(account.governmentSupport, locale),
                  selfPay: formatWon(account.selfPay, locale),
                })}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <dl className="grid gap-3 text-base sm:grid-cols-3">
                <div>
                  <dt className="text-sm text-ink-700">{m.voucher.period}</dt>
                  <dd className="font-medium tabular-nums text-ink-900">
                    {formatDateOnly(account.periodStart, locale)} ~ {formatDateOnly(account.periodEnd, locale)}
                  </dd>
                </div>
                <div>
                  <dt className="text-sm text-ink-700">{m.voucher.expiresOn}</dt>
                  <dd className="font-medium tabular-nums text-ink-900">{formatDateOnly(account.expiresOn, locale)}</dd>
                </div>
                <div>
                  <dt className="text-sm text-ink-700">{m.voucher.termLimit}</dt>
                  <dd className="font-medium tabular-nums text-ink-900">
                    {account.termLimit === null
                      ? m.common.limitNone
                      : formatMessage(m.common.times, { count: account.termLimit })}
                  </dd>
                </div>
              </dl>

              {canManage ? (
                <DeductForm
                  action={deductVoucher.bind(null, id, account.id)}
                  accountId={account.id}
                />
              ) : null}

              {account.history.length > 0 ? (
                <details>
                  <summary className="min-h-11 cursor-pointer py-2 text-base font-semibold text-ink-900">
                    {formatMessage(m.voucher.history, { count: account.history.length })}
                  </summary>
                  <ul className="mt-2 divide-y divide-ivory-200 text-base">
                    {account.history.map((entry) => (
                      <li key={entry.id} className="py-2 text-ink-700">
                        <span className="font-medium text-ink-900">{entry.summary}</span>
                        <span className="text-sm">
                          {" "}
                          · {entry.actorName} · {formatDateWithYear(entry.createdAt, locale)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </details>
              ) : null}
            </CardContent>
          </Card>
        ))}
      </div>

      {data.candidates.length > 0 ? (
        <div className="space-y-5">
          <h2 className="font-display text-2xl font-bold text-ink-900">
            {m.voucher.registerTitle}
          </h2>
          {data.candidates.map((candidate) => (
            <Card key={candidate.registrationId}>
              <CardHeader>
                <ServiceBadge badgeKey={candidate.badgeKey} className="self-start">
                  {candidate.serviceName}
                </ServiceBadge>
                <CardDescription>{m.voucher.candidateDescription}</CardDescription>
              </CardHeader>
              <CardContent>
                {candidate.grades.length === 0 ? (
                  <p className="text-base text-ink-700">{m.voucher.noGrades}</p>
                ) : canManage ? (
                  <VoucherAccountForm
                    action={createVoucherAccount.bind(null, id)}
                    candidate={candidate}
                    yearStart={yearStart}
                    yearEnd={yearEnd}
                  />
                ) : (
                  <p className="text-base text-ink-700">{m.voucher.managerOnly}</p>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      ) : null}
    </div>
  );
}

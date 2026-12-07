import Link from "next/link";
import { notFound } from "next/navigation";
import { ServiceBadge } from "@/components/service-badge";
import { StatusMessage } from "@/components/status-message";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireSession } from "@/lib/auth";
import { formatWon } from "@/lib/billing-rules";
import { formatDateWithYear } from "@/lib/format";
import { getClientVoucherData } from "@/lib/voucher";
import { canManageClients, todayIso } from "@/lib/validation";
import { createVoucherAccount, deductVoucher } from "./actions";
import { DeductForm, VoucherAccountForm } from "./voucher-forms";

export const metadata = { title: "바우처 잔여" };

const SAVED_MESSAGE: Record<string, string> = {
  opened: "바우처 잔여를 등록했습니다.",
  deducted: "잔여를 차감하고 감사로그에 남겼습니다.",
};

export default async function ClientVoucherPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string }>;
}) {
  const session = await requireSession();
  const { id } = await params;
  const { saved } = await searchParams;
  const data = await getClientVoucherData(session, id);
  if (!data) notFound();

  const canManage = canManageClients(session.role);
  const today = todayIso();
  const yearStart = `${today.slice(0, 4)}-01-01`;
  const yearEnd = `${today.slice(0, 4)}-12-31`;
  const message = saved ? SAVED_MESSAGE[saved] : undefined;

  return (
    <div className="space-y-6">
      <div>
        <Link
          href={`/clients/${id}`}
          className="inline-flex min-h-11 items-center text-sm font-semibold text-sage-600 underline underline-offset-4"
        >
          {data.clientName} 상세
        </Link>
        <h1 className="mt-2 font-display text-3xl font-bold text-ink-900">바우처 잔여</h1>
        <p className="mt-1 text-base text-ink-700">
          사업별 등급·이용 기간·월 한도·잔여를 수기로 관리합니다. 잔여 부족과 소멸 예정을
          홈에서도 보여 줍니다.
        </p>
      </div>

      {message ? <StatusMessage tone="success">{message}</StatusMessage> : null}

      {data.accounts.length === 0 && data.candidates.length === 0 ? (
        <Card>
          <CardContent className="p-6">
            <p className="text-base text-ink-700">
              이용 중인 사업이 없습니다. 먼저 아동 상세에서 사업을 등록해 주세요.
            </p>
            {canManage ? (
              <Button asChild className="mt-4">
                <Link href={`/clients/${id}/edit`}>사업 등록</Link>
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
                    {account.expiryState === "expired" ? "소멸" : "소멸 임박"}
                  </Badge>
                ) : null}
              </div>
              <CardTitle className="text-xl">
                잔여 {account.remainingSessions}회
                <span className="ml-2 text-base font-normal text-ink-700">
                  / 월 한도 {account.monthlyLimit}회
                </span>
              </CardTitle>
              <CardDescription>
                {account.incomeBasis} · 정부지원 {formatWon(account.governmentSupport)} · 본인부담{" "}
                {formatWon(account.selfPay)}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <dl className="grid gap-3 text-base sm:grid-cols-3">
                <div>
                  <dt className="text-sm text-ink-700">이용 기간</dt>
                  <dd className="font-medium tabular-nums text-ink-900">
                    {account.periodStart} ~ {account.periodEnd}
                  </dd>
                </div>
                <div>
                  <dt className="text-sm text-ink-700">소멸일</dt>
                  <dd className="font-medium tabular-nums text-ink-900">{account.expiresOn}</dd>
                </div>
                <div>
                  <dt className="text-sm text-ink-700">학기 한도</dt>
                  <dd className="font-medium tabular-nums text-ink-900">
                    {account.termLimit === null ? "제한 없음" : `${account.termLimit}회`}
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
                    최근 변경 {account.history.length}건
                  </summary>
                  <ul className="mt-2 divide-y divide-ivory-200 text-base">
                    {account.history.map((entry) => (
                      <li key={entry.id} className="py-2 text-ink-700">
                        <span className="font-medium text-ink-900">{entry.summary}</span>
                        <span className="text-sm">
                          {" "}
                          · {entry.actorName} · {formatDateWithYear(entry.createdAt)}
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
          <h2 className="font-display text-2xl font-bold text-ink-900">잔여 등록</h2>
          {data.candidates.map((candidate) => (
            <Card key={candidate.registrationId}>
              <CardHeader>
                <ServiceBadge badgeKey={candidate.badgeKey} className="self-start">
                  {candidate.serviceName}
                </ServiceBadge>
                <CardDescription>
                  등록된 사업입니다. 등급을 고르고 이용 기간·한도·잔여를 입력해 주세요.
                </CardDescription>
              </CardHeader>
              <CardContent>
                {candidate.grades.length === 0 ? (
                  <p className="text-base text-ink-700">
                    이 사업에는 등록된 등급표가 없습니다. 사업 프로필에서 등급표를 먼저
                    저장해 주세요.
                  </p>
                ) : canManage ? (
                  <VoucherAccountForm
                    action={createVoucherAccount.bind(null, id)}
                    candidate={candidate}
                    yearStart={yearStart}
                    yearEnd={yearEnd}
                  />
                ) : (
                  <p className="text-base text-ink-700">원장·실장만 잔여를 등록할 수 있습니다.</p>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      ) : null}
    </div>
  );
}

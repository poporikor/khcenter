import type { Metadata } from "next";
import Link from "next/link";
import { StatusMessage } from "@/components/status-message";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireManager } from "@/lib/auth";
import { formatWon } from "@/lib/billing-rules";
import { formatDateOnly } from "@/lib/format";
import { getRequestMessages } from "@/lib/i18n/server";
import { getPayrollSettingsData } from "@/lib/payroll";
import type { PayMode } from "@/lib/payroll-rules";
import { todayIso } from "@/lib/validation";
import { savePayrollPolicy, saveStaffPayrollProfile } from "../actions";
import { PayrollPolicyForm, StaffPayrollProfileForm } from "./policy-forms";

export const metadata: Metadata = { title: "급여 기준 설정" };

const PAY_MODE_LABEL: Record<PayMode, string> = {
  per_session: "회기당 단가제",
  revenue_share: "매출 배분제",
  hourly: "시급제",
  mixed: "혼합제",
};

export default async function PayrollSettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string }>;
}) {
  const session = await requireManager();
  const { locale } = await getRequestMessages();
  const params = await searchParams;
  const data = await getPayrollSettingsData(session);
  const current = data.currentPolicy;
  const today = todayIso();

  const savedNotice =
    params.saved === "policy"
      ? "새 적용일 급여 정책 버전을 저장했습니다. 과거 마감분에는 영향을 주지 않습니다."
      : params.saved === "staff"
        ? "치료사 개별 급여 기준 버전을 추가했습니다."
        : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-ink-700">센터 관리자 급여 기준</p>
          <h1 className="font-display text-3xl font-bold text-ink-900">급여 기준 설정</h1>
          <p className="mt-1 text-base text-ink-700">
            급여 방식(4종)·단가/배분율·당일취소·일지 승인 조건·마감/지급일·대기/휴게 차감·커스텀 항목을 적용일 버전으로 관리합니다.
          </p>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link href="/payroll">급여 정산으로 돌아가기</Link>
        </Button>
      </div>

      {savedNotice ? <StatusMessage tone="success">{savedNotice}</StatusMessage> : null}

      <div className="rounded-xl border border-warning-ink/25 bg-warning-bg px-4 py-3 text-sm text-warning-ink">
        <strong>안내:</strong> 초기 값은 임시 기본값 프리셋(회기당 단가제 / 센터50:치료사50 / 당일취소 50% / 일지 승인 OFF·경고만 / 매월 말일 마감→익월 10일 지급)입니다. 세금·4대보험·원천징수·퇴직금은 범위 밖이며 외부 세무·회계 처리 대상입니다.
      </div>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="default">현재 적용 v{current.version}</Badge>
            <span className="text-sm tabular-nums text-ink-700">
              적용일 {formatDateOnly(current.effectiveFrom, locale)}
            </span>
          </div>
          <CardTitle>현재 적용 중인 센터 급여 기준</CardTitle>
          <CardDescription>{current.note || "적용일 기준 최신 정책입니다."}</CardDescription>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-ivory-200 bg-sage-25 p-3">
              <dt className="text-xs text-ink-700">급여 방식</dt>
              <dd className="mt-0.5 text-base font-semibold text-ink-900">
                {PAY_MODE_LABEL[current.payMode]}
              </dd>
            </div>
            <div className="rounded-lg border border-ivory-200 bg-sage-25 p-3">
              <dt className="text-xs text-ink-700">단가 / 배분율</dt>
              <dd className="mt-0.5 text-base font-semibold tabular-nums text-ink-900">
                {formatWon(current.defaultSessionUnitAmount, locale)} · {current.centerSharePercent}:{current.therapistSharePercent}
              </dd>
            </div>
            <div className="rounded-lg border border-ivory-200 bg-sage-25 p-3">
              <dt className="text-xs text-ink-700">당일취소 · 노쇼</dt>
              <dd className="mt-0.5 text-base font-semibold tabular-nums text-ink-900">
                {current.sameDayCancelCutoffTime} 이후 · 취소 {current.cancelPayRate}% / 노쇼 {current.noShowPayRate}%
              </dd>
            </div>
            <div className="rounded-lg border border-ivory-200 bg-sage-25 p-3">
              <dt className="text-xs text-ink-700">일지 승인 · 마감/지급일</dt>
              <dd className="mt-0.5 text-base font-semibold tabular-nums text-ink-900">
                일지 {current.requireNoteApproval ? "ON(필수)" : "OFF(경고만)"} ·{" "}
                {current.closingDay === 0 ? "말일" : `${current.closingDay}일`} 마감→
                {current.paydayMonthOffset === 1 ? "익월" : "당월"} {current.paydayDay}일
              </dd>
            </div>
          </dl>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>새 정책 버전 등록 (값 · 적용일 수정)</CardTitle>
          <CardDescription>
            과거 정책은 수정·삭제되지 않으며, 지정한 적용일부터 새 기준이 적용됩니다.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <PayrollPolicyForm
            action={savePayrollPolicy}
            policy={current}
            serviceTypes={data.serviceTypes}
            today={today}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>치료사별 개별 급여 기준 (오버라이드)</CardTitle>
          <CardDescription>
            치료사마다 급여 방식·단가·배분율·시급·고정급이 다를 때 적용일 버전으로 추가합니다.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <StaffPayrollProfileForm
            action={saveStaffPayrollProfile}
            staffMembers={data.staffMembers}
            today={today}
          />

          {data.staffProfiles.length > 0 ? (
            <div className="overflow-x-auto rounded-lg border border-ivory-200">
              <table className="w-full min-w-[38rem] text-left text-sm">
                <thead className="bg-sage-50 text-ink-700">
                  <tr>
                    <th className="px-3 py-2 font-semibold">치료사</th>
                    <th className="px-3 py-2 font-semibold">버전 · 적용일</th>
                    <th className="px-3 py-2 font-semibold">방식</th>
                    <th className="px-3 py-2 font-semibold">단가 / 배분 / 시급 / 고정급</th>
                    <th className="px-3 py-2 font-semibold">메모</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ivory-200">
                  {data.staffProfiles.map((profile) => (
                    <tr key={profile.id}>
                      <td className="px-3 py-2 font-medium text-ink-900">{profile.staffName}</td>
                      <td className="px-3 py-2 tabular-nums text-ink-700">
                        v{profile.version} · {formatDateOnly(profile.effectiveFrom, locale)}
                      </td>
                      <td className="px-3 py-2 text-ink-900">
                        {profile.payMode ? PAY_MODE_LABEL[profile.payMode] : "센터 기본"}
                      </td>
                      <td className="px-3 py-2 tabular-nums text-ink-700">
                        {profile.sessionUnitAmount !== null
                          ? `단가 ${formatWon(profile.sessionUnitAmount, locale)} `
                          : ""}
                        {profile.therapistSharePercent !== null
                          ? `배분 ${profile.centerSharePercent}:${profile.therapistSharePercent} `
                          : ""}
                        {profile.hourlyRate !== null
                          ? `시급 ${formatWon(profile.hourlyRate, locale)} `
                          : ""}
                        {profile.baseMonthlySalary !== null
                          ? `고정 ${formatWon(profile.baseMonthlySalary, locale)}`
                          : ""}
                      </td>
                      <td className="px-3 py-2 text-ink-700">{profile.note || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-sm text-ink-700">등록된 치료사 개별 기준이 없습니다.</p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>센터 급여 정책 버전 이력 (불변)</CardTitle>
          <CardDescription>총 {data.policies.length}개 버전이 기록되어 있습니다.</CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="divide-y divide-ivory-200 text-sm">
            {data.policies.map((ver) => (
              <li key={ver.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div>
                  <span className="font-semibold tabular-nums text-ink-900">
                    v{ver.version} ({formatDateOnly(ver.effectiveFrom, locale)}~)
                  </span>{" "}
                  <Badge variant="neutral">{PAY_MODE_LABEL[ver.payMode]}</Badge>
                  <p className="mt-0.5 text-ink-700">
                    단가 {formatWon(ver.defaultSessionUnitAmount, locale)} · 배분 {ver.centerSharePercent}:{ver.therapistSharePercent} · 당일취소({ver.sameDayCancelCutoffTime}) {ver.cancelPayRate}% · 노쇼 {ver.noShowPayRate}% · 일지 {ver.requireNoteApproval ? "필수" : "경고만"} · 대기 {ver.waitingDeductionMinutes}분 / 휴게 {ver.breakDeductionMinutes}분 · 커스텀 {ver.customItems.length}건
                  </p>
                </div>
                <span className="text-xs text-ink-700">{ver.note || "—"}</span>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}

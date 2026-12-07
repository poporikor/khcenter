import { requireManager } from "@/lib/auth";
import { ServiceBadge } from "@/components/service-badge";
import { StatusMessage } from "@/components/status-message";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatWon } from "@/lib/billing-rules";
import { BILLING_CYCLE_LABEL } from "@/lib/services";
import { listServiceProfiles } from "@/lib/service-profiles";
import { SERVICE_CATEGORY_LABEL } from "@/lib/service-profile-rules";
import { todayIso } from "@/lib/validation";
import { createServiceType, saveServiceProfile } from "./actions";
import { NewServiceForm } from "./new-service-form";
import { ServiceProfileForm } from "./service-profile-form";

export const metadata = { title: "사업 프로필" };

const SAVED_MESSAGE: Record<string, string> = {
  created: "사업을 추가했습니다. 새 버전으로 세부 값을 조정해 주세요.",
  profile: "새 버전으로 저장했습니다. 과거 회기와 정산은 이전 버전을 그대로 씁니다.",
};

function limitLabel(value: number | null) {
  return value === null ? "제한 없음" : `${value}회`;
}

export default async function ServicesPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string }>;
}) {
  const session = await requireManager();
  const params = await searchParams;
  const profiles = await listServiceProfiles(session);
  const today = todayIso();
  const message = params.saved ? SAVED_MESSAGE[params.saved] : undefined;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-bold text-ink-900">사업 프로필</h1>
        <p className="mt-1 text-base text-ink-700">
          단가·등급표·한도·서식·기록 항목을 사업별로 관리합니다. 변경은 적용일이 있는
          새 버전으로만 저장되고, 지난 회기와 정산은 이전 버전을 그대로 씁니다.
        </p>
      </div>

      {message ? <StatusMessage tone="success">{message}</StatusMessage> : null}

      <Card>
        <CardHeader>
          <CardTitle>사업 추가·복제</CardTitle>
          <CardDescription>
            기본 6종 외에 센터 사업을 추가하거나 기존 사업 값을 복제해 새 사업을 만들 수
            있습니다.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <NewServiceForm action={createServiceType} profiles={profiles} />
        </CardContent>
      </Card>

      <div className="space-y-5">
        {profiles.map((profile) => {
          const current = profile.current ?? profile.versions[0] ?? null;
          return (
            <Card key={profile.serviceType.id}>
              <CardHeader>
                <div className="flex flex-wrap items-center gap-2">
                  <ServiceBadge badgeKey={profile.serviceType.badgeKey}>
                    {profile.serviceType.name}
                  </ServiceBadge>
                  <span className="text-sm text-ink-700">
                    {SERVICE_CATEGORY_LABEL[profile.serviceType.category] ??
                      profile.serviceType.category}
                  </span>
                  {current ? (
                    <span className="text-sm tabular-nums text-ink-700">
                      현재 v{current.version} · {current.effectiveFrom} 적용
                    </span>
                  ) : (
                    <span className="text-sm font-semibold text-warning-ink">적용 전</span>
                  )}
                </div>
                <CardTitle className="text-xl">{profile.serviceType.name}</CardTitle>
                <CardDescription>
                  청구 묶음 {BILLING_CYCLE_LABEL[current?.billingCycle ?? profile.serviceType.billingCycle]}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-5">
                <dl className="grid gap-3 text-base sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <dt className="text-sm text-ink-700">회기 단가</dt>
                    <dd className="font-semibold tabular-nums text-ink-900">
                      {current ? formatWon(current.unitPrice) : "미정"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-sm text-ink-700">월 한도</dt>
                    <dd className="font-semibold tabular-nums text-ink-900">
                      {limitLabel(current?.monthlySessionLimit ?? null)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-sm text-ink-700">학기 한도</dt>
                    <dd className="font-semibold tabular-nums text-ink-900">
                      {limitLabel(current?.termSessionLimit ?? null)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-sm text-ink-700">서식 세트</dt>
                    <dd className="font-semibold text-ink-900">{current?.formSet ?? "미정"}</dd>
                  </div>
                </dl>

                <div>
                  <h3 className="text-base font-semibold text-ink-900">등급표</h3>
                  <div className="mt-2 overflow-x-auto rounded-lg border border-ivory-200">
                    <table className="w-full min-w-[34rem] text-left text-sm">
                      <thead className="bg-sage-50 text-ink-700">
                        <tr>
                          <th className="px-3 py-2 font-semibold">등급</th>
                          <th className="px-3 py-2 font-semibold">소득기준</th>
                          <th className="px-3 py-2 text-right font-semibold">정부지원</th>
                          <th className="px-3 py-2 text-right font-semibold">본인부담</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-ivory-200">
                        {(current?.grades ?? []).map((grade) => (
                          <tr key={grade.code}>
                            <td className="px-3 py-2 font-medium text-ink-900">{grade.label}</td>
                            <td className="px-3 py-2 text-ink-700">{grade.incomeBasis}</td>
                            <td className="px-3 py-2 text-right tabular-nums text-ink-900">
                              {formatWon(grade.governmentSupport)}
                            </td>
                            <td className="px-3 py-2 text-right tabular-nums text-ink-900">
                              {formatWon(grade.selfPay)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="grid gap-4 lg:grid-cols-2">
                  <div>
                    <h3 className="text-base font-semibold text-ink-900">기록 항목</h3>
                    <p className="mt-1 text-base text-ink-700">
                      {(current?.recordItems ?? []).join(" · ") || "미정"}
                    </p>
                  </div>
                  <div>
                    <h3 className="text-base font-semibold text-ink-900">중복 제한</h3>
                    {profile.overlaps.length === 0 ? (
                      <p className="mt-1 text-base text-ink-700">설정된 금지 조합이 없습니다.</p>
                    ) : (
                      <ul className="mt-1 space-y-1 text-base text-ink-700">
                        {profile.overlaps.map((rule, index) => (
                          <li key={index}>
                            {rule.otherName}
                            {rule.sameAreaOnly ? " · 같은 영역" : ""}
                            {rule.serviceAreaLabel ? ` · ${rule.serviceAreaLabel}` : ""}
                            {rule.conflictsAreaLabel ? ` ↔ ${rule.conflictsAreaLabel}` : ""}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>

                <details className="rounded-xl border border-ivory-300 p-4">
                  <summary className="min-h-11 cursor-pointer py-2 text-base font-semibold text-sage-700">
                    새 버전 저장
                  </summary>
                  <p className="mt-1 text-sm text-ink-700">
                    적용일이 지난 회기와 정산은 이전 버전 값을 그대로 사용합니다. 수정·삭제는
                    없고 새 버전만 추가됩니다.
                  </p>
                  <div className="mt-4">
                    <ServiceProfileForm
                      action={saveServiceProfile.bind(null, profile.serviceType.id)}
                      serviceTypeId={profile.serviceType.id}
                      version={current}
                      today={today}
                    />
                  </div>
                </details>

                <details className="rounded-xl border border-ivory-300 p-4">
                  <summary className="min-h-11 cursor-pointer py-2 text-base font-semibold text-ink-900">
                    버전 이력 {profile.versions.length}건
                  </summary>
                  <ul className="mt-3 divide-y divide-ivory-200">
                    {profile.versions.map((version) => (
                      <li key={version.id} className="py-2 text-base">
                        <span className="font-semibold tabular-nums text-ink-900">
                          v{version.version}
                        </span>
                        <span className="text-ink-700">
                          {" "}
                          · {version.effectiveFrom} · {formatWon(version.unitPrice)} · 월{" "}
                          {limitLabel(version.monthlySessionLimit)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </details>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}

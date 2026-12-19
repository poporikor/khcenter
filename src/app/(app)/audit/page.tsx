import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { StatusMessage } from "@/components/status-message";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { requireSession } from "@/lib/auth";
import { formatWon } from "@/lib/billing-rules";
import {
  daysUntilText,
  defaultAuditPeriod,
  getAuditWorkspaceData,
  todayKstIso,
} from "@/lib/audit-package";
import type { HrDocType, SafetyCategory, SafetyResult } from "@/lib/audit-guards";
import { getRequestMessages } from "@/lib/i18n/server";
import { isUuid } from "@/lib/validation";
import {
  appendOrgHistoryAction,
  appendOrgRuleDocAction,
  approveCaseMeetingAction,
  createAuditShareLinkAction,
  createCaseMeetingAction,
  createCashbookEntryAction,
  createHrDocumentAction,
  createRetroCaseAction,
  createSafetyLogAction,
  createSatisfactionSurveyAction,
  decideRetroCaseAction,
  deleteHrDocumentAction,
  generateAuditPackageAction,
  resolveSafetyLogAction,
  revokeAuditShareLinkAction,
  saveOrgProfileAction,
  updateChecklistManualStatusAction,
  updateGuardRuleAction,
  verifyHrDocumentAction,
  voidCashbookEntryAction,
} from "./actions";
import {
  CaseMeetingForm,
  CashbookEntryForm,
  GeneratePackageForm,
  HrDocumentForm,
  OrgProfileForm,
  RetroCaseForm,
  SafetyLogForm,
  SatisfactionSurveyForm,
  ShareLinkForm,
} from "./audit-forms";

export const metadata: Metadata = { title: "지도점검·감사 원스톱 패키지" };

const TABS = [
  { id: "overview", label: "누락 체크·패키지 (AU-01~03)" },
  { id: "hr", label: "인사·기관 서류 (AU-04)" },
  { id: "org", label: "시설·연혁·규정 (AU-05·06)" },
  { id: "quality", label: "사례회의·만족도 (AU-07)" },
  { id: "cashbook", label: "분리 회계·출납부 (AU-08)" },
  { id: "guards", label: "가드·소급결제 (AG-01~07)" },
] as const;

type TabId = (typeof TABS)[number]["id"];

const HR_DOC_LABEL: Record<HrDocType, string> = {
  hr_card: "인사카드",
  employment_contract: "근로계약서",
  license: "자격증",
  training: "보수·의무교육",
  certificate: "경력·재직증명",
  social_insurance: "4대보험",
  liability_insurance: "배상책임보험",
  staff_roster: "제공인력 명부",
  criminal_check: "전력조회 회보서",
  health_check: "건강검진",
  other: "기타",
};

const SAFETY_CAT_LABEL: Record<SafetyCategory, string> = {
  fire_safety: "소방 점검",
  facility_inspection: "시설 안전",
  sanitation: "방역·소독",
  evacuation_drill: "대피 훈련",
  cctv_privacy: "CCTV·물리보안",
  equipment_safety: "교구 안전",
  other: "기타",
};

const SAFETY_RESULT_LABEL: Record<SafetyResult, { label: string; variant: "success" | "warning" | "info" }> = {
  pass: { label: "적합", variant: "success" },
  fix_needed: { label: "보완 필요", variant: "warning" },
  resolved: { label: "조치 완료", variant: "info" },
};

const SAVED_BANNERS: Record<string, string> = {
  package: "별표 2 지도점검 감사 패키지(ZIP)를 생성하고 SHA-256 해시를 기록했습니다.",
  checklist: "체크리스트 수동 확인 상태를 저장했습니다.",
  share_link: "점검관용 기간제 읽기전용 링크를 발급했습니다. 아래 링크는 이번 1회만 전체 표시됩니다.",
  share_revoked: "점검관용 읽기전용 링크를 폐기했습니다(즉시 403 차단).",
  hr_saved: "인사·기관 서류를 등록했습니다.",
  hr_verified: "인사 서류를 확인(승인) 처리했습니다.",
  hr_deleted: "인사 서류를 삭제했습니다(감사로그 기록 완료).",
  org_saved: "기관 일반현황·배상보험·점검 일정을 저장했습니다.",
  history_saved: "기관 연혁 기록부에 항목을 추가했습니다.",
  rules_saved: "기관 운영규정 새 버전을 등록했습니다.",
  safety_saved: "시설 안전·소방 점검 일지를 등록했습니다.",
  safety_resolved: "시설 안전 보완 사항을 조치 완료 처리했습니다.",
  meeting_saved: "사례회의록 초안을 등록했습니다.",
  meeting_approved: "사례회의록을 승인했습니다.",
  survey_saved: "만족도 조사 결과 및 개선조치를 기록했습니다.",
  cashbook_saved: "사업별 분리 회계 금전출납부 전표를 등록했습니다.",
  cashbook_voided: "전표를 취소(voided) 처리했습니다(삭제 금지 원장 원칙).",
  guard_saved: "감사 방어 가드(AG-01~07) 설정을 저장했습니다.",
  retro_saved: "소급결제 사유서를 등록했습니다.",
  retro_approved: "소급결제 사유서를 원장 승인했습니다.",
  retro_rejected: "소급결제 사유서를 반려했습니다.",
};

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function StatCard({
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
  const bg = {
    sage: "bg-sage-50",
    info: "bg-info-bg",
    warning: "bg-warning-bg",
  }[tone];
  return (
    <div className={`rounded-xl border border-ivory-300 ${bg} p-4`}>
      <p className="text-sm font-medium text-ink-700">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums text-ink-900">{value}</p>
      {hint ? <p className="mt-1 text-xs text-ink-700">{hint}</p> : null}
    </div>
  );
}

export default async function AuditPackagePage({
  searchParams,
}: {
  searchParams: Promise<{
    tab?: string;
    start?: string;
    end?: string;
    service?: string | string[];
    saved?: string;
    error?: string;
    token?: string;
  }>;
}) {
  const session = await requireSession();
  if (session.role === "guardian" || session.role === "therapist") {
    redirect("/");
  }

  const { locale } = await getRequestMessages();
  const params = await searchParams;
  const isOwner = session.role === "owner";
  const defaults = defaultAuditPeriod();
  const periodStart = params.start && ISO_DATE.test(params.start) ? params.start : defaults.periodStart;
  const periodEnd = params.end && ISO_DATE.test(params.end) ? params.end : defaults.periodEnd;
  const rawServices = Array.isArray(params.service)
    ? params.service
    : params.service
      ? [params.service]
      : [];
  const serviceTypeIds = rawServices.filter(isUuid);
  const tab: TabId = TABS.some((t) => t.id === params.tab) ? (params.tab as TabId) : "overview";
  const today = todayKstIso();

  const data = await getAuditWorkspaceData(session, {
    periodStart,
    periodEnd,
    serviceTypeIds,
  });

  const missingItems = data.checklist.filter(
    (item) => item.effectiveStatus === "missing" || item.effectiveStatus === "warning",
  );
  const okItems = data.checklist.filter(
    (item) => item.effectiveStatus === "ok" || item.effectiveStatus === "na",
  );
  const expiringHrDocs = data.hrDocuments.filter(
    (d) => d.expiryLevel === "expired" || d.expiryLevel === "d7" || d.expiryLevel === "d30",
  );
  const incompleteRetro = data.retroCases.filter((r) => r.incompleteFlag);

  const buildTabHref = (targetTab: TabId) => {
    const qs = new URLSearchParams();
    qs.set("tab", targetTab);
    qs.set("start", periodStart);
    qs.set("end", periodEnd);
    for (const id of serviceTypeIds) qs.append("service", id);
    return `/audit?${qs.toString()}`;
  };

  const cashbookCsvHref = (() => {
    const qs = new URLSearchParams({ periodStart, periodEnd });
    for (const id of serviceTypeIds) qs.append("serviceTypeId", id);
    return `/api/audit/cashbook/csv?${qs.toString()}`;
  })();

  const feedback = params.saved ? SAVED_BANNERS[params.saved] : undefined;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-sage-700">
            {data.activeTemplate.lawSource} [별표 2] · {data.activeTemplate.municipalityLabel} ({data.activeTemplate.guidelineYear}) · 2027 품질평가 대비
          </p>
          <h1 className="font-display text-3xl font-bold text-ink-900">
            지도점검·감사 원스톱 패키지
          </h1>
          <p className="mt-1 text-base text-ink-700">
            점검 기간과 대상 사업을 선택하면 {data.activeTemplate.guidelineTitle} 기준으로 누락 체크리스트를 먼저 점검하고, 별표 2(가~자) 순서대로 패키지를 출력합니다.
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Badge variant="neutral">관할: {data.activeTemplate.municipalityLabel}</Badge>
            <Badge variant="neutral">기준연도: {data.activeTemplate.guidelineYear}</Badge>
            {data.activeTemplate.requiresDualSignaturePerSession ? (
              <Badge variant="warning">{data.activeTemplate.dualSignatureNotice}</Badge>
            ) : null}
            <Link
              href="/settings"
              className="text-xs font-semibold text-sage-700 underline underline-offset-4 hover:text-sage-800"
            >
              설정에서 지자체 점검표 변경
            </Link>
          </div>
        </div>
        <Badge variant={isOwner ? "default" : "info"}>
          {isOwner ? "원장 권한 (전체·가드/승인/취소/링크 발급)" : "실장 권한 (작성·검증·출력 · 가드/승인/취소는 원장 전용)"}
        </Badge>
      </div>

      {feedback ? <StatusMessage tone="success">{feedback}</StatusMessage> : null}
      {params.error ? (
        <StatusMessage tone="error">
          {params.error === "permission"
            ? "원장 전용 권한이 필요한 작업입니다."
            : params.error === "template_mismatch"
              ? "현재 선택된 관할 지자체 점검표의 항목이 아닙니다. 페이지를 새로고침 후 다시 시도해 주세요."
              : "입력값을 다시 확인해 주세요."}
        </StatusMessage>
      ) : null}
      {params.token ? (
        <div className="rounded-xl border border-sage-200 bg-sage-50 p-4">
          <p className="text-sm font-semibold text-sage-800">
            발급된 점검관 읽기전용 링크 (1회만 표시 — 만료·폐기 후 즉시 403 차단)
          </p>
          <p className="mt-1 break-all font-mono text-sm text-ink-900">
            /audit-share/{params.token}
          </p>
          <div className="mt-2 flex flex-wrap gap-3 text-sm">
            <Link
              href={`/audit-share/${params.token}`}
              className="font-semibold text-sage-700 underline"
              target="_blank"
            >
              읽기전용 화면 미리보기
            </Link>
            <Link
              href={`/api/audit/share/${params.token}?format=json`}
              className="font-semibold text-sage-700 underline"
              target="_blank"
            >
              JSON API 확인
            </Link>
          </div>
        </div>
      ) : null}

      {/* AU-01 상단 점검 기간 + 대상 사업(6종 복수 선택) 필터 */}
      <Card>
        <CardContent className="pt-5">
          <form method="get" action="/audit" className="space-y-3">
            <input type="hidden" name="tab" value={tab} />
            <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-4">
              <div className="space-y-1">
                <label htmlFor="filter-start" className="text-xs font-semibold text-ink-700">
                  점검 시작일
                </label>
                <Input id="filter-start" name="start" type="date" defaultValue={periodStart} />
              </div>
              <div className="space-y-1">
                <label htmlFor="filter-end" className="text-xs font-semibold text-ink-700">
                  점검 종료일
                </label>
                <Input id="filter-end" name="end" type="date" defaultValue={periodEnd} />
              </div>
              <div className="flex items-end sm:col-span-1 lg:col-span-2">
                <Button type="submit" variant="outline" className="w-full sm:w-auto">
                  기간·사업 조건 적용 (AU-01)
                </Button>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {data.serviceTypes.map((st) => (
                <label
                  key={st.id}
                  className="flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full border border-ivory-300 bg-white px-3 text-xs font-medium text-ink-900 has-[:checked]:border-sage-600 has-[:checked]:bg-sage-100 has-[:checked]:text-sage-800"
                >
                  <input
                    type="checkbox"
                    name="service"
                    value={st.id}
                    defaultChecked={serviceTypeIds.includes(st.id)}
                    className="size-3.5 accent-sage-600"
                  />
                  {st.name}
                </label>
              ))}
            </div>
          </form>
        </CardContent>
      </Card>

      {/* 핵심 현황 요약 카드 4종 (OWN-10 / AU-02 / AU-04 / AU-09) */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="누락·경고 체크리스트"
          value={missingItems.length === 0 ? "준비 완료 (0건)" : `${missingItems.length}건`}
          hint={`전체 ${data.checklist.length}개 점검 항목 중 완료 ${okItems.length}건`}
          tone={missingItems.length > 0 ? "warning" : "sage"}
        />
        <StatCard
          label="정기 지도·점검 / 2027 품질평가"
          value={`${daysUntilText(data.dday.inspectionDaysLeft)} · ${daysUntilText(data.dday.qualityEvalDaysLeft)}`}
          hint={`점검 ${data.orgProfile?.nextInspectionOn ?? "미정"} / 품질평가 ${data.orgProfile?.qualityEvalOn ?? "2027-06-30"}`}
          tone="info"
        />
        <StatCard
          label="인사·보험 만료 임박 (D-30)"
          value={`${expiringHrDocs.length}건`}
          hint={`재직 종사자 ${data.staffMembers.length}명 등록 서류 ${data.hrDocuments.length}건`}
          tone={expiringHrDocs.length > 0 ? "warning" : "sage"}
        />
        <StatCard
          label="소급결제 미완료 (AG-07)"
          value={`${incompleteRetro.length}건`}
          hint={
            incompleteRetro.length > 0
              ? "사유서·제공기록지·원장 승인 확인 필요"
              : "소급결제 사후 서류 누락 없음"
          }
          tone={incompleteRetro.length > 0 ? "warning" : "sage"}
        />
      </div>

      {/* 탭 네비게이션 */}
      <div className="flex flex-wrap gap-2 border-b border-ivory-300 pb-3">
        {TABS.map((t) => {
          const active = t.id === tab;
          return (
            <Link
              key={t.id}
              href={buildTabHref(t.id)}
              className={`rounded-full px-4 py-2 text-sm font-semibold transition-colors ${
                active
                  ? "bg-sage-600 text-white"
                  : "bg-ivory-100 text-ink-700 hover:bg-sage-100 hover:text-sage-800"
              }`}
            >
              {t.label}
            </Link>
          );
        })}
      </div>

      {/* TAB 1: AU-01 / AU-02 / AU-03 / AU-09 / AU-10 */}
      {tab === "overview" ? (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>누락 체크리스트 선행 점검 (AU-02)</CardTitle>
              <CardDescription>
                출력 전에 빠진 항목을 먼저 확인합니다. 항목은 DB 설정 행(audit_checklist_items)으로 관리되며 0건 항목은 아래에 접혀 있습니다.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {missingItems.length === 0 ? (
                <p className="rounded-xl border border-sage-200 bg-sage-50 p-4 text-base font-semibold text-sage-800">
                  모든 점검 항목이 준비 완료 상태입니다 (미완료 0건).
                </p>
              ) : (
                <ul className="divide-y divide-ivory-200">
                  {missingItems.map((item) => (
                    <li key={item.id} className="space-y-2 py-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant={item.effectiveStatus === "missing" ? "danger" : "warning"}>
                            {item.effectiveStatus === "missing" ? "누락" : "경고"} · {item.missingCount}건
                          </Badge>
                          {item.annexRef ? (
                            <Badge variant="neutral">별표2 {item.annexRef}</Badge>
                          ) : null}
                          <span className="font-semibold text-ink-900">{item.title}</span>
                        </div>
                        <Link
                          href={item.linkRoute}
                          className="inline-flex min-h-9 items-center rounded-full bg-sage-100 px-3 text-xs font-semibold text-sage-800 hover:bg-sage-200"
                        >
                          해당 목록 바로가기 →
                        </Link>
                      </div>
                      <p className="text-sm text-ink-700">{item.detailText}</p>
                      <p className="text-xs text-ink-500">
                        근거 법령: {item.lawSource} · 증빙 안내: {item.evidenceGuide}
                      </p>
                      <form
                        action={updateChecklistManualStatusAction}
                        className="flex flex-wrap items-center gap-2 pt-1"
                      >
                        <input type="hidden" name="item_id" value={item.id} />
                        <Select
                          name="manual_status"
                          defaultValue={item.manualStatus}
                          className="h-9 w-36 text-xs"
                        >
                          <option value="unchecked">자동 판정 유지</option>
                          <option value="pass">수동 확인 완료</option>
                          <option value="warning">경고 표시</option>
                          <option value="fail">미비 표시</option>
                          <option value="na">해당 없음(N/A)</option>
                        </Select>
                        <Input
                          name="manual_note"
                          defaultValue={item.manualNote}
                          placeholder="현장 확인 메모(선택)"
                          className="h-9 max-w-xs text-xs"
                        />
                        <Button type="submit" size="sm" variant="outline">
                          상태 저장
                        </Button>
                      </form>
                    </li>
                  ))}
                </ul>
              )}

              {okItems.length > 0 ? (
                <details className="rounded-xl border border-ivory-300 bg-ivory-100 p-4">
                  <summary className="cursor-pointer text-sm font-semibold text-sage-800">
                    완료·0건 항목 보기 ({okItems.length}건 접힘)
                  </summary>
                  <ul className="mt-3 divide-y divide-ivory-200">
                    {okItems.map((item) => (
                      <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant="success">완료 (0건)</Badge>
                          {item.annexRef ? <Badge variant="neutral">별표2 {item.annexRef}</Badge> : null}
                          <span className="font-medium text-ink-900">{item.title}</span>
                          <span className="text-xs text-ink-500">({item.lawSource})</span>
                        </div>
                        <span className="text-xs text-ink-700">{item.detailText}</span>
                      </li>
                    ))}
                  </ul>
                </details>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>원클릭 감사 제출용 ZIP 패키지 생성 (AU-03)</CardTitle>
              <CardDescription>
                [별표 2] 장부 순서(가~자) 폴더 구조로 체크리스트·인사명부·제공기록·사례회의·만족도·사업별 금전출납부·소급결제 사유서를 묶어 생성합니다.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <GeneratePackageForm
                action={generateAuditPackageAction}
                periodStart={periodStart}
                periodEnd={periodEnd}
                serviceTypes={data.serviceTypes}
                selectedServiceTypeIds={serviceTypeIds}
                incompleteCount={missingItems.length}
              />

              {data.packages.length > 0 ? (
                <div className="space-y-2 border-t border-ivory-200 pt-4">
                  <h3 className="text-sm font-semibold text-ink-900">생성된 감사 패키지 이력 (삭제 금지 원장)</h3>
                  <ul className="divide-y divide-ivory-200">
                    {data.packages.map((pkg) => (
                      <li key={pkg.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                        <div className="space-y-0.5">
                          <p className="font-semibold text-ink-900">{pkg.title}</p>
                          <p className="text-xs text-ink-700">
                            기간 {pkg.periodStart} ~ {pkg.periodEnd} · 미완료 {pkg.missingCount}건 ·
                            파일 {pkg.manifest.length}개 ({pkg.sizeBytes ? `${(pkg.sizeBytes / 1024).toFixed(1)} KB` : "-"}) ·
                            다운로드 {pkg.downloadCount}회 · 요청 {pkg.requestedByName}
                          </p>
                          {pkg.sha256 ? (
                            <p className="font-mono text-[11px] text-ink-500">
                              SHA-256: {pkg.sha256.slice(0, 24)}…
                            </p>
                          ) : null}
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <Button asChild size="sm" variant="outline">
                            <Link href={`/audit/export/${pkg.id}/print`}>목차·체크리스트 인쇄/PDF</Link>
                          </Button>
                          {pkg.status === "ready" ? (
                            <Button asChild size="sm">
                              <a href={`/api/audit/export/${pkg.id}/download`}>ZIP 다운로드</a>
                            </Button>
                          ) : null}
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>점검관용 읽기전용 감사 링크 (AU-10 · 원장 전용)</CardTitle>
              <CardDescription>
                지자체 점검관에게 기간제 읽기전용 요약 링크를 공유합니다. 만료 또는 폐기 시 즉시 403 차단되며 모든 열람이 감사로그에 기록됩니다.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {isOwner ? (
                <ShareLinkForm
                  action={createAuditShareLinkAction}
                  packages={data.packages}
                  defaultLabel={data.activeTemplate.shareLinkDefaultLabel}
                />
              ) : (
                <p className="text-sm text-ink-700">
                  외부 점검관 링크 발급·폐기는 원장 전용 권한입니다. 발급된 링크 이력만 조회할 수 있습니다.
                </p>
              )}

              {data.shareLinks.length > 0 ? (
                <ul className="divide-y divide-ivory-200 border-t border-ivory-200 pt-2 text-sm">
                  {data.shareLinks.map((link) => {
                    const expired = link.isExpired;
                    const active = !link.revokedAt && !expired;
                    return (
                      <li key={link.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                        <div>
                          <div className="flex items-center gap-2">
                            <Badge variant={active ? "success" : "neutral"}>
                              {link.revokedAt ? "폐기됨" : expired ? "만료됨" : "유효"}
                            </Badge>
                            <span className="font-semibold text-ink-900">{link.label}</span>
                          </div>
                          <p className="text-xs text-ink-700">
                            패키지: {link.packageTitle} · 만료: {link.expiresAt.toISOString().slice(0, 10)} · 열람 {link.accessCount}회
                          </p>
                        </div>
                        {isOwner && active ? (
                          <form action={revokeAuditShareLinkAction}>
                            <input type="hidden" name="link_id" value={link.id} />
                            <Button type="submit" size="sm" variant="outline">
                              즉시 폐기
                            </Button>
                          </form>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              ) : null}
            </CardContent>
          </Card>
        </div>
      ) : null}

      {/* TAB 2: AU-04 / TH-09 치료사 인사·기관 서류 */}
      {tab === "hr" ? (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>제공인력 명부 및 필수 서류 미보유 현황 (AU-04 / TH-09)</CardTitle>
              <CardDescription>
                재직 중인 원장·실장·치료사 전체의 필수 서류 보유 여부와 만료 D-30·D-7 서류를 한눈에 확인합니다.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ul className="divide-y divide-ivory-200">
                {data.staffMembers.map((member) => (
                  <li key={member.userId} className="flex flex-wrap items-center justify-between gap-2 py-3">
                    <div>
                      <span className="font-semibold text-ink-900">{member.name}</span>{" "}
                      <Badge variant="neutral">{member.role}</Badge>
                      <p className="text-xs text-ink-700">등록 서류 {member.docCount}건</p>
                    </div>
                    {member.missingCoreDocs.length === 0 ? (
                      <Badge variant="success">필수 서류 구비</Badge>
                    ) : (
                      <Badge variant="warning">미보유: {member.missingCoreDocs.join(", ")}</Badge>
                    )}
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>인사·자격·4대보험·배상보험 서류 등록</CardTitle>
              <CardDescription>
                주민등록번호 등 고유식별정보는 저장하지 않으며, 마스킹 확인 후 등록합니다.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <HrDocumentForm action={createHrDocumentAction} staffMembers={data.staffMembers} today={today} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>등록된 인사·기관 서류 ({data.hrDocuments.length}건)</CardTitle>
            </CardHeader>
            <CardContent>
              {data.hrDocuments.length === 0 ? (
                <p className="py-6 text-center text-sm text-ink-700">등록된 서류가 없습니다.</p>
              ) : (
                <ul className="divide-y divide-ivory-200">
                  {data.hrDocuments.map((doc) => (
                    <li key={doc.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant="neutral">{HR_DOC_LABEL[doc.docType]}</Badge>
                          <span className="font-semibold text-ink-900">
                            {doc.staffName} · {doc.title}
                          </span>
                          <Badge variant={doc.status === "verified" ? "success" : "warning"}>
                            {doc.status === "verified" ? "확인 완료" : "확인 대기"}
                          </Badge>
                          {doc.expiryLevel === "expired" ? (
                            <Badge variant="danger">만료 경과</Badge>
                          ) : doc.expiryLevel === "d7" ? (
                            <Badge variant="danger">만료 D-{doc.daysLeft}</Badge>
                          ) : doc.expiryLevel === "d30" ? (
                            <Badge variant="warning">만료 D-{doc.daysLeft}</Badge>
                          ) : null}
                        </div>
                        <p className="text-xs text-ink-700">
                          발급기관: {doc.issuer || "-"} · 발급일: {doc.issuedOn ?? "-"} · 만료일: {doc.expiresOn ?? "무기한"} · 마스킹: {doc.piiMaskedConfirmed ? "확인" : "미확인"}
                        </p>
                      </div>
                      <div className="flex gap-2">
                        {doc.status === "pending" ? (
                          <form action={verifyHrDocumentAction}>
                            <input type="hidden" name="doc_id" value={doc.id} />
                            <Button type="submit" size="sm" variant="outline">
                              확인 승인
                            </Button>
                          </form>
                        ) : null}
                        {isOwner ? (
                          <form action={deleteHrDocumentAction}>
                            <input type="hidden" name="doc_id" value={doc.id} />
                            <Button type="submit" size="sm" variant="outline">
                              삭제(원장)
                            </Button>
                          </form>
                        ) : null}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      ) : null}

      {/* TAB 3: AU-05 시설·안전 & AU-06 기관 연혁·운영규정 */}
      {tab === "org" ? (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>제공기관 일반현황·배상책임보험·점검 일정 (AU-06 / OWN-10)</CardTitle>
              <CardDescription>
                배상책임보험 만료일(D-30)과 정기 지도·점검·2027 품질평가 예정일이 원장 홈 D-day 카드에 반영됩니다.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <OrgProfileForm action={saveOrgProfileAction} profile={data.orgProfile} />
            </CardContent>
          </Card>

          <div className="grid gap-5 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>연혁 기록부 (별표 2 가 · AU-06)</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <ul className="divide-y divide-ivory-200 text-sm">
                  {(data.orgProfile?.history ?? []).map((h, i) => (
                    <li key={`${h.date}-${i}`} className="py-2">
                      <span className="font-semibold tabular-nums text-sage-700">{h.date}</span> ·{" "}
                      <span className="text-ink-900">{h.event}</span>
                    </li>
                  ))}
                </ul>
                <form action={appendOrgHistoryAction} className="flex flex-wrap gap-2 border-t border-ivory-200 pt-3">
                  <Input name="history_date" type="date" defaultValue={today} className="w-40" required />
                  <Input name="history_event" placeholder="개원·지정·인력·사업 변경 사항" className="min-w-48 flex-1" required />
                  <Button type="submit" size="sm">연혁 추가</Button>
                </form>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>기관 운영규정 버전 보관 (AU-06)</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <ul className="divide-y divide-ivory-200 text-sm">
                  {(data.orgProfile?.rulesDocs ?? []).map((r, i) => (
                    <li key={`${r.version}-${i}`} className="py-2">
                      <div className="flex items-center gap-2">
                        <Badge variant="default">{r.version}</Badge>
                        <span className="font-semibold text-ink-900">{r.title}</span>
                        <span className="text-xs text-ink-700">({r.effectiveFrom})</span>
                      </div>
                      {r.summary ? <p className="mt-0.5 text-xs text-ink-700">{r.summary}</p> : null}
                    </li>
                  ))}
                </ul>
                <form action={appendOrgRuleDocAction} className="grid gap-2 border-t border-ivory-200 pt-3 sm:grid-cols-2">
                  <Input name="rule_version" placeholder="버전 (예: v2.1)" required />
                  <Input name="rule_effective_from" type="date" defaultValue={today} required />
                  <Input name="rule_title" placeholder="규정 제목" className="sm:col-span-2" required />
                  <Input name="rule_summary" placeholder="개정 요약" className="sm:col-span-2" />
                  <Button type="submit" size="sm" className="sm:col-span-2">운영규정 버전 추가</Button>
                </form>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>시설 안전·소방 점검 일지 (AU-05 · 반기 180일 기본)</CardTitle>
              <CardDescription>
                결과가 &apos;보완 필요&apos;인 항목은 조치 완료 전까지 체크리스트에 유지됩니다.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <SafetyLogForm action={createSafetyLogAction} today={today} />
              <ul className="divide-y divide-ivory-200 border-t border-ivory-200 pt-2">
                {data.safetyLogs.map((log) => (
                  <li key={log.id} className="space-y-1.5 py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant={SAFETY_RESULT_LABEL[log.result].variant}>
                          {SAFETY_RESULT_LABEL[log.result].label}
                        </Badge>
                        <Badge variant="neutral">{SAFETY_CAT_LABEL[log.category]}</Badge>
                        <span className="font-semibold text-ink-900">{log.title}</span>
                      </div>
                      <span className="text-xs tabular-nums text-ink-700">
                        점검 {log.inspectedOn} · 다음 예정 {log.nextDueOn ?? "-"} · 점검자 {log.inspectorName}
                      </span>
                    </div>
                    {log.findings ? <p className="text-sm text-ink-700">내용: {log.findings}</p> : null}
                    {log.correctiveAction ? (
                      <p className="text-xs text-sage-700">조치: {log.correctiveAction}</p>
                    ) : null}
                    {log.result === "fix_needed" ? (
                      <form action={resolveSafetyLogAction} className="flex flex-wrap gap-2 pt-1">
                        <input type="hidden" name="log_id" value={log.id} />
                        <Input name="corrective_action" placeholder="보완 조치 완료 내용" className="h-9 max-w-sm text-xs" />
                        <Button type="submit" size="sm" variant="outline">
                          조치 완료 처리
                        </Button>
                      </form>
                    ) : null}
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </div>
      ) : null}

      {/* TAB 4: AU-07 월간 사례회의·보호자/인력 만족도·자체평가 */}
      {tab === "quality" ? (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>월간 사례회의록 · 기관 자체평가 (AU-07 · 2027 품질평가 증빙)</CardTitle>
              <CardDescription>
                2026년 운영 기록이 2027년 품질평가 증빙으로 제출됩니다. 치료사 초안 작성 후 원장·실장이 승인합니다.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <CaseMeetingForm action={createCaseMeetingAction} clients={data.recentClients} today={today} />
              <ul className="divide-y divide-ivory-200 border-t border-ivory-200 pt-2">
                {data.caseMeetings.map((cm) => (
                  <li key={cm.id} className="space-y-1 py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant={cm.status === "approved" ? "success" : "warning"}>
                          {cm.status === "approved" ? "승인 완료" : "초안"}
                        </Badge>
                        <span className="font-semibold text-ink-900">{cm.title}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-ink-700">
                          {cm.heldAt.toISOString().slice(0, 10)} · 참석: {cm.participantNames.join(", ")}
                        </span>
                        {cm.status === "draft" ? (
                          <form action={approveCaseMeetingAction}>
                            <input type="hidden" name="meeting_id" value={cm.id} />
                            <Button type="submit" size="sm" variant="outline">
                              승인
                            </Button>
                          </form>
                        ) : null}
                      </div>
                    </div>
                    <p className="text-sm text-ink-700">{cm.discussionSummary}</p>
                    {cm.decisions ? <p className="text-xs text-sage-700">결정: {cm.decisions}</p> : null}
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>보호자·제공인력 만족도 조사 및 개선조치 환류 (AU-07)</CardTitle>
            </CardHeader>
            <CardContent className="space-y-5">
              <SatisfactionSurveyForm action={createSatisfactionSurveyAction} serviceTypes={data.serviceTypes} />
              <ul className="divide-y divide-ivory-200 border-t border-ivory-200 pt-2">
                {data.surveys.map((sv) => {
                  const rate =
                    sv.sentCount && sv.respondedCount
                      ? `${Math.round((sv.respondedCount / sv.sentCount) * 100)}%`
                      : "-";
                  return (
                    <li key={sv.id} className="space-y-1 py-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Badge variant="info">{sv.surveyPeriod}</Badge>
                          <Badge variant="neutral">{sv.target}</Badge>
                          <span className="font-semibold text-ink-900">{sv.surveyTitle}</span>
                        </div>
                        <span className="text-sm font-semibold tabular-nums text-sage-700">
                          평점 {sv.overallScore?.toFixed(2) ?? "-"} / 5.00 · 응답률 {rate}
                        </span>
                      </div>
                      {sv.improvementRequest ? (
                        <p className="text-xs text-ink-700">개선 요청: {sv.improvementRequest}</p>
                      ) : null}
                      {sv.actionTaken ? (
                        <p className="text-xs text-sage-700">환류 조치: {sv.actionTaken}</p>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </CardContent>
          </Card>
        </div>
      ) : null}

      {/* TAB 5: AU-08 / VC-21 사업별 분리 회계·금전출납부 */}
      {tab === "cashbook" ? (
        <div className="space-y-6">
          <Card>
            <CardHeader className="flex-row flex-wrap items-start justify-between gap-3">
              <div>
                <CardTitle>사업별 분리 회계 집계 · 예산·결산 초안 (AU-08 / VC-21)</CardTitle>
                <CardDescription>
                  별표 2 회계 분리 원칙에 따라 사업별 수입(정부지원·본인부담·자비)과 지출(급여·운영)을 분리 집계합니다.
                </CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={data.accountingSummary.reconciledZeroDiff ? "success" : "danger"}>
                  {data.accountingSummary.reconciledZeroDiff
                    ? "사업별 합계 = 총계 (차액 0원)"
                    : "합계 불일치"}
                </Badge>
                <Badge variant="info">
                  증빙 연결률 {data.accountingSummary.evidenceCoveragePercent}%
                </Badge>
                <Button asChild size="sm" variant="outline">
                  <a href={cashbookCsvHref}>금전출납부 CSV 다운로드</a>
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-ivory-300 bg-sage-50 text-sage-800">
                      <th className="px-3 py-2 font-semibold">사업 구분</th>
                      <th className="px-3 py-2 text-right font-semibold">정부지원</th>
                      <th className="px-3 py-2 text-right font-semibold">본인부담·자비</th>
                      <th className="px-3 py-2 text-right font-semibold">수입 합계</th>
                      <th className="px-3 py-2 text-right font-semibold">급여·운영 지출</th>
                      <th className="px-3 py-2 text-right font-semibold">차액(순액)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ivory-200 tabular-nums">
                    {data.accountingSummary.rows.map((row) => (
                      <tr key={row.serviceCode}>
                        <td className="px-3 py-2.5 font-medium text-ink-900">{row.serviceName}</td>
                        <td className="px-3 py-2.5 text-right">{formatWon(row.govClaimIn, locale)}</td>
                        <td className="px-3 py-2.5 text-right">
                          {formatWon(row.copayIn + row.privateIn + row.otherIn, locale)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-semibold">
                          {formatWon(row.totalIn, locale)}
                        </td>
                        <td className="px-3 py-2.5 text-right">{formatWon(row.totalOut, locale)}</td>
                        <td className="px-3 py-2.5 text-right font-semibold text-sage-700">
                          {formatWon(row.net, locale)}
                        </td>
                      </tr>
                    ))}
                    <tr className="bg-ivory-100 font-bold text-ink-900">
                      <td className="px-3 py-2.5">총계</td>
                      <td className="px-3 py-2.5 text-right">—</td>
                      <td className="px-3 py-2.5 text-right">—</td>
                      <td className="px-3 py-2.5 text-right">
                        {formatWon(data.accountingSummary.grandTotalIn, locale)}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        {formatWon(data.accountingSummary.grandTotalOut, locale)}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        {formatWon(data.accountingSummary.grandNet, locale)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>금전출납부 전표 입력 (삭제 금지 · 취소는 원장 전용)</CardTitle>
            </CardHeader>
            <CardContent className="space-y-5">
              <CashbookEntryForm action={createCashbookEntryAction} serviceTypes={data.serviceTypes} today={today} />
              <ul className="divide-y divide-ivory-200 border-t border-ivory-200 pt-2">
                {data.cashbookEntries.map((entry) => (
                  <li key={entry.id} className="space-y-1.5 py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant={entry.status === "voided" ? "neutral" : entry.direction === "in" ? "success" : "info"}>
                          {entry.status === "voided" ? "취소됨" : entry.direction === "in" ? "수입" : "지출"}
                        </Badge>
                        <Badge variant="neutral">{entry.serviceName ?? "공통 운영"}</Badge>
                        <span className="font-semibold text-ink-900">{entry.summary}</span>
                      </div>
                      <span className="font-semibold tabular-nums text-ink-900">
                        {formatWon(entry.amount, locale)}
                      </span>
                    </div>
                    <p className="text-xs text-ink-700">
                      {entry.entryDate} · {entry.category} ({entry.accountType}) · 거래처: {entry.counterparty || "-"} · 증빙: {entry.voucherDocNo || "미입력"}
                      {entry.voidReason ? ` · 취소사유: ${entry.voidReason}` : ""}
                    </p>
                    {isOwner && entry.status === "posted" ? (
                      <form action={voidCashbookEntryAction} className="flex flex-wrap gap-2 pt-1">
                        <input type="hidden" name="entry_id" value={entry.id} />
                        <Input name="void_reason" placeholder="취소 사유(원장 전용)" className="h-9 max-w-xs text-xs" required />
                        <Button type="submit" size="sm" variant="outline">
                          전표 취소(void)
                        </Button>
                      </form>
                    ) : null}
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </div>
      ) : null}

      {/* TAB 6: AG-01~07 가드 설정 & AG-07 소급결제 사후 서류 */}
      {tab === "guards" ? (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>감사 방어 가드 AG-01~07 설정 (PRD v1.8 · 원장 전용 수정)</CardTitle>
              <CardDescription>
                모든 규칙과 기준값(AG-06 연속결제 기본 5분, AG-07 소급결제 사후 서류 연결 등)은 DB 설정 행으로 관리됩니다.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ul className="divide-y divide-ivory-200">
                {data.guardRules.map((rule) => (
                  <li key={rule.id} className="space-y-2 py-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant={rule.enabled ? (rule.severity === "block" ? "danger" : "warning") : "neutral"}>
                          {rule.ruleNo} · {rule.enabled ? rule.severity : "비활성"}
                        </Badge>
                        <span className="font-semibold text-ink-900">{rule.name}</span>
                        <span className="font-mono text-xs text-ink-500">({rule.code})</span>
                      </div>
                    </div>
                    <p className="text-sm text-ink-700">{rule.description}</p>
                    <p className="font-mono text-xs text-ink-500">
                      params: {JSON.stringify(rule.params)}
                    </p>
                    {isOwner ? (
                      <form action={updateGuardRuleAction} className="flex flex-wrap items-center gap-2 pt-1">
                        <input type="hidden" name="rule_id" value={rule.id} />
                        <Select name="enabled" defaultValue={String(rule.enabled)} className="h-9 w-28 text-xs">
                          <option value="true">활성</option>
                          <option value="false">비활성</option>
                        </Select>
                        <Select name="severity" defaultValue={rule.severity} className="h-9 w-28 text-xs">
                          <option value="warn">warn (경고)</option>
                          <option value="block">block (차단)</option>
                          <option value="info">info (안내)</option>
                        </Select>
                        {rule.code === "consecutive_payment" ? (
                          <Input
                            name="min_gap_minutes"
                            type="number"
                            min={1}
                            max={60}
                            defaultValue={Number(rule.params.min_gap_minutes ?? 5)}
                            className="h-9 w-28 text-xs"
                            aria-label="연속결제 기준 분"
                          />
                        ) : null}
                        {rule.code === "retro_payment" ? (
                          <Input
                            name="max_retro_days"
                            type="number"
                            min={1}
                            max={90}
                            defaultValue={Number(rule.params.max_retro_days ?? 14)}
                            className="h-9 w-28 text-xs"
                            aria-label="소급결제 허용 일수"
                          />
                        ) : null}
                        <Button type="submit" size="sm" variant="outline">
                          규칙 저장(원장)
                        </Button>
                      </form>
                    ) : null}
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>AG-07 소급결제 사후 서류 · 제공기록지 연결 (AU-09)</CardTitle>
              <CardDescription>
                소급결제(제공일 이후 결제·승인 취소 후 재결제) 건은 사유서·승인 제공기록지·원장 승인이 모두 완료되어야 미완료 플래그가 해제됩니다.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <RetroCaseForm action={createRetroCaseAction} appointments={data.recentAppointments} today={today} />
              <ul className="divide-y divide-ivory-200 border-t border-ivory-200 pt-2">
                {data.retroCases.map((rc) => (
                  <li key={rc.id} className="space-y-2 py-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant={rc.incompleteFlag ? "danger" : "success"}>
                          {rc.incompleteFlag ? "패키지 미완료 플래그" : "사후 서류 완료"}
                        </Badge>
                        <Badge variant="neutral">{rc.status}</Badge>
                        <span className="font-semibold text-ink-900">
                          {rc.clientName} · {formatWon(rc.amount, locale)}
                        </span>
                      </div>
                      <span className="text-xs tabular-nums text-ink-700">
                        제공 {rc.serviceDate} → 결제 {rc.paymentDate} ({rc.daysDelayed}일 지연{rc.isCancelRepay ? " · 취소재결제" : ""})
                      </span>
                    </div>
                    <p className="text-sm text-ink-700">
                      사유({rc.reasonCode}): {rc.reasonDetail}
                    </p>
                    <p className="text-xs text-ink-700">
                      제공기록지: {rc.sessionNoteLinked || rc.hasApprovedNote ? "승인 완료 연결됨" : "미작성/미승인"} ·
                      증빙: {rc.evidenceSummary || "미첨부"} · 요청: {rc.requestedByName}
                      {rc.decidedByName ? ` · 결정: ${rc.decidedByName}` : ""}
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/notes/${rc.appointmentId}`}
                        className="text-xs font-semibold text-sage-700 underline"
                      >
                        해당 회기 제공기록지 열기 →
                      </Link>
                    </div>
                    {isOwner && rc.status === "pending" ? (
                      <form action={decideRetroCaseAction} className="flex flex-wrap items-center gap-2 pt-1">
                        <input type="hidden" name="case_id" value={rc.id} />
                        <Input
                          name="evidence_summary"
                          defaultValue={rc.evidenceSummary}
                          placeholder="사유서·증빙 확인 메모"
                          className="h-9 max-w-xs text-xs"
                        />
                        <Input
                          name="decision_note"
                          placeholder="원장 승인/반려 메모"
                          className="h-9 max-w-xs text-xs"
                        />
                        <Button type="submit" name="decision" value="approved" size="sm">
                          원장 승인
                        </Button>
                        <Button type="submit" name="decision" value="rejected" size="sm" variant="outline">
                          반려
                        </Button>
                      </form>
                    ) : null}
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </div>
      ) : null}
    </div>
  );
}

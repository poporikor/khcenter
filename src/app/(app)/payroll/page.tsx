import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { StatusMessage } from "@/components/status-message";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireSession } from "@/lib/auth";
import {
  currentMonthKey,
  formatWon,
  isMonthKey,
  shiftMonthKey,
} from "@/lib/billing-rules";
import { formatDateOnly, formatDateTime } from "@/lib/format";
import { formatMessage } from "@/lib/i18n";
import { getRequestMessages } from "@/lib/i18n/server";
import { getPayrollOverview, getTherapistPayrollView } from "@/lib/payroll";
import type { PayMode, PayrollEventKind, PayrollPeriodStatus } from "@/lib/payroll-rules";
import { todayIso } from "@/lib/validation";
import {
  addPayrollEvent,
  addStaffShift,
  changePayrollPeriodStatus,
  createPayrollDispute,
  recordWorkAttendance,
  resolvePayrollDispute,
  syncPayrollPeriodAction,
  updatePayrollEvent,
  updateStatementExternalDeduction,
  verifyWorkAttendance,
} from "./actions";
import {
  AttendanceForm,
  DisputeCreateForm,
  DisputeResolveForm,
  ExternalDeductionForm,
  PayrollEventEditForm,
  PayrollEventForm,
  ShiftForm,
} from "./payroll-forms";

export const metadata: Metadata = { title: "치료사 급여 관리" };

const PAY_MODE_LABEL: Record<PayMode, string> = {
  per_session: "회기당 단가제",
  revenue_share: "매출 배분제",
  hourly: "시급제",
  mixed: "혼합제",
};

const PERIOD_STATUS_LABEL: Record<PayrollPeriodStatus, { label: string; variant: "info" | "warning" | "success" }> = {
  open: { label: "열림 (산출·편집)", variant: "info" },
  review: { label: "검토 중", variant: "warning" },
  closed: { label: "마감 완료 (불변)", variant: "success" },
};

const KIND_LABEL: Record<PayrollEventKind, string> = {
  session: "정규 회기",
  cancel: "당일취소(PE-01)",
  no_show: "노쇼(PE-01)",
  makeup: "보강",
  substitute: "대타(PE-03)",
  handover: "리퍼(PE-03)",
  hourly: "시급 근무",
  adjustment: "정정·상계",
};

const TABS = [
  { id: "summary", label: "치료사별 급여" },
  { id: "exceptions", label: "예외 원장(PE-01~04)" },
  { id: "attendance", label: "근무표·출퇴근" },
  { id: "statements", label: "확정 명세서" },
  { id: "disputes", label: "이의·정정" },
] as const;

type TabId = (typeof TABS)[number]["id"];

function SummaryStat({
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

export default async function PayrollPage({
  searchParams,
}: {
  searchParams: Promise<{
    month?: string;
    tab?: string;
    saved?: string;
    error?: string;
    created?: string;
    offsets?: string;
  }>;
}) {
  const session = await requireSession();
  if (session.role === "guardian") redirect("/");

  const { locale, messages: m } = await getRequestMessages();
  const params = await searchParams;
  const month = params.month && isMonthKey(params.month) ? params.month : currentMonthKey();
  const [year, monthNumber] = month.split("-");
  const monthText = formatMessage(m.common.monthLabel, { year, month: monthNumber });
  const today = todayIso();

  const savedBanner: Record<string, string> = {
    synced: `원장 후보를 산출했습니다 (신규 ${params.created ?? 0}건, 보강 상계 ${params.offsets ?? 0}건).`,
    event: "급여 원장 행을 추가했습니다.",
    updated: "급여 원장 행을 수정하고 감사로그에 기록했습니다.",
    review: "급여 기간을 검토 상태로 전환했습니다.",
    close: "급여 기간을 마감하고 치료사별 확정 명세를 발행했습니다.",
    reopen: "마감된 급여 기간을 재개했습니다(감사로그 기록 완료).",
    deduction: "명세서 외부 공제 참고값을 저장했습니다.",
    shift: "예정 근무표를 추가했습니다.",
    attendance: "출퇴근 기록을 저장했습니다.",
    verified: "출퇴근 확인 대기 건을 승인했습니다.",
    dispute: "이의 제기가 접수되었습니다.",
    resolved: "이의 처리 결과를 확정했습니다.",
  };

  const errorBanner: Record<string, string> = {
    closed: "마감된 기간은 자동 산출·수정할 수 없습니다. 정정 행을 추가하거나 원장이 마감 재개 후 작업하세요.",
    permission: "권한이 없습니다. 기간 마감·재개는 원장 권한이 필요합니다.",
    sync: "원장 후보 산출 중 오류가 발생했습니다.",
    status: "기간 상태를 변경하지 못했습니다.",
    attendance: "출퇴근 확인 처리 중 오류가 발생했습니다.",
    month: "조회할 월 형식이 올바르지 않습니다.",
  };

  const feedback = params.saved ? savedBanner[params.saved] : undefined;
  const errorMsg = params.error ? errorBanner[params.error] : undefined;

  // Therapist self-only view (RLS enforces own rows only)
  if (session.role === "therapist") {
    const view = await getTherapistPayrollView(session, month, { logView: true });
    const statusBadge = PERIOD_STATUS_LABEL[view.period.status];

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={statusBadge.variant}>{statusBadge.label}</Badge>
              <span className="text-sm text-ink-700">본인 급여·회기·근무 이력만 열람 가능</span>
            </div>
            <h1 className="mt-1 font-display text-3xl font-bold text-ink-900">내 급여 명세</h1>
            <p className="mt-1 text-sm tabular-nums text-ink-700">
              {monthText} · 마감일 {formatDateOnly(view.scheduleDates.closingDate, locale)} · 지급 예정일{" "}
              {formatDateOnly(view.scheduleDates.paydayDate, locale)}
            </p>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <Button asChild variant="outline" size="sm">
              <Link href={`/payroll?month=${shiftMonthKey(month, -1)}`}>이전 달</Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href={`/payroll?month=${currentMonthKey()}`}>이번 달</Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href={`/payroll?month=${shiftMonthKey(month, 1)}`}>다음 달</Link>
            </Button>
          </div>
        </div>

        {feedback ? <StatusMessage tone="success">{feedback}</StatusMessage> : null}
        {errorMsg ? <StatusMessage tone="error">{errorMsg}</StatusMessage> : null}

        <div className="grid gap-3 sm:grid-cols-3">
          <SummaryStat
            label="귀속월 기준 합계 (PE-04)"
            value={formatWon(view.summary.attributionTotal, locale)}
            hint={`회기·예외 ${view.events.filter((e) => e.attributionPeriod === `${month}-01`).length}건`}
            tone="info"
          />
          <SummaryStat
            label="결제월 기준 합계 (PE-04)"
            value={formatWon(view.summary.payPeriodTotal, locale)}
            hint="결제 기준 월 집계"
          />
          <SummaryStat
            label="확정 명세 총액"
            value={
              view.currentStatement
                ? formatWon(view.currentStatement.grossAmount, locale)
                : "마감 전"
            }
            hint={
              view.currentStatement
                ? `외부 공제 참고 ${formatWon(view.currentStatement.externalDeductionAmount, locale)}`
                : "원장 확정 후 명세 발행"
            }
            tone={view.currentStatement ? "sage" : "warning"}
          />
        </div>

        <Card>
          <CardHeader>
            <CardTitle>내 급여 원장 및 산출 근거 ({monthText})</CardTitle>
            <CardDescription>
              행마다 적용 시점 정책 스냅샷과 산출 근거 문장이 함께 표시됩니다.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {view.events.length === 0 ? (
              <p className="py-8 text-center text-base text-ink-700">
                이 기간에 기록된 급여 원장 행이 없습니다.
              </p>
            ) : (
              <ul className="divide-y divide-ivory-200">
                {view.events.map((ev) => (
                  <li key={ev.id} className="py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant={ev.settledAmount < 0 ? "warning" : "default"}>
                          {KIND_LABEL[ev.kind]}
                        </Badge>
                        <span className="font-medium text-ink-900">{ev.explanation}</span>
                      </div>
                      <span className="font-semibold tabular-nums text-ink-900">
                        {formatWon(ev.settledAmount, locale)}
                      </span>
                    </div>
                    <p className="mt-1 text-xs tabular-nums text-ink-700">
                      귀속 {ev.attributionPeriod.slice(0, 7)} · 결제 {ev.payPeriod.slice(0, 7)}
                      {ev.noteWarning ? ` · ⚠ ${ev.noteWarning}` : ""}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        {view.recentStatements.length > 0 ? (
          <Card>
            <CardHeader>
              <CardTitle>확정 발행 명세서 (최근 6개월)</CardTitle>
              <CardDescription>
                세금·4대보험·원천징수는 외부 세무·회계 처리 대상이며, 아래 공제액은 수기 참고값입니다.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ul className="divide-y divide-ivory-200">
                {view.recentStatements.map((st) => (
                  <li key={st.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div>
                      <p className="font-semibold tabular-nums text-ink-900">
                        {st.period.slice(0, 7)} 확정 명세
                      </p>
                      <p className="text-sm text-ink-700">
                        총액 {formatWon(st.grossAmount, locale)} · 외부 공제 참고{" "}
                        {formatWon(st.externalDeductionAmount, locale)} · 참고 실수령{" "}
                        {formatWon(st.netReferenceAmount, locale)}
                      </p>
                      {st.externalDeductionNote ? (
                        <p className="text-xs text-ink-700">{st.externalDeductionNote}</p>
                      ) : null}
                    </div>
                    <Badge variant="success">
                      발행 {formatDateOnly(st.issuedAt.toISOString().slice(0, 10), locale)}
                    </Badge>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        ) : null}

        <div className="grid gap-5 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>이의 제기</CardTitle>
              <CardDescription>
                명세나 특정 원장 행에 확인이 필요하면 사유를 남겨 원장에게 검토를 요청할 수 있습니다.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <DisputeCreateForm
                action={createPayrollDispute}
                month={month}
                periodId={view.period.id}
                events={view.events}
              />
              {view.disputes.length > 0 ? (
                <ul className="divide-y divide-ivory-200 pt-2 text-sm">
                  {view.disputes.map((d) => (
                    <li key={d.id} className="py-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <Badge
                          variant={
                            d.status === "accepted"
                              ? "success"
                              : d.status === "rejected"
                                ? "danger"
                                : "warning"
                          }
                        >
                          {d.status === "accepted"
                            ? "수용"
                            : d.status === "rejected"
                              ? "기각"
                              : "검토 대기"}
                        </Badge>
                        <span className="text-xs text-ink-700">
                          {formatDateTime(d.createdAt, locale)}
                        </span>
                      </div>
                      <p className="mt-1 text-ink-900">{d.body}</p>
                      {d.resolution ? (
                        <p className="mt-1 text-xs text-sage-700">처리 결과: {d.resolution}</p>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>내 출퇴근 · 보정 요청</CardTitle>
              <CardDescription>
                누락된 출퇴근은 사유를 입력해 보정 요청할 수 있으며, 원장 승인 후 확정됩니다.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <AttendanceForm
                action={recordWorkAttendance}
                month={month}
                today={today}
                therapistSelf
              />
              {view.attendance.length > 0 ? (
                <ul className="divide-y divide-ivory-200 pt-2 text-sm">
                  {view.attendance.map((att) => (
                    <li key={att.id} className="flex items-center justify-between gap-2 py-2">
                      <span>
                        {att.kind === "in" ? "출근" : "퇴근"} ·{" "}
                        {formatDateTime(att.occurredAt, locale)} ({att.source})
                      </span>
                      <Badge variant={att.verified ? "success" : "warning"}>
                        {att.verified ? "확인됨" : "승인 대기"}
                      </Badge>
                    </li>
                  ))}
                </ul>
              ) : null}
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  // Owner & Manager Admin View
  const rawTab = params.tab ?? "summary";
  const tab: TabId = TABS.some((t) => t.id === rawTab) ? (rawTab as TabId) : "summary";
  const data = await getPayrollOverview(session, month, { logView: true });
  const isOwner = session.role === "owner";
  const canClose = isOwner || (session.role === "manager" && data.policy.allowManagerClose);
  const isClosed = data.period.status === "closed";
  const statusBadge = PERIOD_STATUS_LABEL[data.period.status];
  const cancelEvents = data.events.filter((e) => e.kind === "cancel" || e.kind === "no_show");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={statusBadge.variant}>{statusBadge.label}</Badge>
            <Badge variant="neutral">
              정책 v{data.policy.version} · {PAY_MODE_LABEL[data.policy.payMode]}
            </Badge>
          </div>
          <h1 className="mt-1 font-display text-3xl font-bold text-ink-900">치료사 급여 관리</h1>
          <p className="mt-1 text-sm tabular-nums text-ink-700">
            {monthText} · 마감일 {formatDateOnly(data.scheduleDates.closingDate, locale)} · 지급일{" "}
            {formatDateOnly(data.scheduleDates.paydayDate, locale)} · 기본 축:{" "}
            {data.policy.defaultPeriodAxis === "pay" ? "결제월" : "귀속월"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="outline" size="sm">
            <Link href={`/payroll?month=${shiftMonthKey(month, -1)}&tab=${tab}`}>이전 달</Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href={`/payroll?month=${currentMonthKey()}&tab=${tab}`}>이번 달</Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href={`/payroll?month=${shiftMonthKey(month, 1)}&tab=${tab}`}>다음 달</Link>
          </Button>
          <Button asChild size="sm">
            <Link href="/payroll/settings">급여 기준 설정</Link>
          </Button>
        </div>
      </div>

      {feedback ? <StatusMessage tone="success">{feedback}</StatusMessage> : null}
      {errorMsg ? <StatusMessage tone="error">{errorMsg}</StatusMessage> : null}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <SummaryStat
          label="귀속월 총 지급 예정 (PE-04)"
          value={formatWon(data.totals.attributionTotal, locale)}
          hint={`치료사 ${data.staffSummaries.length}명`}
          tone="info"
        />
        <SummaryStat
          label="결제월 기준 합계 (PE-04)"
          value={formatWon(data.totals.payPeriodTotal, locale)}
          hint="귀속월과 결제월 분리 집계"
        />
        <SummaryStat
          label="예외 원장 (PE-01~03)"
          value={`${data.totals.exceptionCount}건`}
          hint="취소·노쇼·보강상계·대타·정정"
          tone={data.totals.exceptionCount > 0 ? "warning" : "sage"}
        />
        <SummaryStat
          label="확인 필요 (이의·출퇴근 이상)"
          value={`${data.totals.openDisputeCount + data.totals.anomalyCount}건`}
          hint={`미처리 이의 ${data.totals.openDisputeCount}건 · 출퇴근 이상 ${data.totals.anomalyCount}건`}
          tone={data.totals.openDisputeCount + data.totals.anomalyCount > 0 ? "warning" : "sage"}
        />
      </div>

      {/* Period Actions Toolbar */}
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 py-4">
          <div className="text-sm text-ink-700">
            {isClosed ? (
              <span>
                <strong className="text-ink-900">마감 완료:</strong> 과거 원장 행 수정(UPDATE)·삭제는 DB 트리거로 차단됩니다. 마감 후 수정은 정정(adjustment) 행으로만 추가합니다.
              </span>
            ) : (
              <span>
                완료·취소·노쇼 회기와 출퇴근 기록에서 급여 원장 후보를 자동 산출하고, 근거 문장을 확인한 뒤 원장이 마감·명세를 발행합니다.
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {!isClosed ? (
              <form action={syncPayrollPeriodAction}>
                <input type="hidden" name="month" value={month} />
                <Button type="submit" variant="outline" size="sm">
                  원장 후보 산출
                </Button>
              </form>
            ) : null}

            {data.period.status === "open" ? (
              <form action={changePayrollPeriodStatus}>
                <input type="hidden" name="month" value={month} />
                <input type="hidden" name="action" value="review" />
                <Button type="submit" variant="outline" size="sm">
                  검토 상태로 전환
                </Button>
              </form>
            ) : null}

            {!isClosed && canClose ? (
              <form action={changePayrollPeriodStatus}>
                <input type="hidden" name="month" value={month} />
                <input type="hidden" name="action" value="close" />
                <Button type="submit" size="sm">
                  기간 마감 · 명세 발행
                </Button>
              </form>
            ) : null}

            {isClosed && isOwner ? (
              <form action={changePayrollPeriodStatus}>
                <input type="hidden" name="month" value={month} />
                <input type="hidden" name="action" value="reopen" />
                <input type="hidden" name="note" value="원장 마감 재개" />
                <Button type="submit" variant="outline" size="sm">
                  마감 재개 (원장 전용)
                </Button>
              </form>
            ) : null}
          </div>
        </CardContent>
      </Card>

      {/* Tabs */}
      <nav aria-label="급여 관리 탭" className="flex flex-wrap gap-2 border-b border-ivory-300 pb-3">
        {TABS.map((item) => {
          const active = tab === item.id;
          return (
            <Link
              key={item.id}
              href={`/payroll?month=${month}&tab=${item.id}`}
              aria-current={active ? "page" : undefined}
              className={`rounded-full px-4 py-2 text-sm font-semibold transition-colors ${
                active
                  ? "bg-sage-600 text-white"
                  : "bg-ivory-100 text-ink-700 hover:bg-sage-100 hover:text-sage-700"
              }`}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>

      {/* Tab 1: Therapist Summary */}
      {tab === "summary" ? (
        <div className="space-y-5">
          {data.heldAppointments.length > 0 ? (
            <div className="rounded-xl border border-warning-ink/25 bg-warning-bg p-4 text-sm text-warning-ink">
              <p className="font-semibold">
                일지 승인 조건 ON — 일지 미승인으로 지급 보류된 회기 {data.heldAppointments.length}건
              </p>
              <ul className="mt-1 space-y-1">
                {data.heldAppointments.map((h) => (
                  <li key={h.appointmentId}>
                    {h.staffName} · {h.clientName} · {formatDateTime(h.startAt, locale)} (예정{" "}
                    {formatWon(h.expectedAmount, locale)})
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {data.staffSummaries.length === 0 ? (
            <Card>
              <CardContent className="py-10 text-center text-base text-ink-700">
                표시할 치료사 급여 데이터가 없습니다. 상단의 &ldquo;원장 후보 산출&rdquo;을 눌러 회기·출퇴근에서 후보를 생성해 보세요.
              </CardContent>
            </Card>
          ) : (
            data.staffSummaries.map((staff) => (
              <Card key={staff.staffId}>
                <CardHeader>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <CardTitle className="text-xl">{staff.staffName}</CardTitle>
                      <Badge variant="neutral">{PAY_MODE_LABEL[staff.payMode]}</Badge>
                      {staff.noteWarningCount > 0 ? (
                        <Badge variant="warning">일지 미승인 경고 {staff.noteWarningCount}건</Badge>
                      ) : null}
                      {staff.statement ? <Badge variant="success">명세 발행됨</Badge> : null}
                    </div>
                    <div className="text-right">
                      <p className="text-xs text-ink-700">귀속월 합계</p>
                      <p className="text-2xl font-bold tabular-nums text-ink-900">
                        {formatWon(staff.summary.attributionTotal, locale)}
                      </p>
                    </div>
                  </div>
                  <CardDescription className="tabular-nums">
                    결제월 합계 {formatWon(staff.summary.payPeriodTotal, locale)}
                    {staff.summary.deferredToOtherPayPeriod !== 0
                      ? ` · 타 결제월 이연 ${formatWon(staff.summary.deferredToOtherPayPeriod, locale)}`
                      : ""}
                    {staff.summary.carriedFromOtherAttribution !== 0
                      ? ` · 타 귀속월 결제 ${formatWon(staff.summary.carriedFromOtherAttribution, locale)}`
                      : ""}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <details open={staff.events.length <= 8} className="rounded-lg border border-ivory-200 p-3">
                    <summary className="cursor-pointer text-sm font-semibold text-sage-700">
                      산출 근거 문장 펼치기 ({staff.events.length}건)
                    </summary>
                    {staff.events.length === 0 ? (
                      <p className="mt-2 text-sm text-ink-700">기록된 원장 행이 없습니다.</p>
                    ) : (
                      <ul className="mt-3 divide-y divide-ivory-200">
                        {staff.events.map((ev) => (
                          <li key={ev.id} className="py-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <Badge variant={ev.settledAmount < 0 ? "warning" : "default"}>
                                  {KIND_LABEL[ev.kind]}
                                </Badge>
                                <span className="text-sm font-medium text-ink-900">
                                  {ev.explanation}
                                </span>
                              </div>
                              <span className="text-sm font-semibold tabular-nums text-ink-900">
                                {formatWon(ev.settledAmount, locale)}
                              </span>
                            </div>
                            <p className="mt-1 text-xs tabular-nums text-ink-700">
                              귀속 {ev.attributionPeriod.slice(0, 7)} · 결제 {ev.payPeriod.slice(0, 7)}
                              {ev.originalStaffName ? ` · 원담당 ${ev.originalStaffName}` : ""}
                              {ev.offsetOfEventId ? " · PE-02 취소수당 상계" : ""}
                              {ev.noteWarning ? ` · ⚠ ${ev.noteWarning}` : ""}
                            </p>
                            {!isClosed && isOwner ? (
                              <details className="mt-1.5">
                                <summary className="cursor-pointer text-xs font-semibold text-sage-700">
                                  마감 전 원장 행 수정 (감사로그 기록)
                                </summary>
                                <PayrollEventEditForm
                                  action={updatePayrollEvent}
                                  event={ev}
                                  month={month}
                                />
                              </details>
                            ) : null}
                          </li>
                        ))}
                      </ul>
                    )}
                  </details>
                </CardContent>
              </Card>
            ))
          )}

          {/* Post-close adjustment or manual ledger addition */}
          <Card>
            <CardHeader>
              <CardTitle>{isClosed ? "마감 후 정정 행 추가 (원장 전용)" : "수동 원장 / 정정 행 추가"}</CardTitle>
              <CardDescription>
                {isClosed
                  ? "과거 행은 변경하지 않고 사유가 담긴 정정(adjustment) 행을 새로 추가합니다."
                  : "대타·리퍼(PE-03), 취소·노쇼 상계(PE-02), 커스텀 수당·차감을 직접 추가할 수 있습니다."}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {isClosed && !isOwner ? (
                <p className="text-sm text-ink-700">마감 후 정정 행 추가는 원장 권한이 필요합니다.</p>
              ) : (
                <PayrollEventForm
                  action={addPayrollEvent}
                  staffMembers={data.staffMembers}
                  month={month}
                  isClosed={isClosed}
                  cancelEvents={cancelEvents}
                />
              )}
            </CardContent>
          </Card>

          {/* Recent Payroll Audit Trail */}
          <Card>
            <CardHeader>
              <CardTitle>최근 급여 감사 로그</CardTitle>
              <CardDescription>
                정책 변경·원장 수정·마감·재개·명세 발행·열람 이력이 자동 기록됩니다.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {data.auditLogs.length === 0 ? (
                <p className="text-sm text-ink-700">기록된 감사 로그가 없습니다.</p>
              ) : (
                <ul className="divide-y divide-ivory-200 text-sm">
                  {data.auditLogs.map((log) => (
                    <li key={log.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                      <div>
                        <span className="font-semibold text-ink-900">{log.actorName}</span>{" "}
                        <Badge variant="neutral">{log.action}</Badge>{" "}
                        <span className="text-ink-700">{log.summary}</span>
                      </div>
                      <span className="text-xs tabular-nums text-ink-700">
                        {formatDateTime(log.createdAt, locale)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      ) : null}

      {/* Tab 2: Exceptions PE-01..PE-04 */}
      {tab === "exceptions" ? (
        <div className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle>예외 원장 모아보기 (PE-01~04)</CardTitle>
              <CardDescription>
                당일취소·노쇼(PE-01), 보강 상계(PE-02), 대타·리퍼 귀속(PE-03), 귀속월·결제월 분리(PE-04), 정정 행을 한눈에 검토합니다.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {data.exceptions.length === 0 ? (
                <p className="py-8 text-center text-base text-ink-700">
                  이 기간에 예외 원장 행이 없습니다.
                </p>
              ) : (
                <ul className="divide-y divide-ivory-200">
                  {data.exceptions.map((ev) => (
                    <li key={ev.id} className="py-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-ink-900">{ev.staffName}</span>
                          <Badge variant={ev.settledAmount < 0 ? "warning" : "info"}>
                            {KIND_LABEL[ev.kind]}
                          </Badge>
                          <span className="text-sm text-ink-900">{ev.explanation}</span>
                        </div>
                        <span className="font-semibold tabular-nums text-ink-900">
                          {formatWon(ev.settledAmount, locale)}
                        </span>
                      </div>
                      <p className="mt-1 text-xs tabular-nums text-ink-700">
                        귀속 {ev.attributionPeriod.slice(0, 7)} · 결제 {ev.payPeriod.slice(0, 7)}
                        {ev.originalStaffName ? ` · 원담당 ${ev.originalStaffName}` : ""}
                        {ev.offsetOfEventId ? " · 상계 연결됨(1회 한정)" : ""}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>예외 · 정정 원장 직접 등록</CardTitle>
              <CardDescription>
                대타·리퍼 귀속, 보강 상계, 커스텀 수당·차감을 등록합니다.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <PayrollEventForm
                action={addPayrollEvent}
                staffMembers={data.staffMembers}
                month={month}
                isClosed={isClosed}
                cancelEvents={cancelEvents}
              />
            </CardContent>
          </Card>
        </div>
      ) : null}

      {/* Tab 3: Shifts & Attendance */}
      {tab === "attendance" ? (
        <div className="space-y-5">
          {data.anomalies.length > 0 ? (
            <div className="rounded-xl border border-warning-ink/25 bg-warning-bg p-4 text-sm text-warning-ink">
              <p className="font-semibold">출퇴근 이상·확인 필요 {data.anomalies.length}건 (§9)</p>
              <ul className="mt-1 space-y-1">
                {data.anomalies.map((item, idx) => (
                  <li key={idx}>
                    [{item.dateKey}] {item.detail}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="grid gap-5 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>예정 근무표 추가</CardTitle>
                <CardDescription>시급·지각·근무표 밖 이상 탐지의 기준입니다.</CardDescription>
              </CardHeader>
              <CardContent>
                <ShiftForm
                  action={addStaffShift}
                  staffMembers={data.staffMembers}
                  month={month}
                  today={today}
                />
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>출퇴근 기록 · 수동 보정</CardTitle>
                <CardDescription>
                  얼굴인식 신뢰도 85% 미만은 자동 확정하지 않고 확인 대기로 표시됩니다. 수동 보정은 사유가 필수입니다.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <AttendanceForm
                  action={recordWorkAttendance}
                  staffMembers={data.staffMembers}
                  month={month}
                  today={today}
                />
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>예정 근무표 ({data.shifts.length}건)</CardTitle>
              </CardHeader>
              <CardContent>
                {data.shifts.length === 0 ? (
                  <p className="text-sm text-ink-700">등록된 예정 근무표가 없습니다.</p>
                ) : (
                  <ul className="divide-y divide-ivory-200 text-sm">
                    {data.shifts.map((sh) => (
                      <li key={sh.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                        <div>
                          <span className="font-semibold text-ink-900">{sh.staffName}</span>{" "}
                          <Badge variant="neutral">{sh.kind}</Badge>
                          <p className="text-xs tabular-nums text-ink-700">
                            {formatDateTime(sh.startsAt, locale)} ~ {formatDateTime(sh.endsAt, locale)}
                            {sh.note ? ` · ${sh.note}` : ""}
                          </p>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>실제 출퇴근 기록 ({data.attendance.length}건)</CardTitle>
              </CardHeader>
              <CardContent>
                {data.attendance.length === 0 ? (
                  <p className="text-sm text-ink-700">기록된 출퇴근이 없습니다.</p>
                ) : (
                  <ul className="divide-y divide-ivory-200 text-sm">
                    {data.attendance.map((att) => (
                      <li key={att.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                        <div>
                          <span className="font-semibold text-ink-900">{att.staffName}</span>{" "}
                          <Badge variant={att.kind === "in" ? "info" : "neutral"}>
                            {att.kind === "in" ? "출근" : "퇴근"}
                          </Badge>{" "}
                          <Badge variant={att.verified ? "success" : "warning"}>
                            {att.verified ? "확정" : "확인 필요"}
                          </Badge>
                          <p className="mt-0.5 text-xs tabular-nums text-ink-700">
                            {formatDateTime(att.occurredAt, locale)} · {att.source}
                            {att.confidence !== null ? ` · 신뢰도 ${Math.round(att.confidence * 100)}%` : ""}
                            {att.adjustReason ? ` · 사유: ${att.adjustReason}` : ""}
                          </p>
                        </div>
                        {!att.verified ? (
                          <form action={verifyWorkAttendance}>
                            <input type="hidden" name="attendance_id" value={att.id} />
                            <input type="hidden" name="month" value={month} />
                            <Button type="submit" size="sm" variant="outline">
                              확인 승인
                            </Button>
                          </form>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      ) : null}

      {/* Tab 4: Statements */}
      {tab === "statements" ? (
        <div className="space-y-4">
          <div className="rounded-xl border border-ivory-300 bg-ivory-100 p-4 text-sm text-ink-700">
            <strong>범위 안내 (§6):</strong> 이 시스템은 지급액(세전 총액) 계산과 근거 제시까지만 담당합니다. 세금·4대보험·원천징수·퇴직금·근로자성 판단은 범위 밖이며, 외부 회계·세무 처리 값을 참고용으로 수기 입력할 수 있습니다.
          </div>

          {data.statements.length === 0 ? (
            <Card>
              <CardContent className="py-10 text-center text-base text-ink-700">
                아직 발행된 확정 명세서가 없습니다. 상단에서 &ldquo;기간 마감 · 명세 발행&rdquo;을 실행하면 스냅샷이 생성됩니다.
              </CardContent>
            </Card>
          ) : (
            data.statements.map((st) => (
              <Card key={st.id}>
                <CardHeader>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <CardTitle>{st.staffName} · {st.period.slice(0, 7)} 지급 명세서</CardTitle>
                    <Badge variant="success">
                      발행 {formatDateTime(st.issuedAt, locale)}
                    </Badge>
                  </div>
                  <CardDescription className="tabular-nums">
                    귀속월 합계 {formatWon(st.breakdown?.attributionTotal ?? st.grossAmount, locale)} ·
                    결제월 합계 {formatWon(st.breakdown?.payPeriodTotal ?? st.grossAmount, locale)}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <dl className="grid gap-3 text-sm sm:grid-cols-3">
                    <div className="rounded-lg border border-ivory-200 bg-sage-25 p-3">
                      <dt className="text-xs text-ink-700">지급 총액 (gross_amount)</dt>
                      <dd className="mt-0.5 text-xl font-bold tabular-nums text-ink-900">
                        {formatWon(st.grossAmount, locale)}
                      </dd>
                    </div>
                    <div className="rounded-lg border border-ivory-200 bg-ivory-100 p-3">
                      <dt className="text-xs text-ink-700">외부 공제 참고 (수기)</dt>
                      <dd className="mt-0.5 text-xl font-semibold tabular-nums text-ink-900">
                        {formatWon(st.externalDeductionAmount, locale)}
                      </dd>
                    </div>
                    <div className="rounded-lg border border-ivory-200 bg-info-bg p-3">
                      <dt className="text-xs text-ink-700">참고 차감 후 금액</dt>
                      <dd className="mt-0.5 text-xl font-bold tabular-nums text-ink-900">
                        {formatWon(st.netReferenceAmount, locale)}
                      </dd>
                    </div>
                  </dl>
                  <p className="text-xs text-ink-700">{st.externalDeductionNote}</p>

                  {isOwner ? (
                    <ExternalDeductionForm
                      action={updateStatementExternalDeduction}
                      statementId={st.id}
                      month={month}
                      amount={st.externalDeductionAmount}
                      note={st.externalDeductionNote}
                    />
                  ) : null}
                </CardContent>
              </Card>
            ))
          )}
        </div>
      ) : null}

      {/* Tab 5: Disputes */}
      {tab === "disputes" ? (
        <div className="space-y-4">
          {data.disputes.length === 0 ? (
            <Card>
              <CardContent className="py-10 text-center text-base text-ink-700">
                접수된 급여 이의가 없습니다.
              </CardContent>
            </Card>
          ) : (
            data.disputes.map((dispute) => (
              <Card key={dispute.id}>
                <CardHeader>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <CardTitle className="text-lg">{dispute.staffName}</CardTitle>
                      <Badge
                        variant={
                          dispute.status === "accepted"
                            ? "success"
                            : dispute.status === "rejected"
                              ? "danger"
                              : "warning"
                        }
                      >
                        {dispute.status === "accepted"
                          ? "수용됨"
                          : dispute.status === "rejected"
                            ? "기각됨"
                            : "검토 대기"}
                      </Badge>
                    </div>
                    <span className="text-xs tabular-nums text-ink-700">
                      {formatDateTime(dispute.createdAt, locale)}
                    </span>
                  </div>
                  {dispute.eventExplanation ? (
                    <CardDescription>관련 원장: {dispute.eventExplanation}</CardDescription>
                  ) : null}
                </CardHeader>
                <CardContent>
                  <p className="text-base text-ink-900">{dispute.body}</p>
                  {dispute.resolution ? (
                    <p className="mt-2 rounded-lg bg-sage-50 px-3 py-2 text-sm text-sage-700">
                      처리 결과 ({dispute.resolvedByName ?? "원장"}): {dispute.resolution}
                    </p>
                  ) : null}
                  {dispute.status === "open" && isOwner ? (
                    <DisputeResolveForm
                      action={resolvePayrollDispute}
                      disputeId={dispute.id}
                      month={month}
                    />
                  ) : null}
                </CardContent>
              </Card>
            ))
          )}
        </div>
      ) : null}
    </div>
  );
}

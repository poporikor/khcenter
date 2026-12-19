"use client";

import { useActionState } from "react";
import { FieldError } from "@/components/form-error";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import type {
  AuditExportPackageRecord,
  AuditStaffMember,
  OrgProfileRecord,
} from "@/lib/audit-package";
import { AUDIT_TEMPLATE_LIST } from "@/lib/audit-templates";
import type { ServiceType } from "@/lib/services";
import type { FormState } from "@/lib/validation";

function FormErrorBanner({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p
      role="alert"
      className="rounded-lg border border-destructive/30 bg-danger-bg px-4 py-3 text-sm text-danger-ink"
    >
      {message}
    </p>
  );
}

export function GeneratePackageForm({
  action,
  periodStart,
  periodEnd,
  serviceTypes,
  selectedServiceTypeIds,
  incompleteCount,
}: {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  periodStart: string;
  periodEnd: string;
  serviceTypes: ServiceType[];
  selectedServiceTypeIds: string[];
  incompleteCount: number;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const errors = state.errors ?? {};

  return (
    <form action={formAction} className="space-y-4">
      <FormErrorBanner message={errors.form} />
      {incompleteCount > 0 ? (
        <p className="rounded-lg border border-warning-ink/25 bg-warning-bg px-4 py-2.5 text-sm font-medium text-warning-ink">
          현재 누락·경고 항목이 {incompleteCount}건 있습니다. 점검표 보완 후 출력하는 것을 권장하지만, 사전 점검용 패키지는 지금도 생성할 수 있습니다.
        </p>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-1.5 sm:col-span-3">
          <Label htmlFor="pkg-title">패키지 제목</Label>
          <Input
            id="pkg-title"
            name="title"
            defaultValue={`지도점검 감사 패키지 (${periodStart}~${periodEnd})`}
            maxLength={200}
            required
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="pkg-start">점검 시작일</Label>
          <Input id="pkg-start" name="period_start" type="date" defaultValue={periodStart} required />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="pkg-end">점검 종료일</Label>
          <Input id="pkg-end" name="period_end" type="date" defaultValue={periodEnd} required />
        </div>
        <div className="flex items-end">
          <label className="flex min-h-11 items-center gap-2 text-sm text-ink-900">
            <input type="checkbox" name="mask_pii" value="on" defaultChecked className="size-4 accent-sage-600" />
            아동·보호자 성명 마스킹 적용
          </label>
        </div>
      </div>

      <div className="space-y-1.5">
        <p className="text-sm font-medium text-ink-700">대상 사업 (미선택 시 전체 6종 포함)</p>
        <div className="flex flex-wrap gap-2">
          {serviceTypes.map((st) => (
            <label
              key={st.id}
              className="flex min-h-10 cursor-pointer items-center gap-2 rounded-full border border-ivory-300 bg-white px-3 text-sm text-ink-900 has-[:checked]:border-sage-600 has-[:checked]:bg-sage-100 has-[:checked]:text-sage-800"
            >
              <input
                type="checkbox"
                name="service_type_ids"
                value={st.id}
                defaultChecked={selectedServiceTypeIds.includes(st.id)}
                className="size-4 accent-sage-600"
              />
              {st.name}
            </label>
          ))}
        </div>
      </div>

      <Button type="submit" disabled={pending}>
        {pending ? "별표 2 ZIP 패키지 생성 중…" : "별표 2 감사 패키지 ZIP 생성 (AU-03)"}
      </Button>
    </form>
  );
}

export function ShareLinkForm({
  action,
  packages,
  defaultLabel,
}: {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  packages: AuditExportPackageRecord[];
  defaultLabel: string;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const readyPackages = packages.filter((p) => p.status === "ready");
  if (readyPackages.length === 0) {
    return (
      <p className="text-sm text-ink-700">
        먼저 감사 패키지를 1건 이상 생성하면 점검관용 기간제 읽기전용 링크를 발급할 수 있습니다.
      </p>
    );
  }
  return (
    <form action={formAction} className="space-y-3">
      <FormErrorBanner message={state.errors?.form} />
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-1.5">
          <Label htmlFor="share-pkg">대상 패키지</Label>
          <Select id="share-pkg" name="package_id" defaultValue={readyPackages[0]?.id}>
            {readyPackages.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="share-label">링크 용도 메모</Label>
          <Input id="share-label" name="label" defaultValue={defaultLabel} maxLength={120} required />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="share-days">유효 기간(일, 1~30)</Label>
          <Input id="share-days" name="valid_days" type="number" min={1} max={30} defaultValue={7} required />
        </div>
      </div>
      <Button type="submit" variant="outline" disabled={pending}>
        {pending ? "발급 중…" : "점검관 읽기전용 링크 발급 (원장 전용 · AU-10)"}
      </Button>
    </form>
  );
}

export function HrDocumentForm({
  action,
  staffMembers,
  today,
}: {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  staffMembers: AuditStaffMember[];
  today: string;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const errors = state.errors ?? {};

  return (
    <form action={formAction} className="space-y-4">
      <FormErrorBanner message={errors.form} />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <div className="space-y-1.5">
          <Label htmlFor="hr-staff">대상 종사자</Label>
          <Select id="hr-staff" name="staff_id" defaultValue={staffMembers[0]?.userId ?? ""}>
            {staffMembers.map((s) => (
              <option key={s.userId} value={s.userId}>
                {s.name} ({s.role})
              </option>
            ))}
          </Select>
          <FieldError message={errors.staffId} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="hr-type">서류 유형 (별표 2 나·다·아·4)</Label>
          <Select id="hr-type" name="doc_type" defaultValue="license">
            <option value="hr_card">인사카드</option>
            <option value="employment_contract">근로(위촉)계약서</option>
            <option value="license">자격증</option>
            <option value="social_insurance">4대보험 가입서류</option>
            <option value="liability_insurance">배상책임보험</option>
            <option value="training">보수교육·법정의무교육</option>
            <option value="criminal_check">범죄·아동·장애인학대 전력조회</option>
            <option value="health_check">건강검진 확인서</option>
            <option value="certificate">경력·재직 증명서</option>
            <option value="staff_roster">제공인력 명부</option>
            <option value="other">기타</option>
          </Select>
          <FieldError message={errors.docType} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="hr-title">서류 제목</Label>
          <Input id="hr-title" name="title" placeholder="예: 언어재활사 1급 자격증 사본" maxLength={200} required />
          <FieldError message={errors.title} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="hr-issuer">발급 기관</Label>
          <Input id="hr-issuer" name="issuer" placeholder="예: 보건복지부 / 국민건강보험공단" maxLength={120} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="hr-issued">발급일</Label>
          <Input id="hr-issued" name="issued_on" type="date" defaultValue={today} />
          <FieldError message={errors.issuedOn} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="hr-expires">만료일 (D-30·D-7 알림 기준)</Label>
          <Input id="hr-expires" name="expires_on" type="date" />
          <FieldError message={errors.expiresOn} />
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="flex min-h-11 items-center gap-2 text-sm text-ink-900">
          <input type="checkbox" name="pii_masked_confirmed" defaultChecked className="size-4 accent-sage-600" />
          주민등록번호 뒷자리 등 고유식별정보 마스킹 완료 확인
        </label>
        <Button type="submit" disabled={pending}>
          {pending ? "등록 중…" : "인사·기관 서류 등록"}
        </Button>
      </div>
    </form>
  );
}

export function OrgProfileForm({
  action,
  profile,
}: {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  profile: OrgProfileRecord | null;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="space-y-4">
      <FormErrorBanner message={state.errors?.form ?? state.errors?.orgName} />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <div className="space-y-1.5">
          <Label htmlFor="org-name">제공기관명</Label>
          <Input id="org-name" name="org_name" defaultValue={profile?.orgName ?? ""} required />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="org-rep">대표자(기관장)</Label>
          <Input id="org-rep" name="representative_name" defaultValue={profile?.representativeName ?? ""} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="org-prov">제공기관 지정번호</Label>
          <Input id="org-prov" name="provider_reg_no" defaultValue={profile?.providerRegNo ?? ""} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="org-biz">사업자등록번호</Label>
          <Input id="org-biz" name="business_reg_no" defaultValue={profile?.businessRegNo ?? ""} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="org-muni">지정 지자체</Label>
          <Input id="org-muni" name="designated_municipality" defaultValue={profile?.designatedMunicipality ?? ""} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="org-template">관할 지자체 자체 점검표</Label>
          <Select
            id="org-template"
            name="checklist_template_code"
            defaultValue={profile?.checklistTemplateCode ?? "jeju_2026"}
          >
            {AUDIT_TEMPLATE_LIST.map((tpl) => (
              <option key={tpl.code} value={tpl.code}>
                {tpl.municipalityLabel} ({tpl.guidelineYear})
              </option>
            ))}
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="org-phone">대표 연락처</Label>
          <Input id="org-phone" name="phone" defaultValue={profile?.phone ?? ""} />
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="org-addr">소재지</Label>
          <Input id="org-addr" name="address" defaultValue={profile?.address ?? ""} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="org-open">개원일</Label>
          <Input id="org-open" name="opened_on" type="date" defaultValue={profile?.openedOn ?? ""} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="org-area">시설 면적(㎡)</Label>
          <Input id="org-area" name="facility_area_sqm" type="number" step="0.01" defaultValue={profile?.facilityAreaSqm ?? ""} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="org-rooms">치료실 수</Label>
          <Input id="org-rooms" name="therapy_room_count" type="number" min={0} defaultValue={profile?.therapyRoomCount ?? 0} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="org-des-exp">기관 지정 만료일</Label>
          <Input id="org-des-exp" name="designation_expires_on" type="date" defaultValue={profile?.designationExpiresOn ?? ""} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="org-ins-car">배상책임보험사</Label>
          <Input id="org-ins-car" name="liability_insurance_carrier" defaultValue={profile?.liabilityInsuranceCarrier ?? ""} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="org-ins-no">배상보험 증권번호</Label>
          <Input id="org-ins-no" name="liability_insurance_policy_no" defaultValue={profile?.liabilityInsurancePolicyNo ?? ""} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="org-ins-exp">배상보험 만료일 (D-30 알림)</Label>
          <Input id="org-ins-exp" name="liability_insurance_expires_on" type="date" defaultValue={profile?.liabilityInsuranceExpiresOn ?? ""} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="org-insp">다음 정기 지도·점검 예정일 (OWN-10)</Label>
          <Input id="org-insp" name="next_inspection_on" type="date" defaultValue={profile?.nextInspectionOn ?? ""} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="org-qeval">2027 품질평가 예정일 (OWN-10)</Label>
          <Input id="org-qeval" name="quality_eval_on" type="date" defaultValue={profile?.qualityEvalOn ?? "2027-06-30"} />
        </div>
      </div>
      <Button type="submit" disabled={pending}>
        {pending ? "저장 중…" : "기관 일반현황·보험·점검 일정 저장"}
      </Button>
    </form>
  );
}

export function SafetyLogForm({
  action,
  today,
}: {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  today: string;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="space-y-3">
      <FormErrorBanner message={state.errors?.form} />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-1.5">
          <Label htmlFor="safe-cat">점검 구분</Label>
          <Select id="safe-cat" name="category" defaultValue="fire_safety">
            <option value="fire_safety">소방·소화기 점검</option>
            <option value="facility_inspection">시설 안전 점검</option>
            <option value="sanitation">방역·소독</option>
            <option value="evacuation_drill">비상 대피 훈련</option>
            <option value="cctv_privacy">CCTV·개인정보 물리보안</option>
            <option value="equipment_safety">교구·장비 안전</option>
            <option value="other">기타</option>
          </Select>
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="safe-title">점검 제목</Label>
          <Input id="safe-title" name="title" placeholder="예: 2026 하반기 소방시설 자체 점검" required />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="safe-date">점검일</Label>
          <Input id="safe-date" name="inspected_on" type="date" defaultValue={today} required />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="safe-cycle">점검 주기(일, 반기=180)</Label>
          <Input id="safe-cycle" name="cycle_days" type="number" min={1} max={1825} defaultValue={180} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="safe-result">점검 결과</Label>
          <Select id="safe-result" name="result" defaultValue="pass">
            <option value="pass">적합</option>
            <option value="fix_needed">보완 필요</option>
            <option value="resolved">조치 완료</option>
          </Select>
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="safe-find">점검 내용 / 지적 사항</Label>
          <Input id="safe-find" name="findings" placeholder="소화기 압력·비상구 유도등 정상 또는 보완 사항" />
        </div>
      </div>
      <Button type="submit" disabled={pending}>
        {pending ? "등록 중…" : "시설·안전 점검 일지 등록 (AU-05)"}
      </Button>
    </form>
  );
}

export function CaseMeetingForm({
  action,
  clients,
  today,
}: {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  clients: { id: string; name: string }[];
  today: string;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="space-y-3">
      <FormErrorBanner message={state.errors?.form} />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <div className="space-y-1.5">
          <Label htmlFor="cm-type">회의 구분</Label>
          <Select id="cm-type" name="meeting_type" defaultValue="regular_case">
            <option value="regular_case">월간 정기 사례회의</option>
            <option value="individual_case">개별 사례회의</option>
            <option value="supervision">슈퍼비전</option>
            <option value="self_evaluation">기관 자체평가</option>
            <option value="external_coordination">외부 연계 회의</option>
          </Select>
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="cm-title">회의 제목</Label>
          <Input id="cm-title" name="title" placeholder="예: 2026년 12월 정기 사례회의" required />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="cm-date">회의 일자</Label>
          <Input id="cm-date" name="held_date" type="date" defaultValue={today} required />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="cm-client">주요 대상 아동(선택)</Label>
          <Select id="cm-client" name="client_id" defaultValue="">
            <option value="">전체/복수 아동</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="cm-part">참석자 (쉼표 구분)</Label>
          <Input id="cm-part" name="participant_names" placeholder="김원장, 박치료, 최치료" />
        </div>
        <div className="space-y-1.5 sm:col-span-3">
          <Label htmlFor="cm-summary">논의 내용</Label>
          <Input id="cm-summary" name="discussion_summary" placeholder="사례 검토 내용 및 치료 목표 논의" required />
        </div>
        <div className="space-y-1.5 sm:col-span-3">
          <Label htmlFor="cm-dec">결정 사항 및 후속 조치</Label>
          <Input id="cm-dec" name="decisions" placeholder="다음 회기 반영 계획·6개월 평가 준비" />
        </div>
      </div>
      <Button type="submit" disabled={pending}>
        {pending ? "저장 중…" : "사례회의록 초안 등록 (AU-07)"}
      </Button>
    </form>
  );
}

export function SatisfactionSurveyForm({
  action,
  serviceTypes,
}: {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  serviceTypes: ServiceType[];
}) {
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="space-y-3">
      <FormErrorBanner message={state.errors?.form} />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-1.5">
          <Label htmlFor="sv-period">조사 기간 코드</Label>
          <Input id="sv-period" name="survey_period" defaultValue="2026-H2" required />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="sv-target">조사 대상</Label>
          <Select id="sv-target" name="target" defaultValue="guardian">
            <option value="guardian">보호자(이용자)</option>
            <option value="staff">제공인력(치료사)</option>
            <option value="environment">시설·환경</option>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="sv-svc">사업(선택)</Label>
          <Select id="sv-svc" name="service_type_id" defaultValue="">
            <option value="">센터 전체</option>
            {serviceTypes.map((st) => (
              <option key={st.id} value={st.id}>
                {st.name}
              </option>
            ))}
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="sv-score">평균 평점 (1~5)</Label>
          <Input id="sv-score" name="overall_score" type="number" step="0.05" min={1} max={5} defaultValue="4.80" required />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="sv-sent">발송 인원</Label>
          <Input id="sv-sent" name="sent_count" type="number" min={0} defaultValue="20" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="sv-resp">응답 인원</Label>
          <Input id="sv-resp" name="responded_count" type="number" min={0} defaultValue="16" />
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="sv-title">조사 제목</Label>
          <Input id="sv-title" name="survey_title" placeholder="예: 2026 하반기 보호자 만족도 조사" required />
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="sv-imp">개선 요청 사항</Label>
          <Input id="sv-imp" name="improvement_request" placeholder="보호자·치료사 주요 개선 의견" />
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="sv-act">개선 조치 결과(환류)</Label>
          <Input id="sv-act" name="action_taken" placeholder="반영 완료한 개선 조치 내용" />
        </div>
      </div>
      <Button type="submit" disabled={pending}>
        {pending ? "저장 중…" : "만족도 조사·환류 기록 등록 (AU-07)"}
      </Button>
    </form>
  );
}

export function CashbookEntryForm({
  action,
  serviceTypes,
  today,
}: {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  serviceTypes: ServiceType[];
  today: string;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="space-y-3">
      <FormErrorBanner message={state.errors?.form} />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-1.5">
          <Label htmlFor="cb-date">거래일자</Label>
          <Input id="cb-date" name="entry_date" type="date" defaultValue={today} required />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="cb-svc">귀속 사업 (별표 2 분리 회계)</Label>
          <Select id="cb-svc" name="service_type_id" defaultValue={serviceTypes[0]?.id ?? ""}>
            <option value="">공통 운영(운영비 전용)</option>
            {serviceTypes.map((st) => (
              <option key={st.id} value={st.id}>
                {st.name}
              </option>
            ))}
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="cb-dir">수입/지출</Label>
          <Select id="cb-dir" name="direction" defaultValue="in">
            <option value="in">수입</option>
            <option value="out">지출</option>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="cb-cat">회계 항목</Label>
          <Select id="cb-cat" name="category" defaultValue="gov_claim">
            <option value="gov_claim">정부지원금(바우처·교육청)</option>
            <option value="copay">본인부담금</option>
            <option value="private">일반 자비</option>
            <option value="payroll">치료사 급여</option>
            <option value="operating">운영비(공통/사업)</option>
            <option value="other">기타</option>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="cb-acc">결제 수단</Label>
          <Select id="cb-acc" name="account_type" defaultValue="evoucher">
            <option value="evoucher">전자바우처</option>
            <option value="bank">통장(계좌)</option>
            <option value="card">카드</option>
            <option value="cash">현금</option>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="cb-amt">금액(원)</Label>
          <Input id="cb-amt" name="amount" type="number" min={1} required />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="cb-cp">거래처</Label>
          <Input id="cb-cp" name="counterparty" placeholder="예: 사회보장정보원 / 박치료" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="cb-doc">증빙번호(영수증·명세)</Label>
          <Input id="cb-doc" name="voucher_doc_no" placeholder="예: EV-2026-12-03" />
        </div>
        <div className="space-y-1.5 sm:col-span-4">
          <Label htmlFor="cb-sum">적요</Label>
          <Input id="cb-sum" name="summary" placeholder="예: 발달재활 2차 구간 바우처 정산 입금" required />
        </div>
      </div>
      <Button type="submit" disabled={pending}>
        {pending ? "등록 중…" : "분리 회계 전표 등록 (AU-08)"}
      </Button>
    </form>
  );
}

export function RetroCaseForm({
  action,
  appointments,
  today,
}: {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  appointments: { id: string; clientName: string; serviceDate: string }[];
  today: string;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="space-y-3">
      <FormErrorBanner message={state.errors?.form} />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <div className="space-y-1.5">
          <Label htmlFor="rt-appt">대상 회기</Label>
          <Select id="rt-appt" name="appointment_id" defaultValue={appointments[0]?.id ?? ""}>
            {appointments.map((a) => (
              <option key={a.id} value={a.id}>
                {a.serviceDate} · {a.clientName}
              </option>
            ))}
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="rt-pay">실제 결제일</Label>
          <Input id="rt-pay" name="payment_date" type="date" defaultValue={today} required />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="rt-amt">결제 금액(원)</Label>
          <Input id="rt-amt" name="amount" type="number" min={1} defaultValue={32500} required />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="rt-code">사유 구분</Label>
          <Select id="rt-code" name="reason_code" defaultValue="card_not_brought">
            <option value="card_not_brought">국민행복카드 미지참</option>
            <option value="terminal_error">단말기 오류</option>
            <option value="network_outage">통신 장애</option>
            <option value="voucher_system_delay">전자바우처 시스템 지연</option>
            <option value="cancel_repay">승인 취소 후 재결제</option>
            <option value="guardian_request">보호자 요청</option>
            <option value="other">기타</option>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="rt-no">승인번호(선택)</Label>
          <Input id="rt-no" name="approval_no" placeholder="단말기 승인번호" />
        </div>
        <div className="flex items-end">
          <label className="flex min-h-11 items-center gap-2 text-sm text-ink-900">
            <input type="checkbox" name="is_cancel_repay" className="size-4 accent-sage-600" />
            승인 취소 후 재결제
          </label>
        </div>
        <div className="space-y-1.5 sm:col-span-3">
          <Label htmlFor="rt-detail">소급결제 사유 상세</Label>
          <Input id="rt-detail" name="reason_detail" placeholder="예: 보호자 카드 미지참으로 익일 방문 결제" required />
        </div>
        <div className="space-y-1.5 sm:col-span-3">
          <Label htmlFor="rt-ev">증빙 요약 (사유서·보호자 확인 등)</Label>
          <Input id="rt-ev" name="evidence_summary" placeholder="예: 보호자 서명 확인 및 단말기 영수증 첨부" />
        </div>
      </div>
      <Button type="submit" disabled={pending}>
        {pending ? "등록 중…" : "소급결제 사유서 등록 (AG-07 / AU-09)"}
      </Button>
    </form>
  );
}

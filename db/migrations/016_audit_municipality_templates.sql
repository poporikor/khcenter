-- 감사 개편 1단계: 지자체별 점검표 템플릿 선택 + [서식 제7호] 보정 + 근거 법령(law_source) + 불변성 트리거 보강
-- 기존 마이그레이션(001~015) 및 기존 데모 데이터 무훼손, 100% 멱등(idempotent) 설계.
-- tenants 테이블은 RLS UPDATE 정책이 없으므로 건드리지 않고 org_profile을 SSOT로 확장한다.

-- ---------------------------------------------------------------------------
-- 1. audit_checklist_items.law_source 추가 + 기본 template_code를 jeju_2026으로 정렬
-- ---------------------------------------------------------------------------
ALTER TABLE audit_checklist_items
  ADD COLUMN IF NOT EXISTS law_source text NOT NULL DEFAULT '장애아동 복지지원법 시행규칙';

ALTER TABLE audit_checklist_items
  ALTER COLUMN template_code SET DEFAULT 'jeju_2026';

ALTER TABLE audit_export_packages
  ALTER COLUMN template_code SET DEFAULT 'jeju_2026';

-- ---------------------------------------------------------------------------
-- 2. org_profile.checklist_template_code 추가 (최초 1회 designated_municipality 기반 백필)
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'org_profile'
      AND column_name = 'checklist_template_code'
  ) THEN
    ALTER TABLE org_profile
      ADD COLUMN checklist_template_code text NOT NULL DEFAULT 'jeju_2026'
      CHECK (length(btrim(checklist_template_code)) BETWEEN 1 AND 60);

    UPDATE org_profile
    SET checklist_template_code = CASE
      WHEN btrim(designated_municipality) = '' THEN 'jeju_2026'
      WHEN designated_municipality LIKE '%서귀포%' THEN 'jeju_seogwipo_2026'
      WHEN designated_municipality LIKE '%제주%' THEN 'jeju_2026'
      ELSE 'default_2026'
    END;
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 3. 기존 DB 행 안전 보정: [서식 14호] -> [서식 제7호], [서식 11-1호] 공식 명칭 부연, law_source 구분
-- ---------------------------------------------------------------------------
UPDATE audit_checklist_items
SET title = replace(title, '[서식 14호]', '[서식 제7호]'),
    description = replace(description, '[서식 14호]', '[서식 제7호]'),
    evidence_guide = replace(evidence_guide, '[서식 14호]', '[서식 제7호]'),
    law_source = '사회서비스 이용 및 이용권 관리에 관한 법률 · 개인정보 보호법',
    updated_at = now()
WHERE item_code = 'AU-CON-01'
  AND (
    title LIKE '%[서식 14호]%'
    OR description LIKE '%[서식 14호]%'
    OR evidence_guide LIKE '%[서식 14호]%'
    OR law_source = '장애아동 복지지원법 시행규칙'
  );

UPDATE audit_checklist_items
SET title = replace(title, '[서식 11-1호]', '[서식 11-1호 · 제공(중간/종결) 보고서]'),
    updated_at = now()
WHERE item_code = 'AU-SVC-02'
  AND title LIKE '%[서식 11-1호]%'
  AND title NOT LIKE '%제공(중간/종결) 보고서%';

UPDATE audit_checklist_items
SET evidence_guide = replace(evidence_guide, '[서식 11-1호]', '[서식 11-1호 · 제공(중간/종결) 보고서]'),
    updated_at = now()
WHERE item_code = 'AU-SVC-02'
  AND evidence_guide LIKE '%[서식 11-1호]%'
  AND evidence_guide NOT LIKE '%제공(중간/종결) 보고서%';

UPDATE audit_checklist_items
SET law_source = '사회서비스 이용 및 이용권 관리에 관한 법률',
    updated_at = now()
WHERE item_code IN ('AU-ACC-01', 'AU-ACC-02', 'AU-GRD-01')
  AND law_source = '장애아동 복지지원법 시행규칙';

-- ---------------------------------------------------------------------------
-- 4. audit_export_packages 불변 트리거 보강: ready/expired 상태에서 template_code 변경 차단
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app.guard_audit_export_package() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, app AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'audit_export_packages rows cannot be deleted' USING ERRCODE = '42501';
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.status IN ('ready', 'expired') THEN
    IF NEW.title IS DISTINCT FROM OLD.title
       OR NEW.package_type IS DISTINCT FROM OLD.package_type
       OR NEW.template_code IS DISTINCT FROM OLD.template_code
       OR NEW.period_start IS DISTINCT FROM OLD.period_start
       OR NEW.period_end IS DISTINCT FROM OLD.period_end
       OR NEW.service_type_ids IS DISTINCT FROM OLD.service_type_ids
       OR NEW.included_sections IS DISTINCT FROM OLD.included_sections
       OR NEW.missing_count IS DISTINCT FROM OLD.missing_count
       OR NEW.summary_snapshot IS DISTINCT FROM OLD.summary_snapshot
       OR NEW.manifest IS DISTINCT FROM OLD.manifest
       OR NEW.sha256 IS DISTINCT FROM OLD.sha256
       OR NEW.storage_key IS DISTINCT FROM OLD.storage_key
    THEN
      RAISE EXCEPTION 'completed audit export package snapshot is immutable' USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END $$;

-- ---------------------------------------------------------------------------
-- 5. 지자체별 체크리스트 시드 함수 (2-arg + 1-arg 하위호환 오버로드; DEFAULT 없이 모호성 방지)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app.seed_audit_checklist_defaults(
  p_tenant_id uuid,
  p_template_code text
)
RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public, app AS $$
  INSERT INTO audit_checklist_items (
    tenant_id, template_code, item_code, annex_ref, domain, title, description, evidence_guide,
    law_source, link_route, check_mode, auto_check_key, auto_check_params, required, weight, sort_order
  )
  VALUES
    (p_tenant_id, p_template_code, 'AU-ORG-01', '가', 'organization',
     '기관 연혁 기록부·운영규정·지정현황 및 배상책임보험 유효 여부',
     '제공기관 지정정보, 연혁, 운영규정 최신 버전 및 기관장 배상책임보험 유효기간(만료 D-30)을 점검합니다.',
     '제공기관 지정서, 연혁 기록부, 운영규정, 배상책임보험 증권',
     '장애아동 복지지원법 시행규칙',
     '/audit?tab=org', 'auto', 'org_profile.valid',
     '{"warn_days_before_expiry": 30}'::jsonb, true, 10, 10),
    (p_tenant_id, p_template_code, 'AU-HR-01', '나·다', 'hr_qualification',
     '제공인력 인사카드·근로계약서·자격증 비치 여부',
     '재직 중인 전체 종사자의 인사카드·근로계약서·자격증 사본 및 제공인력 명부를 확인합니다.',
     '인사카드, 근로계약서, 자격증 사본, 제공인력 명부',
     '장애아동 복지지원법 시행규칙',
     '/audit?tab=hr', 'auto', 'hr.contract_and_license',
     '{}'::jsonb, true, 10, 20),
    (p_tenant_id, p_template_code, 'AU-HR-02', '아·4', 'hr_qualification',
     '4대보험·배상책임보험·보수교육·전력조회 만료(D-30) 점검',
     '제공인력의 4대보험·배상보험·보수교육·범죄경력조회 만료 임박(30일 이내) 또는 경과 서류가 없는지 점검합니다.',
     '4대보험 가입확인서, 배상보험 증권, 보수교육 이수증, 전력조회 회보서',
     '장애아동 복지지원법 시행규칙',
     '/audit?tab=hr', 'auto', 'hr.insurance_and_expiry',
     '{"warn_days_before_expiry": 30}'::jsonb, true, 15, 30),
    (p_tenant_id, p_template_code, 'AU-SVC-01', '라', 'service_delivery',
     '제공기록지(회기 일지) 작성·승인 및 보호자 확인 완료 여부',
     CASE
       WHEN p_template_code = 'jeju_2026' THEN
         '점검 기간 완료(done) 회기의 제공기록지 작성·승인 누락 여부를 점검합니다. (제주시 · 제주지역사회서비스지원단 매 회기 양측 서명 필수)'
       WHEN p_template_code = 'jeju_seogwipo_2026' THEN
         '점검 기간 완료(done) 회기의 제공기록지 작성·승인 누락 여부를 점검합니다. (서귀포시 · 제주지역사회서비스지원단 매 회기 양측 서명 필수)'
       ELSE
         '점검 기간 완료(done) 회기의 제공기록지 작성·승인 누락 여부를 점검합니다.'
     END,
     CASE
       WHEN p_template_code IN ('jeju_2026', 'jeju_seogwipo_2026') THEN
         '[서식 11호] 월별 서비스 제공기록지, 승인 일지 묶음 (제공인력·보호자 매 회기 양측 서명 필수)'
       ELSE
         '[서식 11호] 월별 서비스 제공기록지, 승인 일지 묶음'
     END,
     '장애아동 복지지원법 시행규칙',
     '/notes?missing=1', 'auto', 'notes.approval_and_sign',
     '{"min_rate_percent": 100}'::jsonb, true, 15, 40),
    (p_tenant_id, p_template_code, 'AU-SVC-02', '라', 'service_delivery',
     '[서식 11-1호 · 제공(중간/종결) 보고서] 6개월 단위 서비스 제공계획 평가 도래·경과 점검',
     '등록 6개월 이상 경과한 활성 이용 아동의 제공계획서·재평가 기록을 확인합니다.',
     '[서식 11-1호 · 제공(중간/종결) 보고서] 서비스 제공계획서 및 6개월 성장 리포트',
     '장애아동 복지지원법 시행규칙',
     '/clients', 'semi_auto', 'notes.six_month_eval',
     '{"eval_cycle_days": 180}'::jsonb, true, 10, 50),
    (p_tenant_id, p_template_code, 'AU-CON-01', '라·자', 'consent_privacy',
     '[서식 제7호] 개인정보·민감정보·법정대리인 동의서 징구 여부',
     '활성 이용 아동 전원의 필수 동의서(만 14세 미만 법정대리인 포함) 징구율을 점검합니다.',
     '[서식 제7호] 개인정보 수집·이용·민감정보·법정대리인 동의서 원장',
     '사회서비스 이용 및 이용권 관리에 관한 법률 · 개인정보 보호법',
     '/clients', 'auto', 'consent.coverage',
     '{"min_rate_percent": 100}'::jsonb, true, 10, 60),
    (p_tenant_id, p_template_code, 'AU-ACC-01', '아', 'accounting_voucher',
     '본인부담금 미납 아동 점검 및 미납 중지 안내 (AG-04)',
     '점검 기간 완료·예정 회기 대비 본인부담 미납 잔액 발생 아동을 점검합니다.',
     '수납 원장, 미수금 목록, 미납 서비스 중지 신청서',
     '사회서비스 이용 및 이용권 관리에 관한 법률',
     '/payments', 'auto', 'copay.unpaid_check',
     '{}'::jsonb, true, 10, 70),
    (p_tenant_id, p_template_code, 'AU-ACC-02', '라', 'accounting_voucher',
     '회기·금액 한도 초과 및 잔여 소멸 임박 점검 (AG-05)',
     '바우처 계좌의 잔여 회기 부족(2회 이하) 또는 만료 경과 이용 건을 점검합니다.',
     '바우처 잔여 관리 대장',
     '사회서비스 이용 및 이용권 관리에 관한 법률',
     '/clients', 'auto', 'voucher.quota_check',
     '{"warn_at_remaining": 2}'::jsonb, true, 5, 80),
    (p_tenant_id, p_template_code, 'AU-ACC-03', '바·사', 'accounting_voucher',
     '사업별 분리 회계·금전출납부 기록 및 차액 0원 검증 (AU-08)',
     '기존 사업과 바우처 사업별 수입·지출 분리 집계 및 증빙 연결 상태를 점검합니다.',
     '사업별 금전출납부, 예산서·결산서 초안, 결제영수증·급여명세',
     '장애아동 복지지원법 시행규칙',
     '/audit?tab=cashbook', 'auto', 'cashbook.separated_accounting',
     '{}'::jsonb, true, 10, 90),
    (p_tenant_id, p_template_code, 'AU-GRD-01', '아·자', 'accounting_voucher',
     'AG-06 연속결제 사유·AG-07 소급결제 사유서/제공기록지 연결 완료 (AU-09)',
     '소급결제 미승인·증빙 미첨부·제공기록지 미연결 건이 0건인지 확인합니다.',
     '소급결제 사유서, 제공기록지, 연속결제 사유 감사로그',
     '사회서비스 이용 및 이용권 관리에 관한 법률',
     '/audit?tab=guards', 'auto', 'guard.ag06_ag07_clear',
     '{}'::jsonb, true, 15, 100),
    (p_tenant_id, p_template_code, 'AU-QUA-01', '마', 'quality_evaluation',
     '월간 사례회의록 승인 및 보호자·제공인력 만족도 조사 실시 (AU-07)',
     '점검 기간 내 승인된 사례회의록과 만족도 조사 실시·개선조치 환류 기록을 확인합니다.',
     '승인된 사례회의록, 만족도 조사 집계표·개선조치 보고',
     '장애아동 복지지원법 시행규칙',
     '/audit?tab=quality', 'auto', 'quality.meetings_and_surveys',
     '{"min_meetings": 1, "min_surveys": 1}'::jsonb, true, 10, 110),
    (p_tenant_id, p_template_code, 'AU-SAF-01', '자', 'facility_safety',
     '시설 안전·소방 점검 일지(반기 1회) 및 보완 조치 완료 여부 (AU-05)',
     '반기(180일) 이내 시설·소방 점검 실시 여부와 미조치(보완) 건 0건 여부를 점검합니다.',
     '시설 안전·소방 점검 일지, 보완 조치 완료 증빙',
     '장애아동 복지지원법 시행규칙',
     '/audit?tab=org', 'auto', 'safety.logs_recent',
     '{"max_age_days": 180}'::jsonb, true, 10, 120)
  ON CONFLICT (tenant_id, template_code, item_code) DO NOTHING;
$$;

CREATE OR REPLACE FUNCTION app.seed_audit_checklist_defaults(p_tenant_id uuid)
RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public, app AS $$
  SELECT app.seed_audit_checklist_defaults(
    p_tenant_id,
    coalesce(
      (SELECT op.checklist_template_code FROM org_profile op WHERE op.tenant_id = p_tenant_id LIMIT 1),
      'jeju_2026'
    )
  );
$$;

-- ---------------------------------------------------------------------------
-- 6. 기존 테넌트 활성 템플릿 시드 + default_2026 수동 판정(manual_status/note) 안전 이관
-- ---------------------------------------------------------------------------
SELECT app.seed_audit_checklist_defaults(t.id)
FROM tenants t;

UPDATE audit_checklist_items dst
SET manual_status = src.manual_status,
    manual_note = src.manual_note,
    last_checked_by = src.last_checked_by,
    last_checked_at = src.last_checked_at,
    updated_at = now()
FROM audit_checklist_items src
LEFT JOIN org_profile op ON op.tenant_id = src.tenant_id
WHERE dst.tenant_id = src.tenant_id
  AND src.template_code = 'default_2026'
  AND dst.template_code = coalesce(op.checklist_template_code, 'jeju_2026')
  AND dst.template_code <> src.template_code
  AND dst.item_code = src.item_code
  AND dst.manual_status = 'unchecked'
  AND btrim(dst.manual_note) = ''
  AND (src.manual_status <> 'unchecked' OR btrim(src.manual_note) <> '');

-- ---------------------------------------------------------------------------
-- 7. 앱 역할 권한 부여
-- ---------------------------------------------------------------------------
GRANT EXECUTE ON FUNCTION app.seed_audit_checklist_defaults(uuid) TO khcenter_app;
GRANT EXECUTE ON FUNCTION app.seed_audit_checklist_defaults(uuid, text) TO khcenter_app;

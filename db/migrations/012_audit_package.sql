-- M2.5 (PRD v1.8 확장 4): 지도점검·감사 원스톱 패키지
-- 1) audit_guard_rules 신설 (AG-01~05 + AG-06 consecutive_payment 5분, AG-07 retro_payment)
-- 2) org_profile (AU-06 연혁·운영규정·지정·배상보험·D-day), staff_hr_documents (AU-04/TH-09), facility_safety_logs (AU-05)
-- 3) case_meetings, satisfaction_surveys (AU-07)
-- 4) retro_payment_cases (AU-09/AG-07), cashbook_entries (AU-08/VC-21 사업별 분리 회계)
-- 5) audit_checklist_items (AU-02, 코드 상수 금지 — DB 설정 행)
-- 6) audit_export_packages (AU-01/AU-03 [별표 2] 가~자 패키지)
-- 7) audit_share_links (AU-10 점검관용 읽기전용 기간제 링크)
-- 모든 11개 테이블 tenant_id + ENABLE/FORCE RLS 준수. 주민등록번호 컬럼 없음.

-- ---------------------------------------------------------------------------
-- 0. audit_guard_rules (감사 방어 가드 설정 행; PRD v1.8 §4.2.1 · §6.2)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS audit_guard_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  service_type_id uuid,
  rule_no text NOT NULL CHECK (rule_no ~ '^AG-[0-9]{2}$'),
  code text NOT NULL CHECK (code ~ '^[a-z][a-z0-9_]{1,49}$'),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120),
  description text NOT NULL DEFAULT '',
  severity text NOT NULL DEFAULT 'warn' CHECK (severity IN ('block', 'warn', 'info')),
  enabled boolean NOT NULL DEFAULT true,
  params jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(params) = 'object'),
  active_from date NOT NULL DEFAULT DATE '2026-01-01',
  active_to date,
  updated_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (active_to IS NULL OR active_to >= active_from),
  UNIQUE (id, tenant_id),
  FOREIGN KEY (service_type_id, tenant_id)
    REFERENCES service_types(id, tenant_id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS audit_guard_rules_global_code_uq
  ON audit_guard_rules (tenant_id, code)
  WHERE service_type_id IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS audit_guard_rules_global_no_uq
  ON audit_guard_rules (tenant_id, rule_no)
  WHERE service_type_id IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS audit_guard_rules_service_code_uq
  ON audit_guard_rules (tenant_id, service_type_id, code)
  WHERE service_type_id IS NOT NULL;

-- ---------------------------------------------------------------------------
-- 1. org_profile (제공기관 일반현황 · 지정/배상보험 · 연혁 · 운영규정 — AU-06/OWN-10)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS org_profile (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  org_name text NOT NULL CHECK (length(btrim(org_name)) BETWEEN 1 AND 120),
  representative_name text NOT NULL DEFAULT '',
  business_reg_no text NOT NULL DEFAULT '',
  provider_reg_no text NOT NULL DEFAULT '',
  designated_municipality text NOT NULL DEFAULT '',
  address text NOT NULL DEFAULT '',
  phone text NOT NULL DEFAULT '',
  email text NOT NULL DEFAULT '',
  opened_on date,
  designation_expires_on date,
  facility_area_sqm numeric(8, 2) CHECK (facility_area_sqm IS NULL OR facility_area_sqm >= 0),
  therapy_room_count integer NOT NULL DEFAULT 0 CHECK (therapy_room_count >= 0),
  liability_insurance_carrier text NOT NULL DEFAULT '',
  liability_insurance_policy_no text NOT NULL DEFAULT '',
  liability_insurance_expires_on date,
  next_inspection_on date,
  quality_eval_on date DEFAULT DATE '2027-06-30',
  operating_hours jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(operating_hours) = 'object'),
  designated_services jsonb NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(designated_services) = 'array'),
  history jsonb NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(history) = 'array'),
  rules_docs jsonb NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(rules_docs) = 'array'),
  extra_meta jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(extra_meta) = 'object'),
  updated_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id),
  UNIQUE (id, tenant_id)
);

-- ---------------------------------------------------------------------------
-- 2. staff_hr_documents (제공인력 인사·자격·4대보험·배상보험·보수교육 — AU-04/TH-09)
--    원장·실장·치료사 전체 종사자 대상 -> users(id, tenant_id) 참조 (011 패턴 통일)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS staff_hr_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  staff_id uuid NOT NULL,
  doc_type text NOT NULL CHECK (
    doc_type IN (
      'hr_card',
      'employment_contract',
      'license',
      'training',
      'certificate',
      'social_insurance',
      'liability_insurance',
      'staff_roster',
      'criminal_check',
      'health_check',
      'other'
    )
  ),
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 200),
  issuer text NOT NULL DEFAULT '',
  document_no text NOT NULL DEFAULT '',
  issued_on date,
  expires_on date,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'verified', 'archived')),
  storage_key text CHECK (storage_key IS NULL OR storage_key !~ '(^/|\.\.|\\)'),
  mime_type text,
  size_bytes integer CHECK (size_bytes IS NULL OR (size_bytes > 0 AND size_bytes <= 20971520)),
  sha256 text CHECK (sha256 IS NULL OR sha256 ~ '^[0-9a-f]{64}$'),
  pii_masked_confirmed boolean NOT NULL DEFAULT false,
  verified_by uuid REFERENCES users(id) ON DELETE SET NULL,
  verified_at timestamptz,
  memo text NOT NULL DEFAULT '',
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (expires_on IS NULL OR issued_on IS NULL OR expires_on >= issued_on),
  CHECK (storage_key IS NULL OR (mime_type IS NOT NULL AND size_bytes IS NOT NULL AND sha256 IS NOT NULL)),
  UNIQUE (id, tenant_id),
  FOREIGN KEY (staff_id, tenant_id) REFERENCES users(id, tenant_id) ON DELETE RESTRICT
);

-- ---------------------------------------------------------------------------
-- 3. facility_safety_logs (시설 안전·소방 점검 일지 — AU-05, 반기 180일 기본)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS facility_safety_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  category text NOT NULL CHECK (
    category IN (
      'fire_safety',
      'facility_inspection',
      'sanitation',
      'evacuation_drill',
      'cctv_privacy',
      'equipment_safety',
      'other'
    )
  ),
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 200),
  inspected_on date NOT NULL,
  cycle_days integer NOT NULL DEFAULT 180 CHECK (cycle_days BETWEEN 1 AND 1825),
  next_due_on date,
  inspector_id uuid,
  inspector_name text NOT NULL DEFAULT '',
  result text NOT NULL DEFAULT 'pass' CHECK (result IN ('pass', 'fix_needed', 'resolved')),
  checklist_detail jsonb NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(checklist_detail) = 'array'),
  findings text NOT NULL DEFAULT '',
  corrective_action text NOT NULL DEFAULT '',
  resolved_on date,
  evidence_storage_key text
    CHECK (evidence_storage_key IS NULL OR evidence_storage_key !~ '(^/|\.\.|\\)'),
  evidence_mime_type text,
  evidence_size_bytes integer
    CHECK (evidence_size_bytes IS NULL OR (evidence_size_bytes > 0 AND evidence_size_bytes <= 20971520)),
  evidence_sha256 text
    CHECK (evidence_sha256 IS NULL OR evidence_sha256 ~ '^[0-9a-f]{64}$'),
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (next_due_on IS NULL OR next_due_on >= inspected_on),
  CHECK (resolved_on IS NULL OR resolved_on >= inspected_on),
  CHECK (
    evidence_storage_key IS NULL
    OR (evidence_mime_type IS NOT NULL AND evidence_size_bytes IS NOT NULL AND evidence_sha256 IS NOT NULL)
  ),
  UNIQUE (id, tenant_id),
  FOREIGN KEY (inspector_id, tenant_id) REFERENCES users(id, tenant_id) ON DELETE SET NULL (inspector_id)
);

-- ---------------------------------------------------------------------------
-- 4. case_meetings (월간 사례회의록 · 슈퍼비전 · 자체평가 — AU-07)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS case_meetings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  client_id uuid,
  client_ids uuid[] NOT NULL DEFAULT '{}',
  meeting_type text NOT NULL DEFAULT 'regular_case'
    CHECK (meeting_type IN ('individual_case', 'regular_case', 'supervision', 'external_coordination', 'self_evaluation', 'other')),
  held_at timestamptz NOT NULL,
  duration_minutes integer CHECK (duration_minutes IS NULL OR duration_minutes BETWEEN 1 AND 600),
  location text NOT NULL DEFAULT '',
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 200),
  chair_user_id uuid,
  participant_user_ids uuid[] NOT NULL DEFAULT '{}',
  participant_names text[] NOT NULL DEFAULT '{}',
  agenda text NOT NULL DEFAULT '',
  discussion_summary text NOT NULL CHECK (length(btrim(discussion_summary)) BETWEEN 1 AND 20000),
  decisions text NOT NULL DEFAULT '',
  follow_up_plan text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'approved')),
  approved_by uuid REFERENCES users(id) ON DELETE SET NULL,
  approved_at timestamptz,
  created_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  updated_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, tenant_id),
  FOREIGN KEY (client_id, tenant_id) REFERENCES clients(id, tenant_id) ON DELETE RESTRICT,
  FOREIGN KEY (chair_user_id, tenant_id) REFERENCES users(id, tenant_id) ON DELETE SET NULL (chair_user_id)
);

-- ---------------------------------------------------------------------------
-- 5. satisfaction_surveys (보호자·제공인력·환경 만족도 조사 및 개선조치 환류 — AU-07)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS satisfaction_surveys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  survey_period text NOT NULL CHECK (length(btrim(survey_period)) BETWEEN 1 AND 40),
  survey_title text NOT NULL DEFAULT '',
  target text NOT NULL DEFAULT 'guardian' CHECK (target IN ('guardian', 'staff', 'environment')),
  service_type_id uuid,
  client_id uuid,
  guardian_id uuid,
  is_anonymous boolean NOT NULL DEFAULT true,
  channel text NOT NULL DEFAULT 'paper' CHECK (channel IN ('online', 'paper', 'phone', 'in_person')),
  responded_on date NOT NULL DEFAULT current_date,
  sent_count integer CHECK (sent_count IS NULL OR sent_count >= 0),
  responded_count integer CHECK (responded_count IS NULL OR responded_count >= 0),
  overall_score numeric(3, 2) CHECK (overall_score IS NULL OR (overall_score >= 1.00 AND overall_score <= 5.00)),
  responses jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(responses) = 'array'),
  positive_feedback text NOT NULL DEFAULT '',
  improvement_request text NOT NULL DEFAULT '',
  action_taken text NOT NULL DEFAULT '',
  action_recorded_by uuid REFERENCES users(id) ON DELETE SET NULL,
  action_recorded_at timestamptz,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (NOT is_anonymous OR (client_id IS NULL AND guardian_id IS NULL)),
  CHECK (sent_count IS NULL OR responded_count IS NULL OR responded_count <= sent_count),
  UNIQUE (id, tenant_id),
  FOREIGN KEY (service_type_id, tenant_id) REFERENCES service_types(id, tenant_id) ON DELETE SET NULL (service_type_id),
  FOREIGN KEY (client_id, tenant_id) REFERENCES clients(id, tenant_id) ON DELETE SET NULL (client_id),
  FOREIGN KEY (guardian_id, tenant_id) REFERENCES guardians(id, tenant_id) ON DELETE SET NULL (guardian_id)
);

-- ---------------------------------------------------------------------------
-- 6. retro_payment_cases (소급결제 사유서·제공기록지 연결·원장 승인 — AG-07/AU-09)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS retro_payment_cases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  client_id uuid NOT NULL,
  appointment_id uuid NOT NULL,
  service_registration_id uuid,
  payment_id uuid,
  service_date date NOT NULL,
  payment_date date NOT NULL,
  days_delayed integer GENERATED ALWAYS AS (payment_date - service_date) STORED,
  is_cancel_repay boolean NOT NULL DEFAULT false,
  amount integer NOT NULL CHECK (amount > 0),
  approval_no text NOT NULL DEFAULT '',
  reason_code text NOT NULL CHECK (
    reason_code IN (
      'terminal_error',
      'card_not_brought',
      'network_outage',
      'voucher_system_delay',
      'cancel_repay',
      'guardian_request',
      'other'
    )
  ),
  reason_detail text NOT NULL CHECK (length(btrim(reason_detail)) BETWEEN 1 AND 2000),
  evidence_summary text NOT NULL DEFAULT '',
  evidence_storage_key text
    CHECK (evidence_storage_key IS NULL OR evidence_storage_key !~ '(^/|\.\.|\\)'),
  evidence_sha256 text
    CHECK (evidence_sha256 IS NULL OR evidence_sha256 ~ '^[0-9a-f]{64}$'),
  session_note_linked boolean NOT NULL DEFAULT false,
  guardian_confirmed_at timestamptz,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected', 'completed')),
  requested_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  decided_by uuid REFERENCES users(id) ON DELETE SET NULL,
  decided_at timestamptz,
  decision_note text NOT NULL DEFAULT '',
  guard_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(guard_snapshot) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (payment_date >= service_date),
  CHECK (payment_date > service_date OR is_cancel_repay),
  UNIQUE (id, tenant_id),
  FOREIGN KEY (client_id, tenant_id) REFERENCES clients(id, tenant_id) ON DELETE RESTRICT,
  FOREIGN KEY (appointment_id, tenant_id) REFERENCES appointments(id, tenant_id) ON DELETE RESTRICT,
  FOREIGN KEY (service_registration_id, tenant_id)
    REFERENCES client_service_registrations(id, tenant_id) ON DELETE SET NULL (service_registration_id),
  FOREIGN KEY (payment_id, tenant_id)
    REFERENCES payments(id, tenant_id) ON DELETE SET NULL (payment_id)
);

-- ---------------------------------------------------------------------------
-- 7. cashbook_entries (사업별 분리 회계·금전출납부 — AU-08/VC-21, 삭제 금지)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS cashbook_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  service_type_id uuid,
  entry_date date NOT NULL,
  fiscal_month date NOT NULL CHECK (fiscal_month = date_trunc('month', fiscal_month)::date),
  entry_no integer CHECK (entry_no IS NULL OR entry_no > 0),
  direction text NOT NULL CHECK (direction IN ('in', 'out')),
  account_type text NOT NULL DEFAULT 'bank' CHECK (account_type IN ('cash', 'bank', 'card', 'evoucher')),
  category text NOT NULL CHECK (
    category IN ('gov_claim', 'copay', 'private', 'payroll', 'operating', 'other')
  ),
  summary text NOT NULL CHECK (length(btrim(summary)) BETWEEN 1 AND 300),
  counterparty text NOT NULL DEFAULT '',
  amount integer NOT NULL CHECK (amount > 0),
  payment_id uuid,
  payroll_period_id uuid,
  voucher_doc_no text NOT NULL DEFAULT '',
  evidence_storage_key text
    CHECK (evidence_storage_key IS NULL OR evidence_storage_key !~ '(^/|\.\.|\\)'),
  evidence_sha256 text
    CHECK (evidence_sha256 IS NULL OR evidence_sha256 ~ '^[0-9a-f]{64}$'),
  status text NOT NULL DEFAULT 'posted' CHECK (status IN ('posted', 'voided')),
  reversal_of_id uuid,
  void_reason text,
  memo text NOT NULL DEFAULT '',
  created_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  updated_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (category = 'operating' OR service_type_id IS NOT NULL),
  CHECK (status <> 'voided' OR length(btrim(coalesce(void_reason, ''))) > 0),
  UNIQUE (id, tenant_id),
  FOREIGN KEY (service_type_id, tenant_id) REFERENCES service_types(id, tenant_id) ON DELETE RESTRICT,
  FOREIGN KEY (payment_id, tenant_id) REFERENCES payments(id, tenant_id) ON DELETE SET NULL (payment_id),
  FOREIGN KEY (payroll_period_id, tenant_id)
    REFERENCES payroll_periods(id, tenant_id) ON DELETE SET NULL (payroll_period_id),
  FOREIGN KEY (reversal_of_id, tenant_id) REFERENCES cashbook_entries(id, tenant_id) ON DELETE RESTRICT
);

-- ---------------------------------------------------------------------------
-- 8. audit_checklist_items (지도점검 체크리스트 설정 행 — AU-02, 코드 상수 금지)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS audit_checklist_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  template_code text NOT NULL DEFAULT 'default_2026'
    CHECK (length(btrim(template_code)) BETWEEN 1 AND 60),
  service_type_id uuid,
  item_code text NOT NULL CHECK (length(btrim(item_code)) BETWEEN 1 AND 50),
  annex_ref text NOT NULL DEFAULT '' CHECK (length(annex_ref) <= 20),
  domain text NOT NULL CHECK (
    domain IN (
      'organization',
      'hr_qualification',
      'facility_safety',
      'service_delivery',
      'consent_privacy',
      'accounting_voucher',
      'quality_evaluation',
      'other'
    )
  ),
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 200),
  description text NOT NULL DEFAULT '',
  evidence_guide text NOT NULL DEFAULT '',
  link_route text NOT NULL DEFAULT '/audit',
  check_mode text NOT NULL DEFAULT 'manual' CHECK (check_mode IN ('auto', 'semi_auto', 'manual')),
  auto_check_key text CHECK (auto_check_key IS NULL OR auto_check_key ~ '^[a-z0-9_.-]{2,80}$'),
  auto_check_params jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(auto_check_params) = 'object'),
  required boolean NOT NULL DEFAULT true,
  weight integer NOT NULL DEFAULT 1 CHECK (weight >= 0),
  sort_order integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  manual_status text NOT NULL DEFAULT 'unchecked'
    CHECK (manual_status IN ('unchecked', 'pass', 'warning', 'fail', 'na')),
  manual_note text NOT NULL DEFAULT '',
  last_checked_by uuid REFERENCES users(id) ON DELETE SET NULL,
  last_checked_at timestamptz,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, template_code, item_code),
  UNIQUE (id, tenant_id),
  FOREIGN KEY (service_type_id, tenant_id)
    REFERENCES service_types(id, tenant_id) ON DELETE SET NULL (service_type_id)
);

-- ---------------------------------------------------------------------------
-- 9. audit_export_packages (지도점검 PDF/ZIP 원스톱 내보내기 패키지 — AU-01/AU-03)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS audit_export_packages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 200),
  package_type text NOT NULL DEFAULT 'full_zip'
    CHECK (package_type IN ('full_zip', 'checklist_pdf', 'section_zip')),
  template_code text NOT NULL DEFAULT 'default_2026',
  service_type_ids uuid[] NOT NULL DEFAULT '{}',
  period_start date NOT NULL,
  period_end date NOT NULL,
  included_sections text[] NOT NULL DEFAULT '{}',
  mask_pii boolean NOT NULL DEFAULT true,
  status text NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'generating', 'ready', 'failed', 'expired')),
  missing_count integer NOT NULL DEFAULT 0 CHECK (missing_count >= 0),
  summary_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(summary_snapshot) = 'object'),
  manifest jsonb NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(manifest) = 'array'),
  storage_key text CHECK (storage_key IS NULL OR storage_key !~ '(^/|\.\.|\\)'),
  mime_type text,
  size_bytes integer CHECK (size_bytes IS NULL OR (size_bytes > 0 AND size_bytes <= 209715200)),
  sha256 text CHECK (sha256 IS NULL OR sha256 ~ '^[0-9a-f]{64}$'),
  error_message text,
  requested_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  generated_at timestamptz,
  expires_at timestamptz NOT NULL DEFAULT now() + interval '7 days',
  purged_at timestamptz,
  download_count integer NOT NULL DEFAULT 0 CHECK (download_count >= 0),
  last_downloaded_by uuid REFERENCES users(id) ON DELETE SET NULL,
  last_downloaded_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (period_end >= period_start),
  UNIQUE (id, tenant_id)
);

-- ---------------------------------------------------------------------------
-- 10. audit_share_links (점검관용 기간제 읽기전용 감사 링크 — AU-10, 원장 전용 발급)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS audit_share_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  package_id uuid NOT NULL,
  token_hash text NOT NULL CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  label text NOT NULL CHECK (length(btrim(label)) BETWEEN 1 AND 120),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  access_count integer NOT NULL DEFAULT 0 CHECK (access_count >= 0),
  last_accessed_at timestamptz,
  created_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (token_hash),
  UNIQUE (id, tenant_id),
  FOREIGN KEY (package_id, tenant_id)
    REFERENCES audit_export_packages(id, tenant_id) ON DELETE CASCADE
);

-- ---------------------------------------------------------------------------
-- 인덱스
-- ---------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS audit_guard_rules_tenant_idx
  ON audit_guard_rules (tenant_id, enabled, rule_no);
CREATE INDEX IF NOT EXISTS staff_hr_documents_staff_expiry_idx
  ON staff_hr_documents (tenant_id, staff_id, doc_type, expires_on);
CREATE INDEX IF NOT EXISTS staff_hr_documents_expiring_idx
  ON staff_hr_documents (tenant_id, expires_on)
  WHERE status <> 'archived' AND expires_on IS NOT NULL;
CREATE INDEX IF NOT EXISTS facility_safety_logs_due_idx
  ON facility_safety_logs (tenant_id, category, inspected_on DESC);
CREATE INDEX IF NOT EXISTS case_meetings_held_idx
  ON case_meetings (tenant_id, held_at DESC);
CREATE INDEX IF NOT EXISTS case_meetings_client_idx
  ON case_meetings (tenant_id, client_id, held_at DESC)
  WHERE client_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS satisfaction_surveys_period_idx
  ON satisfaction_surveys (tenant_id, survey_period, responded_on DESC);
CREATE INDEX IF NOT EXISTS retro_payment_cases_status_idx
  ON retro_payment_cases (tenant_id, status, payment_date DESC);
CREATE INDEX IF NOT EXISTS retro_payment_cases_appt_idx
  ON retro_payment_cases (tenant_id, appointment_id);
CREATE INDEX IF NOT EXISTS cashbook_entries_month_idx
  ON cashbook_entries (tenant_id, fiscal_month, service_type_id, entry_date, id);
CREATE UNIQUE INDEX IF NOT EXISTS cashbook_entries_reversal_uq
  ON cashbook_entries (reversal_of_id)
  WHERE reversal_of_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS audit_checklist_items_template_idx
  ON audit_checklist_items (tenant_id, template_code, active, sort_order);
CREATE INDEX IF NOT EXISTS audit_export_packages_created_idx
  ON audit_export_packages (tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS audit_export_packages_expiry_idx
  ON audit_export_packages (expires_at)
  WHERE purged_at IS NULL AND storage_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS audit_share_links_pkg_idx
  ON audit_share_links (tenant_id, package_id, created_at DESC);

-- ---------------------------------------------------------------------------
-- 헬퍼 및 가드 트리거
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app.is_my_guardian_id(p_guardian uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, app AS $$
  SELECT EXISTS (
    SELECT 1
    FROM guardians g
    WHERE g.id = p_guardian
      AND g.tenant_id = app.current_tenant_id()
      AND g.user_id = app.current_user_id()
  )
$$;

CREATE OR REPLACE FUNCTION app.guard_case_meeting() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, app AS $$
DECLARE
  v_role text := coalesce(app.current_role(), '');
BEGIN
  IF NEW.status = 'approved' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'approved') THEN
    IF v_role NOT IN ('owner', 'manager') THEN
      RAISE EXCEPTION 'only owner or manager may approve case meetings' USING ERRCODE = '42501';
    END IF;
    NEW.approved_by := coalesce(NEW.approved_by, app.current_user_id());
    NEW.approved_at := coalesce(NEW.approved_at, now());
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.status = 'approved' AND v_role = 'therapist' THEN
    RAISE EXCEPTION 'approved case meeting cannot be edited by therapist' USING ERRCODE = '42501';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS case_meetings_guard ON case_meetings;
CREATE TRIGGER case_meetings_guard
BEFORE INSERT OR UPDATE ON case_meetings
FOR EACH ROW EXECUTE FUNCTION app.guard_case_meeting();

CREATE OR REPLACE FUNCTION app.guard_retro_payment_case() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, app AS $$
DECLARE
  v_appt record;
  v_role text := coalesce(app.current_role(), '');
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'retro_payment_cases rows cannot be deleted' USING ERRCODE = '42501';
  END IF;

  SELECT client_id, service_registration_id INTO v_appt
  FROM appointments
  WHERE id = NEW.appointment_id AND tenant_id = NEW.tenant_id;
  IF NOT FOUND OR v_appt.client_id <> NEW.client_id THEN
    RAISE EXCEPTION 'retro payment appointment does not match client' USING ERRCODE = '23514';
  END IF;
  NEW.service_registration_id := coalesce(NEW.service_registration_id, v_appt.service_registration_id);

  IF NEW.status IN ('approved', 'rejected')
     AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM NEW.status) THEN
    IF v_role IS DISTINCT FROM 'owner' THEN
      RAISE EXCEPTION 'only owner may approve or reject retro payment cases' USING ERRCODE = '42501';
    END IF;
    NEW.decided_by := coalesce(NEW.decided_by, app.current_user_id());
    NEW.decided_at := coalesce(NEW.decided_at, now());
  END IF;

  IF NEW.status = 'completed' AND NEW.decided_by IS NULL THEN
    RAISE EXCEPTION 'retro payment case must be approved before completion' USING ERRCODE = '23514';
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS retro_payment_cases_guard ON retro_payment_cases;
CREATE TRIGGER retro_payment_cases_guard
BEFORE INSERT OR UPDATE OR DELETE ON retro_payment_cases
FOR EACH ROW EXECUTE FUNCTION app.guard_retro_payment_case();

CREATE OR REPLACE FUNCTION app.guard_cashbook_entry() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, app AS $$
DECLARE
  v_role text := coalesce(app.current_role(), '');
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'cashbook_entries rows cannot be deleted; void or add reversal' USING ERRCODE = '42501';
  END IF;

  NEW.fiscal_month := date_trunc('month', NEW.entry_date)::date;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.status = 'voided' AND OLD.status <> 'voided' AND v_role IS DISTINCT FROM 'owner' THEN
      RAISE EXCEPTION 'only owner may void a cashbook entry' USING ERRCODE = '42501';
    END IF;
    IF OLD.status = 'voided' THEN
      RAISE EXCEPTION 'voided cashbook entry is immutable' USING ERRCODE = '42501';
    END IF;
    NEW.updated_at := now();
  END IF;

  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS cashbook_entries_guard ON cashbook_entries;
CREATE TRIGGER cashbook_entries_guard
BEFORE INSERT OR UPDATE OR DELETE ON cashbook_entries
FOR EACH ROW EXECUTE FUNCTION app.guard_cashbook_entry();

CREATE OR REPLACE FUNCTION app.guard_audit_export_package() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, app AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'audit_export_packages rows cannot be deleted' USING ERRCODE = '42501';
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.status IN ('ready', 'expired') THEN
    IF NEW.title IS DISTINCT FROM OLD.title
       OR NEW.package_type IS DISTINCT FROM OLD.package_type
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

DROP TRIGGER IF EXISTS audit_export_packages_guard ON audit_export_packages;
CREATE TRIGGER audit_export_packages_guard
BEFORE UPDATE OR DELETE ON audit_export_packages
FOR EACH ROW EXECUTE FUNCTION app.guard_audit_export_package();

-- AU-10: 점검관용 읽기전용 링크 조회 (익명 접근 허용하되 토큰 해시 일치 시 최소 스냅샷만 반환 + 열람 로그)
CREATE OR REPLACE FUNCTION app.lookup_audit_share_link(p_token_hash text)
RETURNS TABLE (
  link_status text,
  link_id uuid,
  package_id uuid,
  label text,
  expires_at timestamptz,
  revoked_at timestamptz,
  access_count integer,
  package_title text,
  period_start date,
  period_end date,
  missing_count integer,
  summary_snapshot jsonb,
  manifest jsonb,
  generated_at timestamptz
)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, app AS $$
DECLARE
  v_rec record;
BEGIN
  SELECT
    l.id AS link_id,
    l.tenant_id,
    l.package_id,
    l.label,
    l.expires_at,
    l.revoked_at,
    l.access_count,
    p.title AS package_title,
    p.period_start,
    p.period_end,
    p.missing_count,
    p.summary_snapshot,
    p.manifest,
    p.generated_at
  INTO v_rec
  FROM audit_share_links l
  JOIN audit_export_packages p ON p.id = l.package_id AND p.tenant_id = l.tenant_id
  WHERE l.token_hash = p_token_hash
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN QUERY SELECT
      'not_found'::text, NULL::uuid, NULL::uuid, NULL::text, NULL::timestamptz, NULL::timestamptz,
      0, NULL::text, NULL::date, NULL::date, 0, '{}'::jsonb, '[]'::jsonb, NULL::timestamptz;
    RETURN;
  END IF;

  IF v_rec.revoked_at IS NOT NULL THEN
    RETURN QUERY SELECT
      'revoked'::text, v_rec.link_id, v_rec.package_id, v_rec.label, v_rec.expires_at, v_rec.revoked_at,
      v_rec.access_count, v_rec.package_title, v_rec.period_start, v_rec.period_end,
      v_rec.missing_count, '{}'::jsonb, '[]'::jsonb, v_rec.generated_at;
    RETURN;
  END IF;

  IF v_rec.expires_at <= now() THEN
    RETURN QUERY SELECT
      'expired'::text, v_rec.link_id, v_rec.package_id, v_rec.label, v_rec.expires_at, v_rec.revoked_at,
      v_rec.access_count, v_rec.package_title, v_rec.period_start, v_rec.period_end,
      v_rec.missing_count, '{}'::jsonb, '[]'::jsonb, v_rec.generated_at;
    RETURN;
  END IF;

  UPDATE audit_share_links
  SET access_count = audit_share_links.access_count + 1,
      last_accessed_at = now()
  WHERE id = v_rec.link_id;

  INSERT INTO audit_logs
    (tenant_id, actor_id, actor_name, action, entity, entity_id, summary, detail)
  VALUES (
    v_rec.tenant_id,
    NULL,
    '외부 점검관(읽기전용 링크)',
    'audit_share.access',
    'audit_share_link',
    v_rec.link_id,
    format('점검관 감사 링크 열람: %s', v_rec.label),
    jsonb_build_object('packageId', v_rec.package_id, 'accessCount', v_rec.access_count + 1)
  );

  RETURN QUERY SELECT
    'active'::text, v_rec.link_id, v_rec.package_id, v_rec.label, v_rec.expires_at, v_rec.revoked_at,
    v_rec.access_count + 1, v_rec.package_title, v_rec.period_start, v_rec.period_end,
    v_rec.missing_count, v_rec.summary_snapshot, v_rec.manifest, v_rec.generated_at;
END $$;

-- ---------------------------------------------------------------------------
-- 기본 프리셋 시드 함수 (PRD v1.8 AG-01~07 · AU-02 [별표 2] 가~자; 코드 상수 금지)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app.seed_audit_guard_rules_defaults(p_tenant_id uuid)
RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public, app AS $$
  INSERT INTO audit_guard_rules
    (tenant_id, service_type_id, rule_no, code, name, description, severity, enabled, params)
  VALUES
    (p_tenant_id, NULL, 'AG-01', 'school_morning', '학령기 아동 평일 오전 배정 경고',
     '만 6세 이상(취학) 아동의 평일 09:00~12:00 회기 배정 시 경고하고 사유(방학·휴교·학교방문 등)를 필수로 기록합니다.',
     'warn', true,
     '{"min_age_years": 6, "weekday_only": true, "start_hour": 9, "end_hour": 12, "require_reason": true, "allowed_reasons": ["방학", "휴교", "학교 방문", "원격수업", "체험학습", "기타"]}'::jsonb),
    (p_tenant_id, NULL, 'AG-02', 'overlap_voucher', '금지 바우처 조합 차단(다중 이용 허용)',
     'service_overlap_rules 금지 조합만 차단하며, 허용 조합 다중 이용은 통과합니다. 예외는 원장 승인 전용입니다.',
     'block', true,
     '{"use_overlap_matrix": true, "allow_multi_non_conflicting": true, "owner_exception_required": true}'::jsonb),
    (p_tenant_id, NULL, 'AG-03', 'price_cap', '공시 단가 임의 상향 차단',
     '청구·수납·본인부담 단가가 사업 프로필 유효 단가를 초과하면 차단하고 새 버전 등록을 안내합니다.',
     'block', true,
     '{"block_above_profile_price": true, "require_new_version_for_change": true}'::jsonb),
    (p_tenant_id, NULL, 'AG-04', 'copay_unpaid', '본인부담금 미납 아동 출석 처리 경고',
     '미납 잔액이 있는 아동의 출석 확정 시 경고하고 지침상 미납 서비스 중지 신청서 초안을 안내합니다.',
     'warn', true,
     '{"unpaid_threshold_krw": 1, "suggest_suspension_notice": true, "require_reason": true}'::jsonb),
    (p_tenant_id, NULL, 'AG-05', 'quota_exceed', '월·학기·연 회기 한도 초과 배정 차단',
     '사업 프로필의 회기·금액 한도가 잔여 1~2회일 때 경고하고 한도 초과 배정을 차단합니다.',
     'block', true,
     '{"warn_at_remaining": 2, "block_on_exceed": true}'::jsonb),
    (p_tenant_id, NULL, 'AG-06', 'consecutive_payment', '치료사 연속결제 경고 (기본 5분)',
     '동일 치료사의 직전 회기 종료 후 기준 시간(기본 5분) 이내 다음 아동 시작·결제 입력 시 경고하고 사유를 필수로 남깁니다.',
     'warn', true,
     '{"min_gap_minutes": 5, "scope": "same_therapist_next_client", "require_reason": true, "allowed_reasons": ["인접 교실", "이동 없이 대기", "보호자 요청", "시간 조정", "기타"]}'::jsonb),
    (p_tenant_id, NULL, 'AG-07', 'retro_payment', '소급결제 사후 서류 강제 연결',
     '제공일 이후 결제 또는 승인 취소 후 재결제 시 당일 소급결제 사유서와 제공기록지 연결을 요구하며 미완료 시 감사 패키지에 경고합니다.',
     'warn', true,
     '{"same_day_doc_required": true, "include_cancel_repay": true, "require_reason_doc": true, "require_session_note": true, "require_owner_approval": true, "flag_in_audit_package": true, "max_retro_days": 14}'::jsonb)
  ON CONFLICT (tenant_id, code) WHERE service_type_id IS NULL DO NOTHING;
$$;

CREATE OR REPLACE FUNCTION app.seed_audit_checklist_defaults(p_tenant_id uuid)
RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public, app AS $$
  INSERT INTO audit_checklist_items (
    tenant_id, template_code, item_code, annex_ref, domain, title, description, evidence_guide,
    link_route, check_mode, auto_check_key, auto_check_params, required, weight, sort_order
  )
  VALUES
    (p_tenant_id, 'default_2026', 'AU-ORG-01', '가', 'organization',
     '기관 연혁 기록부·운영규정·지정현황 및 배상책임보험 유효 여부',
     '제공기관 지정정보, 연혁, 운영규정 최신 버전 및 기관장 배상책임보험 유효기간(만료 D-30)을 점검합니다.',
     '제공기관 지정서, 연혁 기록부, 운영규정, 배상책임보험 증권',
     '/audit?tab=org', 'auto', 'org_profile.valid',
     '{"warn_days_before_expiry": 30}'::jsonb, true, 10, 10),
    (p_tenant_id, 'default_2026', 'AU-HR-01', '나·다', 'hr_qualification',
     '제공인력 인사카드·근로계약서·자격증 비치 여부',
     '재직 중인 전체 종사자의 인사카드·근로계약서·자격증 사본 및 제공인력 명부를 확인합니다.',
     '인사카드, 근로계약서, 자격증 사본, 제공인력 명부',
     '/audit?tab=hr', 'auto', 'hr.contract_and_license',
     '{}'::jsonb, true, 10, 20),
    (p_tenant_id, 'default_2026', 'AU-HR-02', '아·4', 'hr_qualification',
     '4대보험·배상책임보험·보수교육·전력조회 만료(D-30) 점검',
     '제공인력의 4대보험·배상보험·보수교육·범죄경력조회 만료 임박(30일 이내) 또는 경과 서류가 없는지 점검합니다.',
     '4대보험 가입확인서, 배상보험 증권, 보수교육 이수증, 전력조회 회보서',
     '/audit?tab=hr', 'auto', 'hr.insurance_and_expiry',
     '{"warn_days_before_expiry": 30}'::jsonb, true, 15, 30),
    (p_tenant_id, 'default_2026', 'AU-SVC-01', '라', 'service_delivery',
     '제공기록지(회기 일지) 작성·승인 및 보호자 확인 완료 여부',
     '점검 기간 완료(done) 회기의 제공기록지 작성·승인 누락 여부를 점검합니다.',
     '[서식 11호] 월별 서비스 제공기록지, 승인 일지 묶음',
     '/notes?missing=1', 'auto', 'notes.approval_and_sign',
     '{"min_rate_percent": 100}'::jsonb, true, 15, 40),
    (p_tenant_id, 'default_2026', 'AU-SVC-02', '라', 'service_delivery',
     '[서식 11-1호] 6개월 단위 서비스 제공계획 평가 도래·경과 점검',
     '등록 6개월 이상 경과한 활성 이용 아동의 제공계획서·재평가 기록을 확인합니다.',
     '[서식 11-1호] 서비스 제공계획서 및 6개월 평가서',
     '/clients', 'semi_auto', 'notes.six_month_eval',
     '{"eval_cycle_days": 180}'::jsonb, true, 10, 50),
    (p_tenant_id, 'default_2026', 'AU-CON-01', '라·자', 'consent_privacy',
     '[서식 14호] 개인정보·민감정보·법정대리인 동의서 징구 여부',
     '활성 이용 아동 전원의 필수 동의서(만 14세 미만 법정대리인 포함) 징구율을 점검합니다.',
     '[서식 14호] 개인정보 수집·이용·민감정보 동의서 원장',
     '/clients', 'auto', 'consent.coverage',
     '{"min_rate_percent": 100}'::jsonb, true, 10, 60),
    (p_tenant_id, 'default_2026', 'AU-ACC-01', '아', 'accounting_voucher',
     '본인부담금 미납 아동 점검 및 미납 중지 안내 (AG-04)',
     '점검 기간 완료·예정 회기 대비 본인부담 미납 잔액 발생 아동을 점검합니다.',
     '수납 원장, 미수금 목록, 미납 서비스 중지 신청서',
     '/payments', 'auto', 'copay.unpaid_check',
     '{}'::jsonb, true, 10, 70),
    (p_tenant_id, 'default_2026', 'AU-ACC-02', '라', 'accounting_voucher',
     '회기·금액 한도 초과 및 잔여 소멸 임박 점검 (AG-05)',
     '바우처 계좌의 잔여 회기 부족(2회 이하) 또는 만료 경과 이용 건을 점검합니다.',
     '바우처 잔여 관리 대장',
     '/clients', 'auto', 'voucher.quota_check',
     '{"warn_at_remaining": 2}'::jsonb, true, 5, 80),
    (p_tenant_id, 'default_2026', 'AU-ACC-03', '바·사', 'accounting_voucher',
     '사업별 분리 회계·금전출납부 기록 및 차액 0원 검증 (AU-08)',
     '기존 사업과 바우처 사업별 수입·지출 분리 집계 및 증빙 연결 상태를 점검합니다.',
     '사업별 금전출납부, 예산서·결산서 초안, 결제영수증·급여명세',
     '/audit?tab=cashbook', 'auto', 'cashbook.separated_accounting',
     '{}'::jsonb, true, 10, 90),
    (p_tenant_id, 'default_2026', 'AU-GRD-01', '아·자', 'accounting_voucher',
     'AG-06 연속결제 사유·AG-07 소급결제 사유서/제공기록지 연결 완료 (AU-09)',
     '소급결제 미승인·증빙 미첨부·제공기록지 미연결 건이 0건인지 확인합니다.',
     '소급결제 사유서, 제공기록지, 연속결제 사유 감사로그',
     '/audit?tab=guards', 'auto', 'guard.ag06_ag07_clear',
     '{}'::jsonb, true, 15, 100),
    (p_tenant_id, 'default_2026', 'AU-QUA-01', '마', 'quality_evaluation',
     '월간 사례회의록 승인 및 보호자·제공인력 만족도 조사 실시 (AU-07)',
     '점검 기간 내 승인된 사례회의록과 만족도 조사 실시·개선조치 환류 기록을 확인합니다.',
     '승인된 사례회의록, 만족도 조사 집계표·개선조치 보고',
     '/audit?tab=quality', 'auto', 'quality.meetings_and_surveys',
     '{"min_meetings": 1, "min_surveys": 1}'::jsonb, true, 10, 110),
    (p_tenant_id, 'default_2026', 'AU-SAF-01', '자', 'facility_safety',
     '시설 안전·소방 점검 일지(반기 1회) 및 보완 조치 완료 여부 (AU-05)',
     '반기(180일) 이내 시설·소방 점검 실시 여부와 미조치(보완) 건 0건 여부를 점검합니다.',
     '시설 안전·소방 점검 일지, 보완 조치 완료 증빙',
     '/audit?tab=org', 'auto', 'safety.logs_recent',
     '{"max_age_days": 180}'::jsonb, true, 10, 120)
  ON CONFLICT (tenant_id, template_code, item_code) DO NOTHING;
$$;

SELECT app.seed_audit_guard_rules_defaults(id) FROM tenants;
SELECT app.seed_audit_checklist_defaults(id) FROM tenants;

-- ---------------------------------------------------------------------------
-- RLS 활성화 + 강제 (11개 테이블 전체)
-- ---------------------------------------------------------------------------
ALTER TABLE audit_guard_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE org_profile ENABLE ROW LEVEL SECURITY;
ALTER TABLE staff_hr_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE facility_safety_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE case_meetings ENABLE ROW LEVEL SECURITY;
ALTER TABLE satisfaction_surveys ENABLE ROW LEVEL SECURITY;
ALTER TABLE retro_payment_cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE cashbook_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_checklist_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_export_packages ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_share_links ENABLE ROW LEVEL SECURITY;

ALTER TABLE audit_guard_rules FORCE ROW LEVEL SECURITY;
ALTER TABLE org_profile FORCE ROW LEVEL SECURITY;
ALTER TABLE staff_hr_documents FORCE ROW LEVEL SECURITY;
ALTER TABLE facility_safety_logs FORCE ROW LEVEL SECURITY;
ALTER TABLE case_meetings FORCE ROW LEVEL SECURITY;
ALTER TABLE satisfaction_surveys FORCE ROW LEVEL SECURITY;
ALTER TABLE retro_payment_cases FORCE ROW LEVEL SECURITY;
ALTER TABLE cashbook_entries FORCE ROW LEVEL SECURITY;
ALTER TABLE audit_checklist_items FORCE ROW LEVEL SECURITY;
ALTER TABLE audit_export_packages FORCE ROW LEVEL SECURITY;
ALTER TABLE audit_share_links FORCE ROW LEVEL SECURITY;

-- Policies: audit_guard_rules (owner만 수정, manager/therapist 조회)
DROP POLICY IF EXISTS audit_guard_rules_select ON audit_guard_rules;
CREATE POLICY audit_guard_rules_select ON audit_guard_rules FOR SELECT
  USING (
    tenant_id = app.current_tenant_id()
    AND app.current_role() IN ('owner', 'manager', 'therapist')
  );

DROP POLICY IF EXISTS audit_guard_rules_write ON audit_guard_rules;
CREATE POLICY audit_guard_rules_write ON audit_guard_rules FOR INSERT
  WITH CHECK (tenant_id = app.current_tenant_id() AND app.current_role() = 'owner');

DROP POLICY IF EXISTS audit_guard_rules_update ON audit_guard_rules;
CREATE POLICY audit_guard_rules_update ON audit_guard_rules FOR UPDATE
  USING (tenant_id = app.current_tenant_id() AND app.current_role() = 'owner')
  WITH CHECK (tenant_id = app.current_tenant_id() AND app.current_role() = 'owner');

-- Policies: org_profile
DROP POLICY IF EXISTS org_profile_select ON org_profile;
CREATE POLICY org_profile_select ON org_profile FOR SELECT
  USING (
    tenant_id = app.current_tenant_id()
    AND app.current_role() IN ('owner', 'manager', 'therapist')
  );

DROP POLICY IF EXISTS org_profile_insert ON org_profile;
CREATE POLICY org_profile_insert ON org_profile FOR INSERT
  WITH CHECK (tenant_id = app.current_tenant_id() AND app.current_role() IN ('owner', 'manager'));

DROP POLICY IF EXISTS org_profile_update ON org_profile;
CREATE POLICY org_profile_update ON org_profile FOR UPDATE
  USING (tenant_id = app.current_tenant_id() AND app.current_role() IN ('owner', 'manager'))
  WITH CHECK (tenant_id = app.current_tenant_id() AND app.current_role() IN ('owner', 'manager'));

-- Policies: staff_hr_documents (DELETE는 owner 전용)
DROP POLICY IF EXISTS staff_hr_documents_select ON staff_hr_documents;
CREATE POLICY staff_hr_documents_select ON staff_hr_documents FOR SELECT
  USING (
    tenant_id = app.current_tenant_id()
    AND (
      app.current_role() IN ('owner', 'manager')
      OR (app.current_role() = 'therapist' AND staff_id = app.current_user_id())
    )
  );

DROP POLICY IF EXISTS staff_hr_documents_insert ON staff_hr_documents;
CREATE POLICY staff_hr_documents_insert ON staff_hr_documents FOR INSERT
  WITH CHECK (
    tenant_id = app.current_tenant_id()
    AND (
      app.current_role() IN ('owner', 'manager')
      OR (
        app.current_role() = 'therapist'
        AND staff_id = app.current_user_id()
        AND status = 'pending'
        AND verified_by IS NULL
        AND verified_at IS NULL
      )
    )
  );

DROP POLICY IF EXISTS staff_hr_documents_update ON staff_hr_documents;
CREATE POLICY staff_hr_documents_update ON staff_hr_documents FOR UPDATE
  USING (tenant_id = app.current_tenant_id() AND app.current_role() IN ('owner', 'manager'))
  WITH CHECK (tenant_id = app.current_tenant_id() AND app.current_role() IN ('owner', 'manager'));

DROP POLICY IF EXISTS staff_hr_documents_delete ON staff_hr_documents;
CREATE POLICY staff_hr_documents_delete ON staff_hr_documents FOR DELETE
  USING (tenant_id = app.current_tenant_id() AND app.current_role() = 'owner');

-- Policies: facility_safety_logs (DELETE는 owner 전용)
DROP POLICY IF EXISTS facility_safety_logs_select ON facility_safety_logs;
CREATE POLICY facility_safety_logs_select ON facility_safety_logs FOR SELECT
  USING (
    tenant_id = app.current_tenant_id()
    AND app.current_role() IN ('owner', 'manager', 'therapist')
  );

DROP POLICY IF EXISTS facility_safety_logs_insert ON facility_safety_logs;
CREATE POLICY facility_safety_logs_insert ON facility_safety_logs FOR INSERT
  WITH CHECK (tenant_id = app.current_tenant_id() AND app.current_role() IN ('owner', 'manager'));

DROP POLICY IF EXISTS facility_safety_logs_update ON facility_safety_logs;
CREATE POLICY facility_safety_logs_update ON facility_safety_logs FOR UPDATE
  USING (tenant_id = app.current_tenant_id() AND app.current_role() IN ('owner', 'manager'))
  WITH CHECK (tenant_id = app.current_tenant_id() AND app.current_role() IN ('owner', 'manager'));

DROP POLICY IF EXISTS facility_safety_logs_delete ON facility_safety_logs;
CREATE POLICY facility_safety_logs_delete ON facility_safety_logs FOR DELETE
  USING (tenant_id = app.current_tenant_id() AND app.current_role() = 'owner');

-- Policies: case_meetings (DELETE는 owner 전용)
DROP POLICY IF EXISTS case_meetings_select ON case_meetings;
CREATE POLICY case_meetings_select ON case_meetings FOR SELECT
  USING (
    tenant_id = app.current_tenant_id()
    AND (
      app.current_role() IN ('owner', 'manager')
      OR (
        app.current_role() = 'therapist'
        AND (
          client_id IS NULL
          OR created_by = app.current_user_id()
          OR app.current_user_id() = ANY(participant_user_ids)
          OR app.can_access_client(client_id)
        )
      )
    )
  );

DROP POLICY IF EXISTS case_meetings_insert_manage ON case_meetings;
CREATE POLICY case_meetings_insert_manage ON case_meetings FOR INSERT
  WITH CHECK (tenant_id = app.current_tenant_id() AND app.current_role() IN ('owner', 'manager'));

DROP POLICY IF EXISTS case_meetings_update_manage ON case_meetings;
CREATE POLICY case_meetings_update_manage ON case_meetings FOR UPDATE
  USING (tenant_id = app.current_tenant_id() AND app.current_role() IN ('owner', 'manager'))
  WITH CHECK (tenant_id = app.current_tenant_id() AND app.current_role() IN ('owner', 'manager'));

DROP POLICY IF EXISTS case_meetings_delete_owner ON case_meetings;
CREATE POLICY case_meetings_delete_owner ON case_meetings FOR DELETE
  USING (tenant_id = app.current_tenant_id() AND app.current_role() = 'owner');

DROP POLICY IF EXISTS case_meetings_therapist_draft_insert ON case_meetings;
CREATE POLICY case_meetings_therapist_draft_insert ON case_meetings FOR INSERT
  WITH CHECK (
    tenant_id = app.current_tenant_id()
    AND app.current_role() = 'therapist'
    AND status = 'draft'
    AND created_by = app.current_user_id()
    AND updated_by = app.current_user_id()
    AND (client_id IS NULL OR app.can_access_client(client_id))
  );

DROP POLICY IF EXISTS case_meetings_therapist_draft_update ON case_meetings;
CREATE POLICY case_meetings_therapist_draft_update ON case_meetings FOR UPDATE
  USING (
    tenant_id = app.current_tenant_id()
    AND app.current_role() = 'therapist'
    AND status = 'draft'
    AND created_by = app.current_user_id()
  )
  WITH CHECK (
    tenant_id = app.current_tenant_id()
    AND app.current_role() = 'therapist'
    AND status = 'draft'
    AND updated_by = app.current_user_id()
  );

-- Policies: satisfaction_surveys
DROP POLICY IF EXISTS satisfaction_surveys_select ON satisfaction_surveys;
CREATE POLICY satisfaction_surveys_select ON satisfaction_surveys FOR SELECT
  USING (
    tenant_id = app.current_tenant_id()
    AND (
      app.current_role() IN ('owner', 'manager')
      OR (
        app.current_role() = 'guardian'
        AND NOT is_anonymous
        AND guardian_id IS NOT NULL
        AND app.is_my_guardian_id(guardian_id)
      )
    )
  );

DROP POLICY IF EXISTS satisfaction_surveys_insert_manage ON satisfaction_surveys;
CREATE POLICY satisfaction_surveys_insert_manage ON satisfaction_surveys FOR INSERT
  WITH CHECK (tenant_id = app.current_tenant_id() AND app.current_role() IN ('owner', 'manager'));

DROP POLICY IF EXISTS satisfaction_surveys_update_manage ON satisfaction_surveys;
CREATE POLICY satisfaction_surveys_update_manage ON satisfaction_surveys FOR UPDATE
  USING (tenant_id = app.current_tenant_id() AND app.current_role() IN ('owner', 'manager'))
  WITH CHECK (tenant_id = app.current_tenant_id() AND app.current_role() IN ('owner', 'manager'));

DROP POLICY IF EXISTS satisfaction_surveys_guardian_insert ON satisfaction_surveys;
CREATE POLICY satisfaction_surveys_guardian_insert ON satisfaction_surveys FOR INSERT
  WITH CHECK (
    tenant_id = app.current_tenant_id()
    AND app.current_role() = 'guardian'
    AND channel = 'online'
    AND action_taken = ''
    AND action_recorded_by IS NULL
    AND (
      (is_anonymous AND client_id IS NULL AND guardian_id IS NULL)
      OR (
        NOT is_anonymous
        AND guardian_id IS NOT NULL
        AND app.is_my_guardian_id(guardian_id)
        AND (client_id IS NULL OR app.can_access_client(client_id))
      )
    )
  );

-- Policies: retro_payment_cases (승인/반려는 트리거로 owner 전용)
DROP POLICY IF EXISTS retro_payment_cases_select ON retro_payment_cases;
CREATE POLICY retro_payment_cases_select ON retro_payment_cases FOR SELECT
  USING (
    tenant_id = app.current_tenant_id()
    AND (
      app.current_role() IN ('owner', 'manager')
      OR (app.current_role() = 'therapist' AND app.can_access_appointment(appointment_id))
    )
  );

DROP POLICY IF EXISTS retro_payment_cases_insert ON retro_payment_cases;
CREATE POLICY retro_payment_cases_insert ON retro_payment_cases FOR INSERT
  WITH CHECK (tenant_id = app.current_tenant_id() AND app.current_role() IN ('owner', 'manager'));

DROP POLICY IF EXISTS retro_payment_cases_update ON retro_payment_cases;
CREATE POLICY retro_payment_cases_update ON retro_payment_cases FOR UPDATE
  USING (tenant_id = app.current_tenant_id() AND app.current_role() IN ('owner', 'manager'))
  WITH CHECK (tenant_id = app.current_tenant_id() AND app.current_role() IN ('owner', 'manager'));

-- Policies: cashbook_entries (voided 전환은 트리거로 owner 전용)
DROP POLICY IF EXISTS cashbook_entries_select ON cashbook_entries;
CREATE POLICY cashbook_entries_select ON cashbook_entries FOR SELECT
  USING (tenant_id = app.current_tenant_id() AND app.current_role() IN ('owner', 'manager'));

DROP POLICY IF EXISTS cashbook_entries_insert ON cashbook_entries;
CREATE POLICY cashbook_entries_insert ON cashbook_entries FOR INSERT
  WITH CHECK (tenant_id = app.current_tenant_id() AND app.current_role() IN ('owner', 'manager'));

DROP POLICY IF EXISTS cashbook_entries_update ON cashbook_entries;
CREATE POLICY cashbook_entries_update ON cashbook_entries FOR UPDATE
  USING (tenant_id = app.current_tenant_id() AND app.current_role() IN ('owner', 'manager'))
  WITH CHECK (tenant_id = app.current_tenant_id() AND app.current_role() IN ('owner', 'manager'));

-- Policies: audit_checklist_items
DROP POLICY IF EXISTS audit_checklist_items_select ON audit_checklist_items;
CREATE POLICY audit_checklist_items_select ON audit_checklist_items FOR SELECT
  USING (tenant_id = app.current_tenant_id() AND app.current_role() IN ('owner', 'manager'));

DROP POLICY IF EXISTS audit_checklist_items_insert ON audit_checklist_items;
CREATE POLICY audit_checklist_items_insert ON audit_checklist_items FOR INSERT
  WITH CHECK (tenant_id = app.current_tenant_id() AND app.current_role() IN ('owner', 'manager'));

DROP POLICY IF EXISTS audit_checklist_items_update ON audit_checklist_items;
CREATE POLICY audit_checklist_items_update ON audit_checklist_items FOR UPDATE
  USING (tenant_id = app.current_tenant_id() AND app.current_role() IN ('owner', 'manager'))
  WITH CHECK (tenant_id = app.current_tenant_id() AND app.current_role() IN ('owner', 'manager'));

-- Policies: audit_export_packages (owner/manager 생성·조회·다운로드, 감사로그 필수)
DROP POLICY IF EXISTS audit_export_packages_select ON audit_export_packages;
CREATE POLICY audit_export_packages_select ON audit_export_packages FOR SELECT
  USING (tenant_id = app.current_tenant_id() AND app.current_role() IN ('owner', 'manager'));

DROP POLICY IF EXISTS audit_export_packages_insert ON audit_export_packages;
CREATE POLICY audit_export_packages_insert ON audit_export_packages FOR INSERT
  WITH CHECK (
    tenant_id = app.current_tenant_id()
    AND app.current_role() IN ('owner', 'manager')
    AND requested_by = app.current_user_id()
  );

DROP POLICY IF EXISTS audit_export_packages_update ON audit_export_packages;
CREATE POLICY audit_export_packages_update ON audit_export_packages FOR UPDATE
  USING (tenant_id = app.current_tenant_id() AND app.current_role() IN ('owner', 'manager'))
  WITH CHECK (tenant_id = app.current_tenant_id() AND app.current_role() IN ('owner', 'manager'));

-- Policies: audit_share_links (AU-10: 발급·폐기·삭제 owner 전용, manager 조회만)
DROP POLICY IF EXISTS audit_share_links_select ON audit_share_links;
CREATE POLICY audit_share_links_select ON audit_share_links FOR SELECT
  USING (tenant_id = app.current_tenant_id() AND app.current_role() IN ('owner', 'manager'));

DROP POLICY IF EXISTS audit_share_links_insert ON audit_share_links;
CREATE POLICY audit_share_links_insert ON audit_share_links FOR INSERT
  WITH CHECK (
    tenant_id = app.current_tenant_id()
    AND app.current_role() = 'owner'
    AND created_by = app.current_user_id()
  );

DROP POLICY IF EXISTS audit_share_links_update ON audit_share_links;
CREATE POLICY audit_share_links_update ON audit_share_links FOR UPDATE
  USING (tenant_id = app.current_tenant_id() AND app.current_role() = 'owner')
  WITH CHECK (tenant_id = app.current_tenant_id() AND app.current_role() = 'owner');

DROP POLICY IF EXISTS audit_share_links_delete ON audit_share_links;
CREATE POLICY audit_share_links_delete ON audit_share_links FOR DELETE
  USING (tenant_id = app.current_tenant_id() AND app.current_role() = 'owner');

-- 치료사 본인 인사서류 제출·사례회의 초안 감사 로그 허용
DROP POLICY IF EXISTS audit_logs_insert_therapist_audit_pkg ON audit_logs;
CREATE POLICY audit_logs_insert_therapist_audit_pkg ON audit_logs FOR INSERT
  WITH CHECK (
    tenant_id = app.current_tenant_id()
    AND app.current_role() = 'therapist'
    AND actor_id = app.current_user_id()
    AND (action LIKE 'hr_doc.%' OR action LIKE 'case_meeting.%' OR action LIKE 'guard.%')
  );

-- ---------------------------------------------------------------------------
-- 앱 역할(khcenter_app) 최소 권한 부여
-- ---------------------------------------------------------------------------
GRANT SELECT, INSERT, UPDATE ON audit_guard_rules TO khcenter_app;
GRANT SELECT, INSERT, UPDATE ON org_profile TO khcenter_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON staff_hr_documents TO khcenter_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON facility_safety_logs TO khcenter_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON case_meetings TO khcenter_app;
GRANT SELECT, INSERT, UPDATE ON satisfaction_surveys TO khcenter_app;
GRANT SELECT, INSERT, UPDATE ON retro_payment_cases TO khcenter_app;
GRANT SELECT, INSERT, UPDATE ON cashbook_entries TO khcenter_app;
GRANT SELECT, INSERT, UPDATE ON audit_checklist_items TO khcenter_app;
GRANT SELECT, INSERT, UPDATE ON audit_export_packages TO khcenter_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON audit_share_links TO khcenter_app;

GRANT EXECUTE ON FUNCTION app.is_my_guardian_id(uuid) TO khcenter_app;
GRANT EXECUTE ON FUNCTION app.guard_case_meeting() TO khcenter_app;
GRANT EXECUTE ON FUNCTION app.guard_retro_payment_case() TO khcenter_app;
GRANT EXECUTE ON FUNCTION app.guard_cashbook_entry() TO khcenter_app;
GRANT EXECUTE ON FUNCTION app.guard_audit_export_package() TO khcenter_app;
GRANT EXECUTE ON FUNCTION app.lookup_audit_share_link(text) TO khcenter_app;
GRANT EXECUTE ON FUNCTION app.seed_audit_guard_rules_defaults(uuid) TO khcenter_app;
GRANT EXECUTE ON FUNCTION app.seed_audit_checklist_defaults(uuid) TO khcenter_app;

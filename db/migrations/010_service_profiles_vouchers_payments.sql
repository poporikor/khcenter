-- Stage 5: service profile versions, child voucher balances, simple payments,
-- and the audit trail required for blocked overlaps and manual balance changes.
-- Profile changes are append-only rows with an effective date; sessions and
-- settlements keep reading the version that was effective on their date.

CREATE TABLE IF NOT EXISTS service_profile_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  service_type_id uuid NOT NULL,
  version integer NOT NULL CHECK (version > 0),
  effective_from date NOT NULL,
  unit_price integer NOT NULL CHECK (unit_price >= 0),
  grade_table jsonb NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(grade_table) = 'array'),
  monthly_session_limit integer
    CHECK (monthly_session_limit IS NULL OR monthly_session_limit > 0),
  term_session_limit integer
    CHECK (term_session_limit IS NULL OR term_session_limit > 0),
  billing_cycle text NOT NULL
    CHECK (billing_cycle IN ('evoucher_3period', 'monthly', 'term', 'immediate')),
  form_set text NOT NULL DEFAULT '',
  record_items text[] NOT NULL DEFAULT '{}',
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, service_type_id, version),
  UNIQUE (tenant_id, service_type_id, effective_from),
  UNIQUE (id, tenant_id),
  FOREIGN KEY (service_type_id, tenant_id)
    REFERENCES service_types(id, tenant_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS voucher_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  registration_id uuid NOT NULL,
  profile_version_id uuid NOT NULL,
  grade_code text NOT NULL,
  grade_label text NOT NULL,
  income_basis text NOT NULL DEFAULT '',
  government_support integer NOT NULL DEFAULT 0 CHECK (government_support >= 0),
  self_pay integer NOT NULL DEFAULT 0 CHECK (self_pay >= 0),
  period_start date NOT NULL,
  period_end date NOT NULL,
  monthly_limit integer NOT NULL CHECK (monthly_limit > 0),
  term_limit integer CHECK (term_limit IS NULL OR term_limit > 0),
  remaining_sessions integer NOT NULL DEFAULT 0 CHECK (remaining_sessions >= 0),
  expires_on date NOT NULL,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, registration_id),
  UNIQUE (id, tenant_id),
  CHECK (period_end >= period_start),
  CHECK (expires_on >= period_start),
  FOREIGN KEY (registration_id, tenant_id)
    REFERENCES client_service_registrations(id, tenant_id) ON DELETE CASCADE,
  FOREIGN KEY (profile_version_id, tenant_id)
    REFERENCES service_profile_versions(id, tenant_id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  client_id uuid NOT NULL,
  service_registration_id uuid,
  appointment_id uuid,
  billing_month date NOT NULL,
  category text NOT NULL CHECK (category IN ('private', 'copay')),
  amount integer NOT NULL CHECK (amount > 0),
  paid_on date NOT NULL DEFAULT current_date,
  method text,
  memo text,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, tenant_id),
  CHECK (billing_month = date_trunc('month', billing_month)::date),
  FOREIGN KEY (client_id, tenant_id) REFERENCES clients(id, tenant_id) ON DELETE CASCADE,
  FOREIGN KEY (service_registration_id, tenant_id)
    REFERENCES client_service_registrations(id, tenant_id) ON DELETE SET NULL,
  FOREIGN KEY (appointment_id, tenant_id)
    REFERENCES appointments(id, tenant_id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  actor_id uuid REFERENCES users(id) ON DELETE SET NULL,
  actor_name text NOT NULL DEFAULT '',
  action text NOT NULL,
  entity text NOT NULL,
  entity_id uuid,
  summary text NOT NULL DEFAULT '',
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS service_profile_versions_current_idx
  ON service_profile_versions (tenant_id, service_type_id, effective_from DESC, version DESC);
CREATE INDEX IF NOT EXISTS voucher_accounts_low_idx
  ON voucher_accounts (tenant_id, remaining_sessions, expires_on);
CREATE INDEX IF NOT EXISTS payments_month_idx
  ON payments (tenant_id, billing_month, client_id);
CREATE INDEX IF NOT EXISTS audit_logs_entity_idx
  ON audit_logs (tenant_id, entity, entity_id, created_at DESC);

-- A payment may name a session; the session fixes the child and service.
CREATE OR REPLACE FUNCTION app.guard_payment() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, app AS $$
DECLARE
  v_appt record;
  v_reg record;
BEGIN
  IF NEW.appointment_id IS NOT NULL THEN
    SELECT client_id, service_registration_id INTO v_appt
    FROM appointments
    WHERE id = NEW.appointment_id AND tenant_id = NEW.tenant_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'payment appointment not found' USING ERRCODE = '23514';
    END IF;
    IF v_appt.client_id <> NEW.client_id THEN
      RAISE EXCEPTION 'payment child must match the session' USING ERRCODE = '23514';
    END IF;
    IF NEW.service_registration_id IS NOT NULL
       AND v_appt.service_registration_id IS NOT NULL
       AND NEW.service_registration_id <> v_appt.service_registration_id THEN
      RAISE EXCEPTION 'payment service must match the session' USING ERRCODE = '23514';
    END IF;
    NEW.service_registration_id := coalesce(NEW.service_registration_id, v_appt.service_registration_id);
  END IF;

  IF NEW.service_registration_id IS NOT NULL THEN
    SELECT client_id INTO v_reg
    FROM client_service_registrations
    WHERE id = NEW.service_registration_id AND tenant_id = NEW.tenant_id;
    IF NOT FOUND OR v_reg.client_id <> NEW.client_id THEN
      RAISE EXCEPTION 'payment service does not belong to this child' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS payments_guard ON payments;
CREATE TRIGGER payments_guard
BEFORE INSERT OR UPDATE ON payments
FOR EACH ROW EXECUTE FUNCTION app.guard_payment();

-- A balance belongs to an active registration and the profile version that
-- was effective when it was opened.
CREATE OR REPLACE FUNCTION app.guard_voucher_account() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, app AS $$
DECLARE
  v_reg record;
  v_version record;
BEGIN
  SELECT client_id, service_type_id, status INTO v_reg
  FROM client_service_registrations
  WHERE id = NEW.registration_id AND tenant_id = NEW.tenant_id;
  IF NOT FOUND OR v_reg.status <> 'active' THEN
    RAISE EXCEPTION 'voucher registration must be active' USING ERRCODE = '23514';
  END IF;

  SELECT service_type_id INTO v_version
  FROM service_profile_versions
  WHERE id = NEW.profile_version_id AND tenant_id = NEW.tenant_id;
  IF NOT FOUND OR v_version.service_type_id <> v_reg.service_type_id THEN
    RAISE EXCEPTION 'voucher profile version does not match the service' USING ERRCODE = '23514';
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS voucher_accounts_guard ON voucher_accounts;
CREATE TRIGGER voucher_accounts_guard
BEFORE INSERT OR UPDATE ON voucher_accounts
FOR EACH ROW EXECUTE FUNCTION app.guard_voucher_account();

-- Defaults stay in one place so fresh seeds and existing local databases get
-- the same editable presets. Names never live in application code.
CREATE OR REPLACE FUNCTION app.seed_service_profile_defaults(p_tenant_id uuid)
RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public, app AS $$
  INSERT INTO service_profile_versions (
    tenant_id, service_type_id, version, effective_from, unit_price, grade_table,
    monthly_session_limit, term_session_limit, billing_cycle, form_set, record_items
  )
  SELECT
    st.tenant_id,
    st.id,
    1,
    DATE '2026-01-01',
    CASE st.code
      WHEN 'dev_rehab' THEN 45000
      WHEN 'infant_dev' THEN 40000
      WHEN 'edu_office' THEN 50000
      WHEN 'child_psy' THEN 45000
      WHEN 'private' THEN 70000
      WHEN 'school_support' THEN 55000
      ELSE 60000
    END,
    CASE st.code
      WHEN 'dev_rehab' THEN jsonb_build_array(
        jsonb_build_object('code', 'A', 'label', '가형', 'incomeBasis', '기준중위 70% 이하', 'governmentSupport', 40000, 'selfPay', 5000),
        jsonb_build_object('code', 'B', 'label', '나형', 'incomeBasis', '기준중위 70~120%', 'governmentSupport', 30000, 'selfPay', 15000),
        jsonb_build_object('code', 'C', 'label', '다형', 'incomeBasis', '기준중위 120~180%', 'governmentSupport', 20000, 'selfPay', 25000),
        jsonb_build_object('code', 'D', 'label', '라형', 'incomeBasis', '기준중위 180% 초과', 'governmentSupport', 0, 'selfPay', 45000)
      )
      WHEN 'infant_dev' THEN jsonb_build_array(
        jsonb_build_object('code', 'A', 'label', '가형', 'incomeBasis', '기준중위 70% 이하', 'governmentSupport', 35000, 'selfPay', 5000),
        jsonb_build_object('code', 'B', 'label', '나형', 'incomeBasis', '기준중위 70~120%', 'governmentSupport', 25000, 'selfPay', 15000),
        jsonb_build_object('code', 'C', 'label', '다형', 'incomeBasis', '기준중위 120% 초과', 'governmentSupport', 15000, 'selfPay', 25000)
      )
      WHEN 'edu_office' THEN jsonb_build_array(
        jsonb_build_object('code', 'EDU', 'label', '교육청 지원', 'incomeBasis', '교육청 기준', 'governmentSupport', 40000, 'selfPay', 10000)
      )
      WHEN 'child_psy' THEN jsonb_build_array(
        jsonb_build_object('code', 'A', 'label', '가형', 'incomeBasis', '기준중위 70% 이하', 'governmentSupport', 40000, 'selfPay', 5000),
        jsonb_build_object('code', 'B', 'label', '나형', 'incomeBasis', '기준중위 70~120%', 'governmentSupport', 30000, 'selfPay', 15000),
        jsonb_build_object('code', 'C', 'label', '다형', 'incomeBasis', '기준중위 120% 초과', 'governmentSupport', 20000, 'selfPay', 25000)
      )
      WHEN 'private' THEN jsonb_build_array(
        jsonb_build_object('code', 'PRIVATE', 'label', '자비', 'incomeBasis', '해당 없음', 'governmentSupport', 0, 'selfPay', 70000)
      )
      WHEN 'school_support' THEN jsonb_build_array(
        jsonb_build_object('code', 'SCHOOL', 'label', '학교지원', 'incomeBasis', '학교 기준', 'governmentSupport', 45000, 'selfPay', 10000)
      )
      ELSE jsonb_build_array(
        jsonb_build_object('code', 'BASIC', 'label', '기본', 'incomeBasis', '해당 없음', 'governmentSupport', 0, 'selfPay', 60000)
      )
    END,
    CASE st.code
      WHEN 'private' THEN NULL
      WHEN 'infant_dev' THEN 12
      WHEN 'edu_office' THEN 8
      WHEN 'child_psy' THEN 8
      WHEN 'school_support' THEN 8
      ELSE 16
    END,
    CASE st.code
      WHEN 'private' THEN NULL
      WHEN 'infant_dev' THEN 36
      WHEN 'edu_office' THEN 20
      WHEN 'child_psy' THEN 24
      WHEN 'school_support' THEN 16
      ELSE 48
    END,
    st.billing_cycle,
    CASE st.code
      WHEN 'dev_rehab' THEN '발달재활 표준 서식(센터 확정 전)'
      WHEN 'infant_dev' THEN '영유아발달지원 표준 서식(센터 확정 전)'
      WHEN 'edu_office' THEN '교육청 바우처 서식(센터 확정 전)'
      WHEN 'child_psy' THEN '심리지원 표준 서식(센터 확정 전)'
      WHEN 'private' THEN '자비 회기 일지·영수증(센터 확정 전)'
      WHEN 'school_support' THEN '학교지원 서식(센터 확정 전)'
      ELSE '기본 회기 일지(센터 확정 전)'
    END,
    ARRAY['목표', '활동', '아동 반응', '평가', '다음 계획']
  FROM service_types st
  WHERE st.tenant_id = p_tenant_id
    AND NOT EXISTS (
      SELECT 1 FROM service_profile_versions v
      WHERE v.tenant_id = st.tenant_id AND v.service_type_id = st.id
    );
$$;

SELECT app.seed_service_profile_defaults(id) FROM tenants;

ALTER TABLE service_profile_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE voucher_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;

ALTER TABLE service_profile_versions FORCE ROW LEVEL SECURITY;
ALTER TABLE voucher_accounts FORCE ROW LEVEL SECURITY;
ALTER TABLE payments FORCE ROW LEVEL SECURITY;
ALTER TABLE audit_logs FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS service_profile_versions_select ON service_profile_versions;
CREATE POLICY service_profile_versions_select ON service_profile_versions FOR SELECT
  USING (tenant_id = app.current_tenant_id());

DROP POLICY IF EXISTS service_profile_versions_insert ON service_profile_versions;
CREATE POLICY service_profile_versions_insert ON service_profile_versions FOR INSERT
  WITH CHECK (
    tenant_id = app.current_tenant_id()
    AND app.current_role() IN ('owner', 'manager')
  );

DROP POLICY IF EXISTS voucher_accounts_select ON voucher_accounts;
CREATE POLICY voucher_accounts_select ON voucher_accounts FOR SELECT
  USING (
    tenant_id = app.current_tenant_id()
    AND EXISTS (
      SELECT 1 FROM client_service_registrations r
      WHERE r.id = registration_id
        AND r.tenant_id = voucher_accounts.tenant_id
        AND app.can_access_client(r.client_id)
    )
  );

DROP POLICY IF EXISTS voucher_accounts_insert ON voucher_accounts;
CREATE POLICY voucher_accounts_insert ON voucher_accounts FOR INSERT
  WITH CHECK (
    tenant_id = app.current_tenant_id()
    AND app.current_role() IN ('owner', 'manager')
    AND EXISTS (
      SELECT 1 FROM client_service_registrations r
      WHERE r.id = registration_id
        AND r.tenant_id = voucher_accounts.tenant_id
        AND app.can_access_client(r.client_id)
    )
  );

DROP POLICY IF EXISTS voucher_accounts_update ON voucher_accounts;
CREATE POLICY voucher_accounts_update ON voucher_accounts FOR UPDATE
  USING (
    tenant_id = app.current_tenant_id()
    AND app.current_role() IN ('owner', 'manager')
    AND EXISTS (
      SELECT 1 FROM client_service_registrations r
      WHERE r.id = registration_id
        AND r.tenant_id = voucher_accounts.tenant_id
        AND app.can_access_client(r.client_id)
    )
  )
  WITH CHECK (
    tenant_id = app.current_tenant_id()
    AND app.current_role() IN ('owner', 'manager')
  );

DROP POLICY IF EXISTS payments_select ON payments;
CREATE POLICY payments_select ON payments FOR SELECT
  USING (
    tenant_id = app.current_tenant_id()
    AND app.current_role() IN ('owner', 'manager')
  );

DROP POLICY IF EXISTS payments_insert ON payments;
CREATE POLICY payments_insert ON payments FOR INSERT
  WITH CHECK (
    tenant_id = app.current_tenant_id()
    AND app.current_role() IN ('owner', 'manager')
  );

DROP POLICY IF EXISTS audit_logs_select ON audit_logs;
CREATE POLICY audit_logs_select ON audit_logs FOR SELECT
  USING (
    tenant_id = app.current_tenant_id()
    AND app.current_role() IN ('owner', 'manager')
  );

DROP POLICY IF EXISTS audit_logs_insert ON audit_logs;
CREATE POLICY audit_logs_insert ON audit_logs FOR INSERT
  WITH CHECK (
    tenant_id = app.current_tenant_id()
    AND app.current_role() IN ('owner', 'manager')
  );

GRANT SELECT, INSERT ON service_profile_versions TO khcenter_app;
GRANT SELECT, INSERT, UPDATE ON voucher_accounts TO khcenter_app;
GRANT SELECT, INSERT ON payments TO khcenter_app;
GRANT SELECT, INSERT ON audit_logs TO khcenter_app;
GRANT EXECUTE ON FUNCTION app.guard_payment() TO khcenter_app;
GRANT EXECUTE ON FUNCTION app.guard_voucher_account() TO khcenter_app;

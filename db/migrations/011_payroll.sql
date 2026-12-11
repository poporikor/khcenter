-- Therapist payroll management: policies (append-only), staff overrides,
-- scheduled shifts, attendance logs, payroll ledger (PRD 4.5.1 PE-01..PE-04),
-- period closing snapshots, and disputes.
-- All tables enforce tenant_id + FORCE RLS. Closed periods are immutable at DB level.

CREATE TABLE IF NOT EXISTS payroll_policy_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  version integer NOT NULL CHECK (version > 0),
  effective_from date NOT NULL,
  pay_mode text NOT NULL DEFAULT 'per_session'
    CHECK (pay_mode IN ('per_session', 'revenue_share', 'hourly', 'mixed')),
  default_session_unit_amount integer NOT NULL DEFAULT 25000
    CHECK (default_session_unit_amount >= 0),
  center_share_percent integer NOT NULL DEFAULT 50
    CHECK (center_share_percent BETWEEN 0 AND 100),
  therapist_share_percent integer NOT NULL DEFAULT 50
    CHECK (therapist_share_percent BETWEEN 0 AND 100),
  hourly_rate integer NOT NULL DEFAULT 0 CHECK (hourly_rate >= 0),
  base_monthly_salary integer NOT NULL DEFAULT 0 CHECK (base_monthly_salary >= 0),
  service_rate_overrides jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(service_rate_overrides) = 'object'),
  same_day_cancel_cutoff_time text NOT NULL DEFAULT '00:00'
    CHECK (same_day_cancel_cutoff_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  cancel_pay_rate integer NOT NULL DEFAULT 50
    CHECK (cancel_pay_rate BETWEEN 0 AND 100),
  no_show_pay_rate integer NOT NULL DEFAULT 50
    CHECK (no_show_pay_rate BETWEEN 0 AND 100),
  fixed_standby_allowance integer NOT NULL DEFAULT 0
    CHECK (fixed_standby_allowance >= 0),
  makeup_offset_enabled boolean NOT NULL DEFAULT true,
  require_note_approval boolean NOT NULL DEFAULT false,
  closing_day integer NOT NULL DEFAULT 0 CHECK (closing_day BETWEEN 0 AND 31),
  payday_day integer NOT NULL DEFAULT 10 CHECK (payday_day BETWEEN 1 AND 31),
  payday_month_offset integer NOT NULL DEFAULT 1 CHECK (payday_month_offset IN (0, 1)),
  default_period_axis text NOT NULL DEFAULT 'attribution'
    CHECK (default_period_axis IN ('attribution', 'pay')),
  waiting_deduction_minutes integer NOT NULL DEFAULT 0
    CHECK (waiting_deduction_minutes >= 0),
  break_deduction_minutes integer NOT NULL DEFAULT 0
    CHECK (break_deduction_minutes >= 0),
  deduct_session_overlap_from_hourly boolean NOT NULL DEFAULT true,
  custom_items jsonb NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(custom_items) = 'array'),
  allow_manager_close boolean NOT NULL DEFAULT false,
  note text NOT NULL DEFAULT '',
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (center_share_percent + therapist_share_percent = 100),
  UNIQUE (tenant_id, version),
  UNIQUE (tenant_id, effective_from),
  UNIQUE (id, tenant_id)
);

CREATE TABLE IF NOT EXISTS staff_payroll_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  staff_id uuid NOT NULL,
  version integer NOT NULL CHECK (version > 0),
  effective_from date NOT NULL,
  pay_mode text
    CHECK (pay_mode IS NULL OR pay_mode IN ('per_session', 'revenue_share', 'hourly', 'mixed')),
  session_unit_amount integer
    CHECK (session_unit_amount IS NULL OR session_unit_amount >= 0),
  center_share_percent integer
    CHECK (center_share_percent IS NULL OR center_share_percent BETWEEN 0 AND 100),
  therapist_share_percent integer
    CHECK (therapist_share_percent IS NULL OR therapist_share_percent BETWEEN 0 AND 100),
  hourly_rate integer CHECK (hourly_rate IS NULL OR hourly_rate >= 0),
  base_monthly_salary integer
    CHECK (base_monthly_salary IS NULL OR base_monthly_salary >= 0),
  cancel_pay_rate integer
    CHECK (cancel_pay_rate IS NULL OR cancel_pay_rate BETWEEN 0 AND 100),
  no_show_pay_rate integer
    CHECK (no_show_pay_rate IS NULL OR no_show_pay_rate BETWEEN 0 AND 100),
  custom_items jsonb NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(custom_items) = 'array'),
  note text NOT NULL DEFAULT '',
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (
    (center_share_percent IS NULL AND therapist_share_percent IS NULL)
    OR (
      center_share_percent IS NOT NULL
      AND therapist_share_percent IS NOT NULL
      AND center_share_percent + therapist_share_percent = 100
    )
  ),
  UNIQUE (tenant_id, staff_id, version),
  UNIQUE (tenant_id, staff_id, effective_from),
  UNIQUE (id, tenant_id),
  FOREIGN KEY (staff_id, tenant_id) REFERENCES users(id, tenant_id) ON DELETE CASCADE
);

-- 예정 근무표: 누가 언제 근무 예정인가
CREATE TABLE IF NOT EXISTS staff_shifts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  staff_id uuid NOT NULL,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  kind text NOT NULL DEFAULT 'regular'
    CHECK (kind IN ('regular', 'substitute', 'training', 'etc')),
  note text,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at),
  UNIQUE (id, tenant_id),
  FOREIGN KEY (staff_id, tenant_id) REFERENCES users(id, tenant_id) ON DELETE RESTRICT
);

-- 실제 출퇴근: 얼굴인식 단말·NFC·수동 보정
CREATE TABLE IF NOT EXISTS work_attendance (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  staff_id uuid NOT NULL,
  shift_id uuid,
  kind text NOT NULL CHECK (kind IN ('in', 'out')),
  occurred_at timestamptz NOT NULL,
  source text NOT NULL CHECK (source IN ('face_terminal', 'nfc', 'manual')),
  confidence numeric(4, 3) CHECK (confidence IS NULL OR (confidence >= 0 AND confidence <= 1)),
  device_id text,
  verified boolean NOT NULL DEFAULT true,
  adjusted_by uuid REFERENCES users(id) ON DELETE SET NULL,
  adjust_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (
    source <> 'manual'
    OR (adjusted_by IS NOT NULL AND length(btrim(coalesce(adjust_reason, ''))) > 0)
  ),
  UNIQUE (id, tenant_id),
  FOREIGN KEY (staff_id, tenant_id) REFERENCES users(id, tenant_id) ON DELETE RESTRICT,
  FOREIGN KEY (shift_id, tenant_id) REFERENCES staff_shifts(id, tenant_id) ON DELETE SET NULL (shift_id)
);

-- 급여 기간 마감
CREATE TABLE IF NOT EXISTS payroll_periods (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  period date NOT NULL CHECK (period = date_trunc('month', period)::date),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'review', 'closed')),
  policy_version_id uuid,
  closed_by uuid REFERENCES users(id) ON DELETE SET NULL,
  closed_at timestamptz,
  reopened_by uuid REFERENCES users(id) ON DELETE SET NULL,
  reopened_at timestamptz,
  note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, period),
  UNIQUE (id, tenant_id),
  FOREIGN KEY (policy_version_id, tenant_id)
    REFERENCES payroll_policy_versions(id, tenant_id) ON DELETE SET NULL (policy_version_id)
);

-- 급여 원장 (PRD §6.2 확장, PE-01..PE-04)
CREATE TABLE IF NOT EXISTS payroll_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  staff_id uuid NOT NULL,
  appointment_id uuid,
  kind text NOT NULL CHECK (
    kind IN ('session', 'cancel', 'no_show', 'makeup', 'substitute', 'handover', 'hourly', 'adjustment')
  ),
  pay_period date NOT NULL CHECK (pay_period = date_trunc('month', pay_period)::date),
  attribution_period date NOT NULL
    CHECK (attribution_period = date_trunc('month', attribution_period)::date),
  quantity numeric(6, 2),
  unit_amount integer,
  settled_amount integer NOT NULL,
  offset_of_event_id uuid,
  original_staff_id uuid,
  policy_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  explanation text NOT NULL CHECK (length(btrim(explanation)) > 0),
  note_warning text,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (settled_amount <> 0 OR kind = 'adjustment'),
  UNIQUE (id, tenant_id),
  FOREIGN KEY (staff_id, tenant_id) REFERENCES users(id, tenant_id) ON DELETE RESTRICT,
  FOREIGN KEY (appointment_id, tenant_id) REFERENCES appointments(id, tenant_id) ON DELETE SET NULL (appointment_id),
  FOREIGN KEY (offset_of_event_id, tenant_id) REFERENCES payroll_events(id, tenant_id) ON DELETE RESTRICT,
  FOREIGN KEY (original_staff_id, tenant_id) REFERENCES users(id, tenant_id) ON DELETE SET NULL (original_staff_id)
);

-- 기간 확정 시점의 지급 명세(스냅샷)
CREATE TABLE IF NOT EXISTS payroll_statements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  period_id uuid NOT NULL,
  staff_id uuid NOT NULL,
  total_amount integer NOT NULL,
  gross_amount integer NOT NULL,
  external_deduction_amount integer NOT NULL DEFAULT 0
    CHECK (external_deduction_amount >= 0),
  external_deduction_note text NOT NULL DEFAULT '',
  net_reference_amount integer NOT NULL,
  breakdown jsonb NOT NULL DEFAULT '{}'::jsonb,
  issued_by uuid REFERENCES users(id) ON DELETE SET NULL,
  issued_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (period_id, staff_id),
  UNIQUE (id, tenant_id),
  FOREIGN KEY (period_id, tenant_id) REFERENCES payroll_periods(id, tenant_id) ON DELETE CASCADE,
  FOREIGN KEY (staff_id, tenant_id) REFERENCES users(id, tenant_id) ON DELETE RESTRICT
);

-- 정정·이의
CREATE TABLE IF NOT EXISTS payroll_disputes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  staff_id uuid NOT NULL,
  period_id uuid,
  event_id uuid,
  body text NOT NULL CHECK (length(btrim(body)) BETWEEN 1 AND 2000),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'accepted', 'rejected')),
  resolution text,
  resolved_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  UNIQUE (id, tenant_id),
  FOREIGN KEY (staff_id, tenant_id) REFERENCES users(id, tenant_id) ON DELETE RESTRICT,
  FOREIGN KEY (period_id, tenant_id) REFERENCES payroll_periods(id, tenant_id) ON DELETE SET NULL (period_id),
  FOREIGN KEY (event_id, tenant_id) REFERENCES payroll_events(id, tenant_id) ON DELETE SET NULL (event_id)
);

CREATE INDEX IF NOT EXISTS payroll_policy_versions_effective_idx
  ON payroll_policy_versions (tenant_id, effective_from DESC, version DESC);
CREATE INDEX IF NOT EXISTS staff_payroll_profiles_effective_idx
  ON staff_payroll_profiles (tenant_id, staff_id, effective_from DESC, version DESC);
CREATE INDEX IF NOT EXISTS staff_shifts_staff_start_idx
  ON staff_shifts (tenant_id, staff_id, starts_at);
CREATE INDEX IF NOT EXISTS work_attendance_staff_time_idx
  ON work_attendance (tenant_id, staff_id, occurred_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS work_attendance_device_dedup_uq
  ON work_attendance (tenant_id, staff_id, device_id, kind, occurred_at)
  WHERE device_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS payroll_events_attr_period_idx
  ON payroll_events (tenant_id, attribution_period, staff_id, created_at);
CREATE INDEX IF NOT EXISTS payroll_events_pay_period_idx
  ON payroll_events (tenant_id, pay_period, staff_id);
CREATE UNIQUE INDEX IF NOT EXISTS payroll_events_offset_uq
  ON payroll_events (offset_of_event_id)
  WHERE offset_of_event_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS payroll_events_appt_kind_uq
  ON payroll_events (tenant_id, appointment_id, kind)
  WHERE appointment_id IS NOT NULL
    AND kind IN ('session', 'cancel', 'no_show', 'makeup', 'substitute', 'handover');
CREATE INDEX IF NOT EXISTS payroll_statements_staff_idx
  ON payroll_statements (tenant_id, staff_id, issued_at DESC);
CREATE INDEX IF NOT EXISTS payroll_disputes_status_idx
  ON payroll_disputes (tenant_id, status, created_at DESC);

-- Helper: check whether a payroll period is closed.
CREATE OR REPLACE FUNCTION app.is_payroll_period_closed(p_tenant uuid, p_period date)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, app AS $$
  SELECT EXISTS (
    SELECT 1
    FROM payroll_periods pp
    WHERE pp.tenant_id = p_tenant
      AND pp.period = p_period
      AND pp.status = 'closed'
  )
$$;

-- Helper: check whether manager closing delegation is currently enabled.
CREATE OR REPLACE FUNCTION app.can_close_payroll_period(p_tenant uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, app AS $$
  SELECT CASE
    WHEN app.current_role() = 'owner' THEN true
    WHEN app.current_role() = 'manager' THEN coalesce(
      (
        SELECT pv.allow_manager_close
        FROM payroll_policy_versions pv
        WHERE pv.tenant_id = p_tenant
          AND pv.effective_from <= (now() AT TIME ZONE 'Asia/Seoul')::date
        ORDER BY pv.effective_from DESC, pv.version DESC
        LIMIT 1
      ),
      false
    )
    ELSE false
  END
$$;

-- Guard payroll_periods: closing and reopening require owner (or delegated manager for close only).
CREATE OR REPLACE FUNCTION app.guard_payroll_period() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, app AS $$
DECLARE
  v_role text := coalesce(app.current_role(), '');
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status = 'closed' AND NOT app.can_close_payroll_period(NEW.tenant_id) THEN
      RAISE EXCEPTION 'only owner may close a payroll period' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.status = 'closed' AND OLD.status <> 'closed' THEN
    IF NOT app.can_close_payroll_period(NEW.tenant_id) THEN
      RAISE EXCEPTION 'only owner may close a payroll period' USING ERRCODE = '42501';
    END IF;
    NEW.closed_at := coalesce(NEW.closed_at, now());
  END IF;

  IF OLD.status = 'closed' AND NEW.status <> 'closed' THEN
    IF v_role <> 'owner' THEN
      RAISE EXCEPTION 'only owner may reopen a closed payroll period' USING ERRCODE = '42501';
    END IF;
    NEW.reopened_at := now();
  END IF;

  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS payroll_periods_guard ON payroll_periods;
CREATE TRIGGER payroll_periods_guard
BEFORE INSERT OR UPDATE ON payroll_periods
FOR EACH ROW EXECUTE FUNCTION app.guard_payroll_period();

-- Guard payroll_events: closed periods are immutable; ledger rows are never deleted.
CREATE OR REPLACE FUNCTION app.guard_payroll_event() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, app AS $$
DECLARE
  v_offset record;
  v_role text := coalesce(app.current_role(), '');
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'payroll_events rows cannot be deleted; add an adjustment row'
      USING ERRCODE = '42501';
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF app.is_payroll_period_closed(OLD.tenant_id, OLD.attribution_period)
       OR app.is_payroll_period_closed(NEW.tenant_id, NEW.attribution_period) THEN
      RAISE EXCEPTION 'closed payroll period events cannot be updated; add an adjustment row'
        USING ERRCODE = '42501';
    END IF;
    IF v_role <> 'owner' THEN
      RAISE EXCEPTION 'only owner may edit payroll events' USING ERRCODE = '42501';
    END IF;
    NEW.updated_at := now();
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF app.is_payroll_period_closed(NEW.tenant_id, NEW.attribution_period) THEN
      IF NEW.kind <> 'adjustment' THEN
        RAISE EXCEPTION 'only adjustment events may be added to a closed payroll period'
          USING ERRCODE = '42501';
      END IF;
      IF v_role <> 'owner' THEN
        RAISE EXCEPTION 'only owner may add adjustments to a closed payroll period'
          USING ERRCODE = '42501';
      END IF;
    END IF;
  END IF;

  IF NEW.offset_of_event_id IS NOT NULL THEN
    SELECT staff_id, kind INTO v_offset
    FROM payroll_events
    WHERE id = NEW.offset_of_event_id AND tenant_id = NEW.tenant_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'offset target payroll event not found' USING ERRCODE = '23514';
    END IF;
    IF v_offset.staff_id <> NEW.staff_id THEN
      RAISE EXCEPTION 'offset event must belong to the same staff member' USING ERRCODE = '23514';
    END IF;
    IF NEW.settled_amount > 0 THEN
      RAISE EXCEPTION 'offset event settled_amount must be negative or zero' USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS payroll_events_guard ON payroll_events;
CREATE TRIGGER payroll_events_guard
BEFORE INSERT OR UPDATE OR DELETE ON payroll_events
FOR EACH ROW EXECUTE FUNCTION app.guard_payroll_event();

-- Append-only guard for policy and staff override tables.
CREATE OR REPLACE FUNCTION app.reject_payroll_policy_mutation() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% is append-only; insert a new version with effective_from', TG_TABLE_NAME
    USING ERRCODE = '42501';
END $$;

DROP TRIGGER IF EXISTS payroll_policy_versions_append_only ON payroll_policy_versions;
CREATE TRIGGER payroll_policy_versions_append_only
BEFORE UPDATE OR DELETE ON payroll_policy_versions
FOR EACH ROW EXECUTE FUNCTION app.reject_payroll_policy_mutation();

DROP TRIGGER IF EXISTS staff_payroll_profiles_append_only ON staff_payroll_profiles;
CREATE TRIGGER staff_payroll_profiles_append_only
BEFORE UPDATE OR DELETE ON staff_payroll_profiles
FOR EACH ROW EXECUTE FUNCTION app.reject_payroll_policy_mutation();

-- Temporary default preset for fresh tenants and existing local databases.
-- Preset: 회기당 단가제 / 센터50:치료사50 / 당일취소 50% / 일지 승인 OFF(경고만) / 매월 말일 마감->익월 10일 지급.
CREATE OR REPLACE FUNCTION app.seed_payroll_policy_defaults(p_tenant_id uuid)
RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public, app AS $$
  INSERT INTO payroll_policy_versions (
    tenant_id, version, effective_from, pay_mode, default_session_unit_amount,
    center_share_percent, therapist_share_percent, hourly_rate, base_monthly_salary,
    service_rate_overrides, same_day_cancel_cutoff_time, cancel_pay_rate, no_show_pay_rate,
    fixed_standby_allowance, makeup_offset_enabled, require_note_approval,
    closing_day, payday_day, payday_month_offset, default_period_axis,
    waiting_deduction_minutes, break_deduction_minutes, deduct_session_overlap_from_hourly,
    custom_items, allow_manager_close, note
  )
  SELECT
    t.id,
    1,
    DATE '2026-01-01',
    'per_session',
    25000,
    50,
    50,
    15000,
    0,
    '{}'::jsonb,
    '00:00',
    50,
    50,
    0,
    true,
    false,
    0,
    10,
    1,
    'attribution',
    0,
    0,
    true,
    '[]'::jsonb,
    false,
    '임시 기본값 프리셋 (센터 확정 전): 회기당 단가제 / 센터50:치료사50 / 당일취소 50% / 일지 승인 OFF(경고만) / 매월 말일 마감→익월 10일 지급'
  FROM tenants t
  WHERE t.id = p_tenant_id
    AND NOT EXISTS (
      SELECT 1 FROM payroll_policy_versions v WHERE v.tenant_id = t.id
    );
$$;

SELECT app.seed_payroll_policy_defaults(id) FROM tenants;

-- Enable and force RLS on every payroll table.
ALTER TABLE payroll_policy_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE staff_payroll_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE staff_shifts ENABLE ROW LEVEL SECURITY;
ALTER TABLE work_attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE payroll_periods ENABLE ROW LEVEL SECURITY;
ALTER TABLE payroll_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE payroll_statements ENABLE ROW LEVEL SECURITY;
ALTER TABLE payroll_disputes ENABLE ROW LEVEL SECURITY;

ALTER TABLE payroll_policy_versions FORCE ROW LEVEL SECURITY;
ALTER TABLE staff_payroll_profiles FORCE ROW LEVEL SECURITY;
ALTER TABLE staff_shifts FORCE ROW LEVEL SECURITY;
ALTER TABLE work_attendance FORCE ROW LEVEL SECURITY;
ALTER TABLE payroll_periods FORCE ROW LEVEL SECURITY;
ALTER TABLE payroll_events FORCE ROW LEVEL SECURITY;
ALTER TABLE payroll_statements FORCE ROW LEVEL SECURITY;
ALTER TABLE payroll_disputes FORCE ROW LEVEL SECURITY;

-- Policies: payroll_policy_versions
DROP POLICY IF EXISTS payroll_policy_versions_select ON payroll_policy_versions;
CREATE POLICY payroll_policy_versions_select ON payroll_policy_versions FOR SELECT
  USING (
    tenant_id = app.current_tenant_id()
    AND app.current_role() IN ('owner', 'manager', 'therapist')
  );

DROP POLICY IF EXISTS payroll_policy_versions_insert ON payroll_policy_versions;
CREATE POLICY payroll_policy_versions_insert ON payroll_policy_versions FOR INSERT
  WITH CHECK (
    tenant_id = app.current_tenant_id()
    AND app.current_role() IN ('owner', 'manager')
  );

-- Policies: staff_payroll_profiles
DROP POLICY IF EXISTS staff_payroll_profiles_select ON staff_payroll_profiles;
CREATE POLICY staff_payroll_profiles_select ON staff_payroll_profiles FOR SELECT
  USING (
    tenant_id = app.current_tenant_id()
    AND (
      app.current_role() IN ('owner', 'manager')
      OR (app.current_role() = 'therapist' AND staff_id = app.current_user_id())
    )
  );

DROP POLICY IF EXISTS staff_payroll_profiles_insert ON staff_payroll_profiles;
CREATE POLICY staff_payroll_profiles_insert ON staff_payroll_profiles FOR INSERT
  WITH CHECK (
    tenant_id = app.current_tenant_id()
    AND app.current_role() IN ('owner', 'manager')
  );

-- Policies: staff_shifts
DROP POLICY IF EXISTS staff_shifts_select ON staff_shifts;
CREATE POLICY staff_shifts_select ON staff_shifts FOR SELECT
  USING (
    tenant_id = app.current_tenant_id()
    AND (
      app.current_role() IN ('owner', 'manager')
      OR (app.current_role() = 'therapist' AND staff_id = app.current_user_id())
    )
  );

DROP POLICY IF EXISTS staff_shifts_manage ON staff_shifts;
CREATE POLICY staff_shifts_manage ON staff_shifts FOR ALL
  USING (
    tenant_id = app.current_tenant_id()
    AND app.current_role() IN ('owner', 'manager')
  )
  WITH CHECK (
    tenant_id = app.current_tenant_id()
    AND app.current_role() IN ('owner', 'manager')
  );

-- Policies: work_attendance
DROP POLICY IF EXISTS work_attendance_select ON work_attendance;
CREATE POLICY work_attendance_select ON work_attendance FOR SELECT
  USING (
    tenant_id = app.current_tenant_id()
    AND (
      app.current_role() IN ('owner', 'manager')
      OR (app.current_role() = 'therapist' AND staff_id = app.current_user_id())
    )
  );

DROP POLICY IF EXISTS work_attendance_manage ON work_attendance;
CREATE POLICY work_attendance_manage ON work_attendance FOR ALL
  USING (
    tenant_id = app.current_tenant_id()
    AND app.current_role() IN ('owner', 'manager')
  )
  WITH CHECK (
    tenant_id = app.current_tenant_id()
    AND app.current_role() IN ('owner', 'manager')
  );

DROP POLICY IF EXISTS work_attendance_therapist_request ON work_attendance;
CREATE POLICY work_attendance_therapist_request ON work_attendance FOR INSERT
  WITH CHECK (
    tenant_id = app.current_tenant_id()
    AND app.current_role() = 'therapist'
    AND staff_id = app.current_user_id()
    AND source = 'manual'
    AND adjusted_by = app.current_user_id()
    AND verified = false
  );

-- Policies: payroll_periods
DROP POLICY IF EXISTS payroll_periods_select ON payroll_periods;
CREATE POLICY payroll_periods_select ON payroll_periods FOR SELECT
  USING (
    tenant_id = app.current_tenant_id()
    AND app.current_role() IN ('owner', 'manager', 'therapist')
  );

DROP POLICY IF EXISTS payroll_periods_insert ON payroll_periods;
CREATE POLICY payroll_periods_insert ON payroll_periods FOR INSERT
  WITH CHECK (
    tenant_id = app.current_tenant_id()
    AND app.current_role() IN ('owner', 'manager')
  );

DROP POLICY IF EXISTS payroll_periods_update ON payroll_periods;
CREATE POLICY payroll_periods_update ON payroll_periods FOR UPDATE
  USING (
    tenant_id = app.current_tenant_id()
    AND app.current_role() IN ('owner', 'manager')
  )
  WITH CHECK (
    tenant_id = app.current_tenant_id()
    AND app.current_role() IN ('owner', 'manager')
  );

-- Policies: payroll_events
DROP POLICY IF EXISTS payroll_events_select ON payroll_events;
CREATE POLICY payroll_events_select ON payroll_events FOR SELECT
  USING (
    tenant_id = app.current_tenant_id()
    AND (
      app.current_role() IN ('owner', 'manager')
      OR (app.current_role() = 'therapist' AND staff_id = app.current_user_id())
    )
  );

DROP POLICY IF EXISTS payroll_events_insert ON payroll_events;
CREATE POLICY payroll_events_insert ON payroll_events FOR INSERT
  WITH CHECK (
    tenant_id = app.current_tenant_id()
    AND app.current_role() IN ('owner', 'manager')
  );

DROP POLICY IF EXISTS payroll_events_update ON payroll_events;
CREATE POLICY payroll_events_update ON payroll_events FOR UPDATE
  USING (
    tenant_id = app.current_tenant_id()
    AND app.current_role() = 'owner'
  )
  WITH CHECK (
    tenant_id = app.current_tenant_id()
    AND app.current_role() = 'owner'
  );

-- Policies: payroll_statements
DROP POLICY IF EXISTS payroll_statements_select ON payroll_statements;
CREATE POLICY payroll_statements_select ON payroll_statements FOR SELECT
  USING (
    tenant_id = app.current_tenant_id()
    AND (
      app.current_role() IN ('owner', 'manager')
      OR (app.current_role() = 'therapist' AND staff_id = app.current_user_id())
    )
  );

DROP POLICY IF EXISTS payroll_statements_insert ON payroll_statements;
CREATE POLICY payroll_statements_insert ON payroll_statements FOR INSERT
  WITH CHECK (
    tenant_id = app.current_tenant_id()
    AND app.can_close_payroll_period(tenant_id)
  );

DROP POLICY IF EXISTS payroll_statements_update ON payroll_statements;
CREATE POLICY payroll_statements_update ON payroll_statements FOR UPDATE
  USING (
    tenant_id = app.current_tenant_id()
    AND app.current_role() = 'owner'
  )
  WITH CHECK (
    tenant_id = app.current_tenant_id()
    AND app.current_role() = 'owner'
  );

-- Policies: payroll_disputes
DROP POLICY IF EXISTS payroll_disputes_select ON payroll_disputes;
CREATE POLICY payroll_disputes_select ON payroll_disputes FOR SELECT
  USING (
    tenant_id = app.current_tenant_id()
    AND (
      app.current_role() IN ('owner', 'manager')
      OR (app.current_role() = 'therapist' AND staff_id = app.current_user_id())
    )
  );

DROP POLICY IF EXISTS payroll_disputes_insert ON payroll_disputes;
CREATE POLICY payroll_disputes_insert ON payroll_disputes FOR INSERT
  WITH CHECK (
    tenant_id = app.current_tenant_id()
    AND (
      app.current_role() IN ('owner', 'manager')
      OR (app.current_role() = 'therapist' AND staff_id = app.current_user_id())
    )
  );

DROP POLICY IF EXISTS payroll_disputes_update ON payroll_disputes;
CREATE POLICY payroll_disputes_update ON payroll_disputes FOR UPDATE
  USING (
    tenant_id = app.current_tenant_id()
    AND app.current_role() = 'owner'
  )
  WITH CHECK (
    tenant_id = app.current_tenant_id()
    AND app.current_role() = 'owner'
  );

-- Allow therapists to record payroll viewing/dispute audit entries for themselves.
DROP POLICY IF EXISTS audit_logs_insert_therapist_payroll ON audit_logs;
CREATE POLICY audit_logs_insert_therapist_payroll ON audit_logs FOR INSERT
  WITH CHECK (
    tenant_id = app.current_tenant_id()
    AND app.current_role() = 'therapist'
    AND actor_id = app.current_user_id()
    AND action LIKE 'payroll.%'
  );

GRANT SELECT, INSERT ON payroll_policy_versions TO khcenter_app;
GRANT SELECT, INSERT ON staff_payroll_profiles TO khcenter_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON staff_shifts TO khcenter_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON work_attendance TO khcenter_app;
GRANT SELECT, INSERT, UPDATE ON payroll_periods TO khcenter_app;
GRANT SELECT, INSERT, UPDATE ON payroll_events TO khcenter_app;
GRANT SELECT, INSERT, UPDATE ON payroll_statements TO khcenter_app;
GRANT SELECT, INSERT, UPDATE ON payroll_disputes TO khcenter_app;
GRANT EXECUTE ON FUNCTION app.is_payroll_period_closed(uuid, date) TO khcenter_app;
GRANT EXECUTE ON FUNCTION app.can_close_payroll_period(uuid) TO khcenter_app;
GRANT EXECUTE ON FUNCTION app.guard_payroll_period() TO khcenter_app;
GRANT EXECUTE ON FUNCTION app.guard_payroll_event() TO khcenter_app;
GRANT EXECUTE ON FUNCTION app.seed_payroll_policy_defaults(uuid) TO khcenter_app;

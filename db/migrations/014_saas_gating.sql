-- M4 SaaS화 (PRD v1.8 §8.1 M4 · PL-05): 구독·요금제 게이팅·셀프 온보딩·보안문서.
-- 1) plan_limits — free/starter/pro/enterprise 요금제 한도 (아동 수·직원 수·AI 분·기능)
-- 2) tenant_subscriptions — 테넌트 구독. billing_provider CHECK (='mock') — 외부 유료 PG/빌링키 실결제 호출 금지.
-- 3) security_compliance_docs — 보안문서 체크리스트(개인정보처리방침·위탁운영·접근통제 점검 등).
-- 4) 아동/직원 추가 시 요금제 한도 게이팅 (DB 트리거 + 서비스 계층 이중 검사).
-- 모든 테이블 tenant_id + ENABLE/FORCE RLS (app.current_tenant_id).

-- ---------------------------------------------------------------------------
-- 1. plan_limits (시드 데이터)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS plan_limits (
  plan_code text PRIMARY KEY CHECK (plan_code IN ('free', 'starter', 'pro', 'enterprise')),
  max_children integer CHECK (max_children IS NULL OR max_children > 0),
  max_staff integer CHECK (max_staff IS NULL OR max_staff > 0),
  ai_minutes integer CHECK (ai_minutes IS NULL OR ai_minutes > 0),
  features jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(features) = 'array'),
  sort_order integer NOT NULL DEFAULT 0
);

INSERT INTO plan_limits (plan_code, max_children, max_staff, ai_minutes, features, sort_order) VALUES
  ('free', 5, 2, 30, '["notes","schedule"]'::jsonb, 1),
  ('starter', 20, 6, 200, '["notes","schedule","reports","billing"]'::jsonb, 2),
  ('pro', 60, 15, 1000, '["notes","schedule","reports","billing","payroll","audit"]'::jsonb, 3),
  ('enterprise', NULL, NULL, NULL, '["all"]'::jsonb, 4)
ON CONFLICT (plan_code) DO NOTHING;

ALTER TABLE plan_limits ENABLE ROW LEVEL SECURITY;
ALTER TABLE plan_limits FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS plan_limits_select ON plan_limits;
CREATE POLICY plan_limits_select ON plan_limits FOR SELECT USING (true);

-- ---------------------------------------------------------------------------
-- 2. tenant_subscriptions
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS tenant_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  plan_code text NOT NULL REFERENCES plan_limits(plan_code),
  status text NOT NULL DEFAULT 'trialing'
    CHECK (status IN ('trialing', 'active', 'canceled', 'past_due')),
  billing_provider text NOT NULL DEFAULT 'mock' CHECK (billing_provider = 'mock'),
  trial_ends_at timestamptz,
  changed_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, tenant_id)
);

CREATE INDEX IF NOT EXISTS tenant_subscriptions_tenant_idx
  ON tenant_subscriptions (tenant_id, created_at DESC);

-- 한 테넌트당 유효 구독 1개: trialing/active 상태 중복 금지.
CREATE UNIQUE INDEX IF NOT EXISTS tenant_subscriptions_active_unique
  ON tenant_subscriptions (tenant_id)
  WHERE status IN ('trialing', 'active');

CREATE OR REPLACE FUNCTION app.guard_tenant_subscription() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, app AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'tenant_subscriptions rows cannot be deleted' USING ERRCODE = '42501';
  END IF;
  IF TG_OP = 'INSERT' AND NEW.status NOT IN ('trialing', 'active') THEN
    RAISE EXCEPTION 'subscription must start as trialing or active' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.plan_code <> OLD.plan_code
     AND app.current_role() NOT IN ('owner', 'manager') THEN
    RAISE EXCEPTION 'only owner or manager may change the plan' USING ERRCODE = '42501';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS tenant_subscriptions_guard ON tenant_subscriptions;
CREATE TRIGGER tenant_subscriptions_guard
BEFORE INSERT OR UPDATE OR DELETE ON tenant_subscriptions
FOR EACH ROW EXECUTE FUNCTION app.guard_tenant_subscription();

-- ---------------------------------------------------------------------------
-- 3. security_compliance_docs
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS security_compliance_docs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  doc_type text NOT NULL CHECK (doc_type IN ('privacy_policy', 'subcontract', 'access_control', 'retention', 'incident_response')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'in_progress', 'confirmed')),
  confirmed_by uuid REFERENCES users(id) ON DELETE SET NULL,
  confirmed_at timestamptz,
  note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, doc_type),
  UNIQUE (id, tenant_id)
);

CREATE INDEX IF NOT EXISTS security_compliance_docs_tenant_idx
  ON security_compliance_docs (tenant_id, doc_type);

CREATE OR REPLACE FUNCTION app.guard_security_doc() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, app AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'security_compliance_docs rows cannot be deleted' USING ERRCODE = '42501';
  END IF;
  IF NEW.status = 'confirmed' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'confirmed') THEN
    IF app.current_role() NOT IN ('owner', 'manager') THEN
      RAISE EXCEPTION 'only owner or manager may confirm security docs' USING ERRCODE = '42501';
    END IF;
    NEW.confirmed_by := coalesce(NEW.confirmed_by, app.current_user_id());
    NEW.confirmed_at := coalesce(NEW.confirmed_at, now());
  END IF;
  IF NEW.status <> 'confirmed' THEN
    NEW.confirmed_by := NULL;
    NEW.confirmed_at := NULL;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS security_compliance_docs_guard ON security_compliance_docs;
CREATE TRIGGER security_compliance_docs_guard
BEFORE INSERT OR UPDATE OR DELETE ON security_compliance_docs
FOR EACH ROW EXECUTE FUNCTION app.guard_security_doc();

-- ---------------------------------------------------------------------------
-- 4. 요금제 한도 게이팅 (아동·직원 추가 시 DB 차단)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app.current_plan_limits() RETURNS plan_limits
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, app AS $$
  SELECT pl.* FROM plan_limits pl
  JOIN tenant_subscriptions ts
    ON ts.tenant_id = app.current_tenant_id()
   AND ts.status IN ('trialing', 'active')
  WHERE pl.plan_code = ts.plan_code
  ORDER BY ts.created_at DESC
  LIMIT 1
$$;

-- 사용량 집계: clients RLS(can_access_client)를 우회해 테넌트 전체 수를 센다.
CREATE OR REPLACE FUNCTION app.saas_usage_counts(p_tenant uuid)
RETURNS table (children bigint, staff bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, app AS $$
  SELECT
    (SELECT count(*) FROM clients WHERE tenant_id = p_tenant AND status <> 'closed'),
    (SELECT count(*) FROM tenant_members WHERE tenant_id = p_tenant AND role <> 'guardian')
$$;

CREATE OR REPLACE FUNCTION app.guard_plan_child_limit() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, app AS $$
DECLARE
  v_limit integer;
  v_count integer;
BEGIN
  SELECT pl.max_children INTO v_limit FROM app.current_plan_limits() pl;
  IF v_limit IS NULL THEN
    RETURN NEW;
  END IF;
  SELECT count(*) INTO v_count FROM clients
   WHERE tenant_id = NEW.tenant_id AND status <> 'closed';
  IF v_count >= v_limit THEN
    RAISE EXCEPTION 'plan child limit reached (%)', v_limit USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS clients_plan_limit ON clients;
CREATE TRIGGER clients_plan_limit
BEFORE INSERT ON clients
FOR EACH ROW EXECUTE FUNCTION app.guard_plan_child_limit();

CREATE OR REPLACE FUNCTION app.guard_plan_staff_limit() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, app AS $$
DECLARE
  v_limit integer;
  v_count integer;
BEGIN
  IF NEW.role = 'guardian' THEN
    RETURN NEW;
  END IF;
  SELECT pl.max_staff INTO v_limit FROM app.current_plan_limits() pl;
  IF v_limit IS NULL THEN
    RETURN NEW;
  END IF;
  SELECT count(*) INTO v_count FROM tenant_members
   WHERE tenant_id = NEW.tenant_id AND role <> 'guardian';
  IF v_count >= v_limit THEN
    RAISE EXCEPTION 'plan staff limit reached (%)', v_limit USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS tenant_members_plan_limit ON tenant_members;
CREATE TRIGGER tenant_members_plan_limit
BEFORE INSERT ON tenant_members
FOR EACH ROW EXECUTE FUNCTION app.guard_plan_staff_limit();

-- ---------------------------------------------------------------------------
-- RLS + 권한
-- ---------------------------------------------------------------------------
ALTER TABLE tenant_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenant_subscriptions FORCE ROW LEVEL SECURITY;
ALTER TABLE security_compliance_docs ENABLE ROW LEVEL SECURITY;
ALTER TABLE security_compliance_docs FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_subscriptions_select ON tenant_subscriptions;
CREATE POLICY tenant_subscriptions_select ON tenant_subscriptions FOR SELECT
  USING (tenant_id = app.current_tenant_id());

DROP POLICY IF EXISTS tenant_subscriptions_insert ON tenant_subscriptions;
CREATE POLICY tenant_subscriptions_insert ON tenant_subscriptions FOR INSERT
  WITH CHECK (tenant_id = app.current_tenant_id());

DROP POLICY IF EXISTS tenant_subscriptions_update ON tenant_subscriptions;
CREATE POLICY tenant_subscriptions_update ON tenant_subscriptions FOR UPDATE
  USING (tenant_id = app.current_tenant_id() AND app.current_role() IN ('owner', 'manager'))
  WITH CHECK (tenant_id = app.current_tenant_id());

DROP POLICY IF EXISTS tenant_subscriptions_delete ON tenant_subscriptions;
CREATE POLICY tenant_subscriptions_delete ON tenant_subscriptions FOR DELETE
  USING (false);

DROP POLICY IF EXISTS security_compliance_docs_select ON security_compliance_docs;
CREATE POLICY security_compliance_docs_select ON security_compliance_docs FOR SELECT
  USING (tenant_id = app.current_tenant_id());

DROP POLICY IF EXISTS security_compliance_docs_insert ON security_compliance_docs;
CREATE POLICY security_compliance_docs_insert ON security_compliance_docs FOR INSERT
  WITH CHECK (tenant_id = app.current_tenant_id() AND app.current_role() IN ('owner', 'manager'));

DROP POLICY IF EXISTS security_compliance_docs_update ON security_compliance_docs;
CREATE POLICY security_compliance_docs_update ON security_compliance_docs FOR UPDATE
  USING (tenant_id = app.current_tenant_id() AND app.current_role() IN ('owner', 'manager'))
  WITH CHECK (tenant_id = app.current_tenant_id());

DROP POLICY IF EXISTS security_compliance_docs_delete ON security_compliance_docs;
CREATE POLICY security_compliance_docs_delete ON security_compliance_docs FOR DELETE
  USING (false);

GRANT SELECT ON plan_limits TO khcenter_app;
GRANT SELECT, INSERT, UPDATE ON tenant_subscriptions TO khcenter_app;
GRANT SELECT, INSERT, UPDATE ON security_compliance_docs TO khcenter_app;
GRANT EXECUTE ON FUNCTION app.current_plan_limits() TO khcenter_app;
GRANT EXECUTE ON FUNCTION app.saas_usage_counts(uuid) TO khcenter_app;
GRANT EXECUTE ON FUNCTION app.guard_tenant_subscription() TO khcenter_app;
GRANT EXECUTE ON FUNCTION app.guard_security_doc() TO khcenter_app;
GRANT EXECUTE ON FUNCTION app.guard_plan_child_limit() TO khcenter_app;
GRANT EXECUTE ON FUNCTION app.guard_plan_staff_limit() TO khcenter_app;

-- M5 확장 (PRD v1.8 §8.1 M5 · VC-10 · §4.2.1): 오픈뱅킹 mock 대사·교육청 서식·보호자 앱.
-- 1) bank_sync_transactions — 오픈뱅킹 mock 거래 적재 + 대사 상태.
--    provider CHECK (='mock') — 금융결제원 오픈뱅킹 실연동 금지, mock 고정.
-- 2) payment_verification_logs — 부정수급 방지 위치·승인 로그 자리.
-- 3) edu_claim_exports — 교육청 청구 서식 제출 이력.
-- 모든 테이블 tenant_id + ENABLE/FORCE RLS (app.current_tenant_id).

-- ---------------------------------------------------------------------------
-- 1. bank_sync_transactions
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS bank_sync_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  provider text NOT NULL DEFAULT 'mock' CHECK (provider = 'mock'),
  fintech_use_num text NOT NULL CHECK (length(btrim(fintech_use_num)) BETWEEN 1 AND 120),
  account_masked text NOT NULL CHECK (length(btrim(account_masked)) BETWEEN 1 AND 40),
  txn_date date NOT NULL,
  amount integer NOT NULL CHECK (amount > 0),
  counterparty text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'unmatched'
    CHECK (status IN ('unmatched', 'matched', 'ignored')),
  matched_payment_id uuid,
  matched_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, tenant_id),
  FOREIGN KEY (matched_payment_id, tenant_id)
    REFERENCES payments(id, tenant_id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS bank_sync_transactions_tenant_idx
  ON bank_sync_transactions (tenant_id, txn_date DESC, status);

CREATE OR REPLACE FUNCTION app.guard_bank_sync_txn() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, app AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'bank_sync_transactions rows cannot be deleted' USING ERRCODE = '42501';
  END IF;
  IF NEW.status = 'matched' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'matched') THEN
    IF NEW.matched_payment_id IS NULL THEN
      RAISE EXCEPTION 'matched transaction requires matched_payment_id' USING ERRCODE = '23514';
    END IF;
    NEW.matched_at := coalesce(NEW.matched_at, now());
  END IF;
  IF NEW.status <> 'matched' THEN
    NEW.matched_payment_id := NULL;
    NEW.matched_at := NULL;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS bank_sync_transactions_guard ON bank_sync_transactions;
CREATE TRIGGER bank_sync_transactions_guard
BEFORE INSERT OR UPDATE OR DELETE ON bank_sync_transactions
FOR EACH ROW EXECUTE FUNCTION app.guard_bank_sync_txn();

-- ---------------------------------------------------------------------------
-- 2. payment_verification_logs — 부정수급 방지 위치/승인 로그 자리 (mock/로컬)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS payment_verification_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  client_id uuid,
  payment_id uuid,
  event_type text NOT NULL CHECK (event_type IN ('position_check', 'approval', 'reconcile')),
  latitude numeric(9, 6),
  longitude numeric(9, 6),
  note text NOT NULL DEFAULT '',
  actor_id uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, tenant_id)
);

CREATE INDEX IF NOT EXISTS payment_verification_logs_tenant_idx
  ON payment_verification_logs (tenant_id, event_type, created_at DESC);

-- ---------------------------------------------------------------------------
-- 3. edu_claim_exports
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS edu_claim_exports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  office_code text NOT NULL CHECK (length(btrim(office_code)) BETWEEN 1 AND 40),
  period_month date NOT NULL CHECK (period_month = date_trunc('month', period_month)::date),
  item_count integer NOT NULL DEFAULT 0 CHECK (item_count >= 0),
  total_sessions integer NOT NULL DEFAULT 0 CHECK (total_sessions >= 0),
  total_amount integer NOT NULL DEFAULT 0 CHECK (total_amount >= 0),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(payload) = 'object'),
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, office_code, period_month),
  UNIQUE (id, tenant_id)
);

CREATE INDEX IF NOT EXISTS edu_claim_exports_tenant_idx
  ON edu_claim_exports (tenant_id, period_month DESC);

-- ---------------------------------------------------------------------------
-- RLS + 권한
-- ---------------------------------------------------------------------------
ALTER TABLE bank_sync_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE bank_sync_transactions FORCE ROW LEVEL SECURITY;
ALTER TABLE payment_verification_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_verification_logs FORCE ROW LEVEL SECURITY;
ALTER TABLE edu_claim_exports ENABLE ROW LEVEL SECURITY;
ALTER TABLE edu_claim_exports FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS bank_sync_transactions_select ON bank_sync_transactions;
CREATE POLICY bank_sync_transactions_select ON bank_sync_transactions FOR SELECT
  USING (tenant_id = app.current_tenant_id());

DROP POLICY IF EXISTS bank_sync_transactions_insert ON bank_sync_transactions;
CREATE POLICY bank_sync_transactions_insert ON bank_sync_transactions FOR INSERT
  WITH CHECK (tenant_id = app.current_tenant_id() AND app.current_role() IN ('owner', 'manager'));

DROP POLICY IF EXISTS bank_sync_transactions_update ON bank_sync_transactions;
CREATE POLICY bank_sync_transactions_update ON bank_sync_transactions FOR UPDATE
  USING (tenant_id = app.current_tenant_id() AND app.current_role() IN ('owner', 'manager'))
  WITH CHECK (tenant_id = app.current_tenant_id());

DROP POLICY IF EXISTS bank_sync_transactions_delete ON bank_sync_transactions;
CREATE POLICY bank_sync_transactions_delete ON bank_sync_transactions FOR DELETE
  USING (false);

DROP POLICY IF EXISTS payment_verification_logs_select ON payment_verification_logs;
CREATE POLICY payment_verification_logs_select ON payment_verification_logs FOR SELECT
  USING (tenant_id = app.current_tenant_id());

DROP POLICY IF EXISTS payment_verification_logs_insert ON payment_verification_logs;
CREATE POLICY payment_verification_logs_insert ON payment_verification_logs FOR INSERT
  WITH CHECK (tenant_id = app.current_tenant_id());

DROP POLICY IF EXISTS payment_verification_logs_update ON payment_verification_logs;
CREATE POLICY payment_verification_logs_update ON payment_verification_logs FOR UPDATE
  USING (tenant_id = app.current_tenant_id() AND app.current_role() IN ('owner', 'manager'))
  WITH CHECK (tenant_id = app.current_tenant_id());

DROP POLICY IF EXISTS payment_verification_logs_delete ON payment_verification_logs;
CREATE POLICY payment_verification_logs_delete ON payment_verification_logs FOR DELETE
  USING (false);

DROP POLICY IF EXISTS edu_claim_exports_select ON edu_claim_exports;
CREATE POLICY edu_claim_exports_select ON edu_claim_exports FOR SELECT
  USING (tenant_id = app.current_tenant_id());

DROP POLICY IF EXISTS edu_claim_exports_insert ON edu_claim_exports;
CREATE POLICY edu_claim_exports_insert ON edu_claim_exports FOR INSERT
  WITH CHECK (tenant_id = app.current_tenant_id() AND app.current_role() IN ('owner', 'manager'));

DROP POLICY IF EXISTS edu_claim_exports_update ON edu_claim_exports;
CREATE POLICY edu_claim_exports_update ON edu_claim_exports FOR UPDATE
  USING (tenant_id = app.current_tenant_id() AND app.current_role() IN ('owner', 'manager'))
  WITH CHECK (tenant_id = app.current_tenant_id());

DROP POLICY IF EXISTS edu_claim_exports_delete ON edu_claim_exports;
CREATE POLICY edu_claim_exports_delete ON edu_claim_exports FOR DELETE
  USING (false);

GRANT SELECT, INSERT, UPDATE ON bank_sync_transactions TO khcenter_app;
GRANT SELECT, INSERT, UPDATE ON payment_verification_logs TO khcenter_app;
GRANT SELECT, INSERT, UPDATE ON edu_claim_exports TO khcenter_app;
GRANT EXECUTE ON FUNCTION app.guard_bank_sync_txn() TO khcenter_app;

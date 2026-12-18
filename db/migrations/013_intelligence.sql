-- M3 Slice 2 (PRD v1.8 §4.6 AI-03 · §5.3~5.7 · docs/m3-intelligence-design.md §2)
-- 1) report_documents — AI-03 부모 리포트 / AI-10 주간 리포트 / 성장 리포트 원장 저장소
--    승인 워크플로: draft → review → approved|rejected → published, 반려 사유 필수.
--    model CHECK (model = 'mock') — 유료 LLM/STT 호출을 스키마에서 차단.
-- 2) play_missions — AI-11 5분 놀이 미션 (이번 슬라이스 앱 코드 미사용, 스키마만 확정)
-- 3) guardian_signatures — CH-16 [서식 11호] 부모 확인 전자서명 (append-only)
-- 4) ai_drafts.kind CHECK 확장 ('note' | 'parent_report' | 'play_mission' | 'match_suggestion' | 'growth_report')
-- 모든 테이블 tenant_id + UNIQUE (id, tenant_id) + ENABLE/FORCE RLS.

-- ---------------------------------------------------------------------------
-- 1. report_documents
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS report_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  client_id uuid,
  kind text NOT NULL CHECK (kind IN ('parent_monthly', 'weekly_improvement', 'growth_6m', 'guardian_package')),
  period_start date NOT NULL,
  period_end date NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(payload) = 'object'),
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'review', 'approved', 'rejected', 'published')),
  rejected_reason text,
  source_note_ids uuid[] NOT NULL DEFAULT '{}',
  model text NOT NULL DEFAULT 'mock' CHECK (model = 'mock'),
  approved_by uuid REFERENCES users(id) ON DELETE SET NULL,
  approved_at timestamptz,
  published_at timestamptz,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (period_end >= period_start),
  CHECK (status <> 'rejected' OR (rejected_reason IS NOT NULL AND length(btrim(rejected_reason)) > 0)),
  UNIQUE (id, tenant_id),
  FOREIGN KEY (client_id, tenant_id) REFERENCES clients(id, tenant_id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS report_documents_tenant_idx
  ON report_documents (tenant_id, kind, period_start DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS report_documents_client_idx
  ON report_documents (tenant_id, client_id, kind, period_start DESC)
  WHERE client_id IS NOT NULL;

-- 상태 전이 가드: draft→review, review→approved|rejected(사유 필수), approved→published.
-- 승인·반려·발행은 원장/실장 전용. review 이후 본문(payload·기간·원본 노트) 불변, published 이후 완전 불변.
CREATE OR REPLACE FUNCTION app.guard_report_document() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, app AS $$
DECLARE
  v_role text := coalesce(app.current_role(), '');
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'report_documents rows cannot be deleted' USING ERRCODE = '42501';
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'draft' THEN
      RAISE EXCEPTION 'report_documents must start as draft' USING ERRCODE = '23514';
    END IF;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF OLD.status = 'published' THEN
      RAISE EXCEPTION 'published report is immutable' USING ERRCODE = '42501';
    END IF;
    IF NEW.status NOT IN ('draft', 'review', 'approved', 'rejected', 'published') THEN
      RAISE EXCEPTION 'unknown report status' USING ERRCODE = '23514';
    END IF;
    -- 허용 전이 외의 상태 변경 금지 (draft→review, review→approved/rejected, approved→published, rejected→review 재검토)
    IF NOT (
      (OLD.status = 'draft' AND NEW.status IN ('draft', 'review'))
      OR (OLD.status = 'review' AND NEW.status IN ('review', 'approved', 'rejected'))
      OR (OLD.status = 'approved' AND NEW.status IN ('approved', 'published'))
      OR (OLD.status = 'rejected' AND NEW.status IN ('rejected', 'review'))
    ) THEN
      RAISE EXCEPTION 'invalid report status transition % -> %', OLD.status, NEW.status USING ERRCODE = '23514';
    END IF;
    -- 본문 필드는 review 단계부터 불변
    IF OLD.status <> 'draft' AND (
      NEW.payload IS DISTINCT FROM OLD.payload
      OR NEW.kind IS DISTINCT FROM OLD.kind
      OR NEW.client_id IS DISTINCT FROM OLD.client_id
      OR NEW.period_start IS DISTINCT FROM OLD.period_start
      OR NEW.period_end IS DISTINCT FROM OLD.period_end
      OR NEW.source_note_ids IS DISTINCT FROM OLD.source_note_ids
      OR NEW.model IS DISTINCT FROM OLD.model
    ) THEN
      RAISE EXCEPTION 'report body is immutable after draft' USING ERRCODE = '42501';
    END IF;

    IF NEW.status IN ('approved', 'rejected', 'published')
       AND (TG_OP = 'UPDATE' AND OLD.status IS DISTINCT FROM NEW.status) THEN
      IF v_role NOT IN ('owner', 'manager') THEN
        RAISE EXCEPTION 'only owner or manager may approve, reject, or publish reports' USING ERRCODE = '42501';
      END IF;
    END IF;

    IF NEW.status = 'approved' AND OLD.status IS DISTINCT FROM 'approved' THEN
      NEW.approved_by := coalesce(NEW.approved_by, app.current_user_id());
      NEW.approved_at := coalesce(NEW.approved_at, now());
      NEW.rejected_reason := NULL;
    END IF;
    IF NEW.status = 'rejected' THEN
      NEW.approved_by := NULL;
      NEW.approved_at := NULL;
    END IF;
    IF NEW.status = 'published' AND OLD.status IS DISTINCT FROM 'published' THEN
      NEW.published_at := coalesce(NEW.published_at, now());
    END IF;
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS report_documents_guard ON report_documents;
CREATE TRIGGER report_documents_guard
BEFORE INSERT OR UPDATE OR DELETE ON report_documents
FOR EACH ROW EXECUTE FUNCTION app.guard_report_document();

-- 발행(published) 시 보호자별 문자·알림톡 대기 행을 notification_outbox에 등록한다.
-- 실제 벤더 발송은 이 슬라이스에서 stub이며, outbox worker가 pending 행을 처리한다.
CREATE OR REPLACE FUNCTION app.enqueue_parent_report_notifications() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, app AS $$
BEGIN
  IF NEW.status = 'published' AND OLD.status IS DISTINCT FROM 'published'
     AND NEW.kind = 'parent_monthly' AND NEW.client_id IS NOT NULL THEN
    INSERT INTO notification_outbox
      (tenant_id, recipient_guardian_id, channel, category, dedupe_key, payload, status)
    SELECT
      NEW.tenant_id, cg.guardian_id, 'sms', 'parent_report',
      'parent_report:' || NEW.id::text || ':' || cg.guardian_id::text,
      jsonb_build_object('reportId', NEW.id, 'clientId', NEW.client_id, 'channelHint', 'sms|kakao'),
      'pending'
    FROM client_guardians cg
    WHERE cg.client_id = NEW.client_id
      AND cg.tenant_id = NEW.tenant_id
      AND cg.can_view_report = true
    ON CONFLICT (tenant_id, dedupe_key) DO NOTHING;
  END IF;
  RETURN NULL;
END $$;

DROP TRIGGER IF EXISTS report_documents_publish_enqueue ON report_documents;
CREATE TRIGGER report_documents_publish_enqueue
AFTER UPDATE OF status ON report_documents
FOR EACH ROW EXECUTE FUNCTION app.enqueue_parent_report_notifications();

-- CH-16: guardian_package 발행 시 미서명이면 보호자 알림 대기 행을 쌓는다 (stub, 무료).
CREATE OR REPLACE FUNCTION app.enqueue_guardian_package_reminders() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, app AS $$
DECLARE
  v_signed boolean;
BEGIN
  IF NEW.status = 'published' AND OLD.status IS DISTINCT FROM 'published'
     AND NEW.kind = 'guardian_package' AND NEW.client_id IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1 FROM guardian_signatures gs
      WHERE gs.client_id = NEW.client_id
        AND gs.tenant_id = NEW.tenant_id
        AND gs.month_key = to_char(NEW.period_start, 'YYYY-MM')
    ) INTO v_signed;
    IF NOT v_signed THEN
      INSERT INTO notification_outbox
        (tenant_id, recipient_guardian_id, channel, category, dedupe_key, payload, status)
      SELECT
        NEW.tenant_id, cg.guardian_id, 'sms', 'guardian_package_unsigned',
        'guardian_package_unsigned:' || NEW.client_id::text || ':' || to_char(NEW.period_start, 'YYYY-MM') || ':' || cg.guardian_id::text,
        jsonb_build_object('clientId', NEW.client_id, 'monthKey', to_char(NEW.period_start, 'YYYY-MM'), 'channelHint', 'sms|kakao'),
        'pending'
      FROM client_guardians cg
      WHERE cg.client_id = NEW.client_id
        AND cg.tenant_id = NEW.tenant_id
        AND cg.can_view_report = true
      ON CONFLICT (tenant_id, dedupe_key) DO NOTHING;
    END IF;
  END IF;
  RETURN NULL;
END $$;

DROP TRIGGER IF EXISTS report_documents_package_reminders ON report_documents;
CREATE TRIGGER report_documents_package_reminders
AFTER UPDATE OF status ON report_documents
FOR EACH ROW EXECUTE FUNCTION app.enqueue_guardian_package_reminders();

-- ---------------------------------------------------------------------------
-- 2. play_missions (AI-11 — 이번 슬라이스는 스키마만)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS play_missions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  client_id uuid NOT NULL,
  appointment_id uuid NOT NULL,
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 200),
  instruction text NOT NULL DEFAULT '',
  domain text NOT NULL DEFAULT '',
  duration_minutes integer NOT NULL DEFAULT 5 CHECK (duration_minutes BETWEEN 1 AND 5),
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'approved', 'sent', 'done', 'skipped')),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(payload) = 'object'),
  completed_at timestamptz,
  linked_note_id uuid,
  approved_by uuid REFERENCES users(id) ON DELETE SET NULL,
  approved_at timestamptz,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, tenant_id),
  FOREIGN KEY (client_id, tenant_id) REFERENCES clients(id, tenant_id) ON DELETE RESTRICT,
  FOREIGN KEY (appointment_id, tenant_id) REFERENCES appointments(id, tenant_id) ON DELETE RESTRICT,
  FOREIGN KEY (linked_note_id, tenant_id) REFERENCES session_notes(id, tenant_id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS play_missions_client_idx
  ON play_missions (tenant_id, client_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS play_missions_appointment_idx
  ON play_missions (tenant_id, appointment_id);

CREATE OR REPLACE FUNCTION app.guard_play_mission() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, app AS $$
DECLARE
  v_role text := coalesce(app.current_role(), '');
BEGIN
  IF NEW.status IN ('approved', 'sent') AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM NEW.status) THEN
    IF v_role NOT IN ('owner', 'manager') THEN
      RAISE EXCEPTION 'only owner or manager may approve or send play missions' USING ERRCODE = '42501';
    END IF;
    NEW.approved_by := coalesce(NEW.approved_by, app.current_user_id());
    NEW.approved_at := coalesce(NEW.approved_at, now());
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS play_missions_guard ON play_missions;
CREATE TRIGGER play_missions_guard
BEFORE INSERT OR UPDATE ON play_missions
FOR EACH ROW EXECUTE FUNCTION app.guard_play_mission();

-- ---------------------------------------------------------------------------
-- 3. guardian_signatures (CH-16 [서식 11호] — append-only)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS guardian_signatures (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  client_id uuid NOT NULL,
  month_key text NOT NULL CHECK (month_key ~ '^[0-9]{4}-[0-9]{2}$'),
  signed_at timestamptz NOT NULL DEFAULT now(),
  ip inet,
  doc_version text NOT NULL DEFAULT '',
  payload jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(payload) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (client_id, month_key),
  UNIQUE (id, tenant_id),
  FOREIGN KEY (client_id, tenant_id) REFERENCES clients(id, tenant_id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS guardian_signatures_tenant_idx
  ON guardian_signatures (tenant_id, month_key);

-- ---------------------------------------------------------------------------
-- 4. ai_drafts.kind CHECK 확장 (데이터 없음, ALTER만)
-- ---------------------------------------------------------------------------
ALTER TABLE ai_drafts DROP CONSTRAINT IF EXISTS ai_drafts_kind_check;
ALTER TABLE ai_drafts ADD CONSTRAINT ai_drafts_kind_check
  CHECK (kind IN ('note', 'parent_report', 'play_mission', 'match_suggestion', 'growth_report'));

-- ---------------------------------------------------------------------------
-- RLS 활성화 + 강제
-- ---------------------------------------------------------------------------
ALTER TABLE report_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE play_missions ENABLE ROW LEVEL SECURITY;
ALTER TABLE guardian_signatures ENABLE ROW LEVEL SECURITY;

ALTER TABLE report_documents FORCE ROW LEVEL SECURITY;
ALTER TABLE play_missions FORCE ROW LEVEL SECURITY;
ALTER TABLE guardian_signatures FORCE ROW LEVEL SECURITY;

-- Policies: report_documents (staff 전체 select, 보호자는 published만)
DROP POLICY IF EXISTS report_documents_select ON report_documents;
CREATE POLICY report_documents_select ON report_documents FOR SELECT
  USING (
    tenant_id = app.current_tenant_id()
    AND (
      app.current_role() IN ('owner', 'manager', 'therapist')
      OR (
        app.current_role() = 'guardian'
        AND status = 'published'
        AND client_id IS NOT NULL
        AND app.can_access_client(client_id)
      )
    )
  );

DROP POLICY IF EXISTS report_documents_insert ON report_documents;
CREATE POLICY report_documents_insert ON report_documents FOR INSERT
  WITH CHECK (
    tenant_id = app.current_tenant_id()
    AND status = 'draft'
    AND (
      app.current_role() IN ('owner', 'manager')
      OR (
        app.current_role() = 'therapist'
        AND created_by = app.current_user_id()
        AND client_id IS NOT NULL
        AND app.can_access_client(client_id)
      )
    )
  );

DROP POLICY IF EXISTS report_documents_update ON report_documents;
CREATE POLICY report_documents_update ON report_documents FOR UPDATE
  USING (
    tenant_id = app.current_tenant_id()
    AND (
      app.current_role() IN ('owner', 'manager')
      OR (app.current_role() = 'therapist' AND status = 'draft' AND created_by = app.current_user_id())
    )
  )
  WITH CHECK (
    tenant_id = app.current_tenant_id()
    AND (
      app.current_role() IN ('owner', 'manager')
      OR (app.current_role() = 'therapist' AND created_by = app.current_user_id())
    )
  );

DROP POLICY IF EXISTS report_documents_delete ON report_documents;
CREATE POLICY report_documents_delete ON report_documents FOR DELETE
  USING (tenant_id = app.current_tenant_id() AND app.current_role() = 'owner');

-- Policies: play_missions (staff 전체 select, 승인은 원장/실장)
DROP POLICY IF EXISTS play_missions_select ON play_missions;
CREATE POLICY play_missions_select ON play_missions FOR SELECT
  USING (
    tenant_id = app.current_tenant_id()
    AND app.current_role() IN ('owner', 'manager', 'therapist')
  );

DROP POLICY IF EXISTS play_missions_insert ON play_missions;
CREATE POLICY play_missions_insert ON play_missions FOR INSERT
  WITH CHECK (
    tenant_id = app.current_tenant_id()
    AND app.current_role() IN ('owner', 'manager', 'therapist')
    AND created_by = app.current_user_id()
  );

DROP POLICY IF EXISTS play_missions_update ON play_missions;
CREATE POLICY play_missions_update ON play_missions FOR UPDATE
  USING (
    tenant_id = app.current_tenant_id()
    AND app.current_role() IN ('owner', 'manager', 'therapist')
  )
  WITH CHECK (tenant_id = app.current_tenant_id() AND app.current_role() IN ('owner', 'manager', 'therapist'));

DROP POLICY IF EXISTS play_missions_delete ON play_missions;
CREATE POLICY play_missions_delete ON play_missions FOR DELETE
  USING (tenant_id = app.current_tenant_id() AND app.current_role() = 'owner');

-- Policies: guardian_signatures (staff select, 보호자 서명 insert, append-only)
DROP POLICY IF EXISTS guardian_signatures_select ON guardian_signatures;
CREATE POLICY guardian_signatures_select ON guardian_signatures FOR SELECT
  USING (
    tenant_id = app.current_tenant_id()
    AND app.current_role() IN ('owner', 'manager', 'therapist')
  );

DROP POLICY IF EXISTS guardian_signatures_insert ON guardian_signatures;
CREATE POLICY guardian_signatures_insert ON guardian_signatures FOR INSERT
  WITH CHECK (
    tenant_id = app.current_tenant_id()
    AND client_id IS NOT NULL
    AND app.current_role() = 'guardian'
    AND app.can_access_client(client_id)
  );

DROP POLICY IF EXISTS guardian_signatures_update ON guardian_signatures;
CREATE POLICY guardian_signatures_update ON guardian_signatures FOR UPDATE
  USING (false)
  WITH CHECK (false);

DROP POLICY IF EXISTS guardian_signatures_delete ON guardian_signatures;
CREATE POLICY guardian_signatures_delete ON guardian_signatures FOR DELETE
  USING (tenant_id = app.current_tenant_id() AND app.current_role() = 'owner');

-- ---------------------------------------------------------------------------
-- 권한 (app role)
-- ---------------------------------------------------------------------------
GRANT SELECT, INSERT, UPDATE, DELETE ON report_documents TO khcenter_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON play_missions TO khcenter_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON guardian_signatures TO khcenter_app;
GRANT EXECUTE ON FUNCTION app.guard_report_document() TO khcenter_app;
GRANT EXECUTE ON FUNCTION app.enqueue_parent_report_notifications() TO khcenter_app;
GRANT EXECUTE ON FUNCTION app.enqueue_guardian_package_reminders() TO khcenter_app;
GRANT EXECUTE ON FUNCTION app.guard_play_mission() TO khcenter_app;

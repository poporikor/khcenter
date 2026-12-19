-- 감사 개편 2단계: 전자서명 무결성 강화 (guardian_signatures 보강 + session_signatures 신설)
-- 기존 마이그레이션(001~016) 및 기존 데모 데이터 무훼손, 100% 멱등(idempotent) 설계.
-- 근거: 사전 점검 보고서 item 159 + 제주지역사회서비스지원단 매 회기 양측 서명 필수 기준.

-- ---------------------------------------------------------------------------
-- 1. 공통 append-only 차단 함수 (UPDATE / DELETE / TRUNCATE)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app.reject_signature_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% is append-only; insert a new row', TG_TABLE_NAME USING ERRCODE = '42501';
END $$;

-- ---------------------------------------------------------------------------
-- 2. guardian_signatures 컬럼 보강 (기존 행 호환 nullable)
-- ---------------------------------------------------------------------------
ALTER TABLE guardian_signatures
  ADD COLUMN IF NOT EXISTS signature_data_url text,
  ADD COLUMN IF NOT EXISTS signature_sha256 text,
  ADD COLUMN IF NOT EXISTS signer_user_id uuid,
  ADD COLUMN IF NOT EXISTS signer_role text,
  ADD COLUMN IF NOT EXISTS guardian_id uuid,
  ADD COLUMN IF NOT EXISTS signer_is_legal_rep boolean,
  ADD COLUMN IF NOT EXISTS user_agent text,
  ADD COLUMN IF NOT EXISTS content_sha256 text,
  ADD COLUMN IF NOT EXISTS supersedes_id uuid;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'guardian_signatures_data_url_check'
      AND conrelid = 'public.guardian_signatures'::regclass
  ) THEN
    ALTER TABLE guardian_signatures
      ADD CONSTRAINT guardian_signatures_data_url_check
      CHECK (
        signature_data_url IS NULL
        OR (
          signature_data_url LIKE 'data:image/png;base64,%'
          AND length(signature_data_url) <= 280000
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'guardian_signatures_sha256_check'
      AND conrelid = 'public.guardian_signatures'::regclass
  ) THEN
    ALTER TABLE guardian_signatures
      ADD CONSTRAINT guardian_signatures_sha256_check
      CHECK (signature_sha256 IS NULL OR signature_sha256 ~ '^[0-9a-f]{64}$');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'guardian_signatures_content_sha256_check'
      AND conrelid = 'public.guardian_signatures'::regclass
  ) THEN
    ALTER TABLE guardian_signatures
      ADD CONSTRAINT guardian_signatures_content_sha256_check
      CHECK (content_sha256 IS NULL OR content_sha256 ~ '^[0-9a-f]{64}$');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'guardian_signatures_user_agent_check'
      AND conrelid = 'public.guardian_signatures'::regclass
  ) THEN
    ALTER TABLE guardian_signatures
      ADD CONSTRAINT guardian_signatures_user_agent_check
      CHECK (user_agent IS NULL OR length(user_agent) <= 512);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'guardian_signatures_signer_user_fk'
      AND conrelid = 'public.guardian_signatures'::regclass
  ) THEN
    ALTER TABLE guardian_signatures
      ADD CONSTRAINT guardian_signatures_signer_user_fk
      FOREIGN KEY (signer_user_id, tenant_id) REFERENCES users(id, tenant_id);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'guardian_signatures_guardian_fk'
      AND conrelid = 'public.guardian_signatures'::regclass
  ) THEN
    ALTER TABLE guardian_signatures
      ADD CONSTRAINT guardian_signatures_guardian_fk
      FOREIGN KEY (guardian_id, tenant_id) REFERENCES guardians(id, tenant_id);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'guardian_signatures_supersedes_fk'
      AND conrelid = 'public.guardian_signatures'::regclass
  ) THEN
    ALTER TABLE guardian_signatures
      ADD CONSTRAINT guardian_signatures_supersedes_fk
      FOREIGN KEY (supersedes_id, tenant_id) REFERENCES guardian_signatures(id, tenant_id);
  END IF;
END $$;

-- BEFORE INSERT 트리거: 서버 시각 강제 + 증적 메타데이터 보완
CREATE OR REPLACE FUNCTION app.guard_guardian_signature() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, app AS $$
DECLARE
  v_guardian_id uuid;
  v_is_legal_rep boolean;
BEGIN
  IF NEW.tenant_id IS DISTINCT FROM app.current_tenant_id() THEN
    RAISE EXCEPTION 'tenant does not match the session' USING ERRCODE = '42501';
  END IF;

  -- 클라이언트 시각 조작 방지: 항상 서버 시각 사용
  NEW.signed_at := now();

  NEW.signer_user_id := coalesce(NEW.signer_user_id, app.current_user_id());
  NEW.signer_role := coalesce(NEW.signer_role, app.current_role());

  IF NEW.guardian_id IS NULL AND NEW.signer_user_id IS NOT NULL THEN
    SELECT cg.guardian_id, cg.is_legal_rep
      INTO v_guardian_id, v_is_legal_rep
    FROM client_guardians cg
    JOIN guardians g ON g.id = cg.guardian_id AND g.tenant_id = cg.tenant_id
    WHERE cg.tenant_id = NEW.tenant_id
      AND cg.client_id = NEW.client_id
      AND g.user_id = NEW.signer_user_id
    ORDER BY cg.is_legal_rep DESC, cg.valid_from DESC
    LIMIT 1;
    IF FOUND THEN
      NEW.guardian_id := v_guardian_id;
      NEW.signer_is_legal_rep := coalesce(NEW.signer_is_legal_rep, v_is_legal_rep);
    END IF;
  END IF;

  IF NEW.supersedes_id IS NOT NULL THEN
    PERFORM 1 FROM guardian_signatures gs
    WHERE gs.id = NEW.supersedes_id
      AND gs.tenant_id = NEW.tenant_id
      AND gs.client_id = NEW.client_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'invalid supersedes link on guardian_signatures' USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS guardian_signatures_guard ON guardian_signatures;
CREATE TRIGGER guardian_signatures_guard
BEFORE INSERT ON guardian_signatures
FOR EACH ROW EXECUTE FUNCTION app.guard_guardian_signature();

DROP TRIGGER IF EXISTS guardian_signatures_append_only ON guardian_signatures;
CREATE TRIGGER guardian_signatures_append_only
BEFORE UPDATE OR DELETE ON guardian_signatures
FOR EACH ROW EXECUTE FUNCTION app.reject_signature_change();

DROP TRIGGER IF EXISTS guardian_signatures_no_truncate ON guardian_signatures;
CREATE TRIGGER guardian_signatures_no_truncate
BEFORE TRUNCATE ON guardian_signatures
FOR EACH STATEMENT EXECUTE FUNCTION app.reject_signature_change();

-- AFTER INSERT 감사 로그 기록 (guardian 역할도 SECURITY DEFINER로 안전하게 기록)
CREATE OR REPLACE FUNCTION app.audit_guardian_signature() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, app AS $$
DECLARE
  v_actor_name text;
BEGIN
  IF NEW.signer_user_id IS NOT NULL THEN
    SELECT u.name INTO v_actor_name
    FROM users u
    WHERE u.id = NEW.signer_user_id AND u.tenant_id = NEW.tenant_id;
  END IF;

  INSERT INTO audit_logs
    (tenant_id, actor_id, actor_name, action, entity, entity_id, summary, detail)
  VALUES (
    NEW.tenant_id,
    NEW.signer_user_id,
    coalesce(nullif(btrim(v_actor_name), ''), nullif(btrim(NEW.payload->>'signerName'), ''), '보호자'),
    'guardian_signature.sign',
    'guardian_signature',
    NEW.id,
    format('[서식 11호] 보호자 전자서명 (%s)', NEW.month_key),
    jsonb_build_object(
      'clientId', NEW.client_id,
      'monthKey', NEW.month_key,
      'docVersion', NEW.doc_version,
      'signerRole', NEW.signer_role,
      'guardianId', NEW.guardian_id,
      'signerIsLegalRep', NEW.signer_is_legal_rep,
      'hasSignatureImage', NEW.signature_data_url IS NOT NULL,
      'signatureSha256', NEW.signature_sha256,
      'contentSha256', NEW.content_sha256,
      'ip', host(NEW.ip),
      'supersedesId', NEW.supersedes_id
    )
  );
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS guardian_signatures_audit ON guardian_signatures;
CREATE TRIGGER guardian_signatures_audit
AFTER INSERT ON guardian_signatures
FOR EACH ROW EXECUTE FUNCTION app.audit_guardian_signature();

-- RLS 버그 수정 + 엄격한 append-only (owner DELETE 제거, 보호자 본인 아동 SELECT 허용)
DROP POLICY IF EXISTS guardian_signatures_select ON guardian_signatures;
CREATE POLICY guardian_signatures_select ON guardian_signatures FOR SELECT
  USING (
    tenant_id = app.current_tenant_id()
    AND (
      app.current_role() IN ('owner', 'manager', 'therapist')
      OR (
        app.current_role() = 'guardian'
        AND app.can_access_client(client_id)
      )
    )
  );

DROP POLICY IF EXISTS guardian_signatures_update ON guardian_signatures;
CREATE POLICY guardian_signatures_update ON guardian_signatures FOR UPDATE
  USING (false)
  WITH CHECK (false);

DROP POLICY IF EXISTS guardian_signatures_delete ON guardian_signatures;
CREATE POLICY guardian_signatures_delete ON guardian_signatures FOR DELETE
  USING (false);

REVOKE UPDATE, DELETE ON guardian_signatures FROM khcenter_app;
GRANT SELECT, INSERT ON guardian_signatures TO khcenter_app;

-- ---------------------------------------------------------------------------
-- 3. session_signatures — 회기별 양측(보호자 + 제공인력) 전자서명 (append-only)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS session_signatures (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  appointment_id uuid NOT NULL,
  session_note_id uuid,
  client_id uuid NOT NULL,
  signer_kind text NOT NULL CHECK (signer_kind IN ('guardian', 'provider')),
  signer_user_id uuid,
  signer_role text NOT NULL CHECK (signer_role IN ('owner', 'manager', 'therapist', 'guardian')),
  signer_name text NOT NULL CHECK (length(btrim(signer_name)) BETWEEN 1 AND 80),
  guardian_id uuid,
  staff_id uuid,
  method text NOT NULL CHECK (method IN ('guardian_login', 'in_person', 'provider_login')),
  signature_data_url text NOT NULL
    CHECK (signature_data_url LIKE 'data:image/png;base64,%' AND length(signature_data_url) <= 280000),
  signature_sha256 text NOT NULL CHECK (signature_sha256 ~ '^[0-9a-f]{64}$'),
  content_sha256 text NOT NULL CHECK (content_sha256 ~ '^[0-9a-f]{64}$'),
  doc_version text NOT NULL DEFAULT '11ho-session-v1' CHECK (length(btrim(doc_version)) BETWEEN 1 AND 60),
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  signed_at timestamptz NOT NULL DEFAULT now(),
  ip inet,
  user_agent text CHECK (user_agent IS NULL OR length(user_agent) <= 512),
  supersedes_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (
    (signer_kind = 'guardian' AND method IN ('guardian_login', 'in_person'))
    OR (signer_kind = 'provider' AND method = 'provider_login')
  ),
  UNIQUE (tenant_id, appointment_id, signer_kind, version),
  UNIQUE (id, tenant_id),
  FOREIGN KEY (appointment_id, tenant_id) REFERENCES appointments(id, tenant_id) ON DELETE RESTRICT,
  FOREIGN KEY (session_note_id, tenant_id) REFERENCES session_notes(id, tenant_id) ON DELETE RESTRICT,
  FOREIGN KEY (client_id, tenant_id) REFERENCES clients(id, tenant_id) ON DELETE RESTRICT,
  FOREIGN KEY (signer_user_id, tenant_id) REFERENCES users(id, tenant_id),
  FOREIGN KEY (guardian_id, tenant_id) REFERENCES guardians(id, tenant_id),
  FOREIGN KEY (staff_id, tenant_id) REFERENCES staff(id, tenant_id),
  FOREIGN KEY (supersedes_id, tenant_id) REFERENCES session_signatures(id, tenant_id)
);

CREATE INDEX IF NOT EXISTS session_signatures_appointment_idx
  ON session_signatures (tenant_id, appointment_id, signer_kind, version DESC);

CREATE INDEX IF NOT EXISTS session_signatures_client_idx
  ON session_signatures (tenant_id, client_id, signed_at DESC);

CREATE OR REPLACE FUNCTION app.guard_session_signature() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, app AS $$
DECLARE
  v_role text := coalesce(app.current_role(), '');
  v_user_id uuid := app.current_user_id();
  v_appt record;
  v_staff_id uuid;
  v_guardian_id uuid;
  v_prev_version integer;
BEGIN
  IF NEW.tenant_id IS DISTINCT FROM app.current_tenant_id() THEN
    RAISE EXCEPTION 'tenant does not match the session' USING ERRCODE = '42501';
  END IF;

  -- 클라이언트 시각 조작 방지: 항상 서버 시각 사용
  NEW.signed_at := now();

  SELECT a.id, a.client_id, a.staff_id
    INTO v_appt
  FROM appointments a
  WHERE a.id = NEW.appointment_id AND a.tenant_id = NEW.tenant_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'appointment not found in tenant' USING ERRCODE = '23514';
  END IF;
  IF NEW.client_id IS DISTINCT FROM v_appt.client_id THEN
    RAISE EXCEPTION 'client_id does not match appointment' USING ERRCODE = '23514';
  END IF;

  IF NEW.session_note_id IS NOT NULL THEN
    PERFORM 1 FROM session_notes sn
    WHERE sn.id = NEW.session_note_id
      AND sn.tenant_id = NEW.tenant_id
      AND sn.appointment_id = NEW.appointment_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'session_note_id does not match appointment' USING ERRCODE = '23514';
    END IF;
  END IF;

  IF NEW.method = 'guardian_login' THEN
    IF v_role <> 'guardian' OR NEW.signer_kind <> 'guardian' THEN
      RAISE EXCEPTION 'invalid guardian_login signature role' USING ERRCODE = '42501';
    END IF;
    NEW.signer_user_id := v_user_id;
    NEW.signer_role := 'guardian';
    NEW.staff_id := NULL;
    IF NEW.guardian_id IS NULL THEN
      SELECT cg.guardian_id INTO v_guardian_id
      FROM client_guardians cg
      JOIN guardians g ON g.id = cg.guardian_id AND g.tenant_id = cg.tenant_id
      WHERE cg.tenant_id = NEW.tenant_id
        AND cg.client_id = NEW.client_id
        AND g.user_id = v_user_id
      ORDER BY cg.is_legal_rep DESC, cg.valid_from DESC
      LIMIT 1;
      NEW.guardian_id := v_guardian_id;
    ELSE
      PERFORM 1
      FROM client_guardians cg
      JOIN guardians g ON g.id = cg.guardian_id AND g.tenant_id = cg.tenant_id
      WHERE cg.tenant_id = NEW.tenant_id
        AND cg.client_id = NEW.client_id
        AND cg.guardian_id = NEW.guardian_id
        AND g.user_id = v_user_id;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'guardian_id does not belong to current user' USING ERRCODE = '42501';
      END IF;
    END IF;
  ELSIF NEW.method = 'in_person' THEN
    IF v_role NOT IN ('owner', 'manager', 'therapist') OR NEW.signer_kind <> 'guardian' THEN
      RAISE EXCEPTION 'invalid in_person signature role' USING ERRCODE = '42501';
    END IF;
    IF v_role = 'therapist' THEN
      SELECT s.id INTO v_staff_id
      FROM staff s
      WHERE s.tenant_id = NEW.tenant_id AND s.user_id = v_user_id
      LIMIT 1;
      IF v_staff_id IS NULL OR v_staff_id IS DISTINCT FROM v_appt.staff_id THEN
        RAISE EXCEPTION 'therapist can only capture in_person signature for own appointment'
          USING ERRCODE = '42501';
      END IF;
      NEW.staff_id := v_staff_id;
    ELSE
      SELECT s.id INTO v_staff_id
      FROM staff s
      WHERE s.tenant_id = NEW.tenant_id AND s.user_id = v_user_id
      LIMIT 1;
      NEW.staff_id := coalesce(NEW.staff_id, v_staff_id);
    END IF;
    NEW.signer_user_id := v_user_id;
    NEW.signer_role := v_role;
    IF NEW.guardian_id IS NOT NULL THEN
      PERFORM 1 FROM client_guardians cg
      WHERE cg.tenant_id = NEW.tenant_id
        AND cg.client_id = NEW.client_id
        AND cg.guardian_id = NEW.guardian_id;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'guardian_id is not linked to client' USING ERRCODE = '42501';
      END IF;
    END IF;
  ELSIF NEW.method = 'provider_login' THEN
    IF v_role NOT IN ('owner', 'manager', 'therapist') OR NEW.signer_kind <> 'provider' THEN
      RAISE EXCEPTION 'invalid provider_login signature role' USING ERRCODE = '42501';
    END IF;
    SELECT s.id INTO v_staff_id
    FROM staff s
    WHERE s.tenant_id = NEW.tenant_id AND s.user_id = v_user_id
    LIMIT 1;
    IF v_role = 'therapist' AND (v_staff_id IS NULL OR v_staff_id IS DISTINCT FROM v_appt.staff_id) THEN
      RAISE EXCEPTION 'therapist can only sign own appointment' USING ERRCODE = '42501';
    END IF;
    NEW.signer_user_id := v_user_id;
    NEW.signer_role := v_role;
    NEW.guardian_id := NULL;
    NEW.staff_id := coalesce(NEW.staff_id, v_staff_id);
  ELSE
    RAISE EXCEPTION 'unsupported signature method' USING ERRCODE = '23514';
  END IF;

  IF NEW.supersedes_id IS NULL THEN
    NEW.version := 1;
  ELSE
    SELECT ss.version INTO v_prev_version
    FROM session_signatures ss
    WHERE ss.id = NEW.supersedes_id
      AND ss.tenant_id = NEW.tenant_id
      AND ss.appointment_id = NEW.appointment_id
      AND ss.signer_kind = NEW.signer_kind;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'invalid supersedes link on session_signatures' USING ERRCODE = '23514';
    END IF;
    NEW.version := v_prev_version + 1;
  END IF;

  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS session_signatures_guard ON session_signatures;
CREATE TRIGGER session_signatures_guard
BEFORE INSERT ON session_signatures
FOR EACH ROW EXECUTE FUNCTION app.guard_session_signature();

DROP TRIGGER IF EXISTS session_signatures_append_only ON session_signatures;
CREATE TRIGGER session_signatures_append_only
BEFORE UPDATE OR DELETE ON session_signatures
FOR EACH ROW EXECUTE FUNCTION app.reject_signature_change();

DROP TRIGGER IF EXISTS session_signatures_no_truncate ON session_signatures;
CREATE TRIGGER session_signatures_no_truncate
BEFORE TRUNCATE ON session_signatures
FOR EACH STATEMENT EXECUTE FUNCTION app.reject_signature_change();

CREATE OR REPLACE FUNCTION app.audit_session_signature() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, app AS $$
DECLARE
  v_actor_name text;
BEGIN
  IF NEW.signer_user_id IS NOT NULL THEN
    SELECT u.name INTO v_actor_name
    FROM users u
    WHERE u.id = NEW.signer_user_id AND u.tenant_id = NEW.tenant_id;
  END IF;

  INSERT INTO audit_logs
    (tenant_id, actor_id, actor_name, action, entity, entity_id, summary, detail)
  VALUES (
    NEW.tenant_id,
    NEW.signer_user_id,
    coalesce(nullif(btrim(v_actor_name), ''), NEW.signer_name),
    'session_signature.sign',
    'session_signature',
    NEW.id,
    format('회기 전자서명 (%s · v%s)', NEW.signer_kind, NEW.version),
    jsonb_build_object(
      'appointmentId', NEW.appointment_id,
      'sessionNoteId', NEW.session_note_id,
      'clientId', NEW.client_id,
      'signerKind', NEW.signer_kind,
      'signerRole', NEW.signer_role,
      'signerName', NEW.signer_name,
      'method', NEW.method,
      'version', NEW.version,
      'docVersion', NEW.doc_version,
      'signatureSha256', NEW.signature_sha256,
      'contentSha256', NEW.content_sha256,
      'ip', host(NEW.ip),
      'supersedesId', NEW.supersedes_id
    )
  );
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS session_signatures_audit ON session_signatures;
CREATE TRIGGER session_signatures_audit
AFTER INSERT ON session_signatures
FOR EACH ROW EXECUTE FUNCTION app.audit_session_signature();

-- RLS + 권한 (append-only: UPDATE/DELETE 금지)
ALTER TABLE session_signatures ENABLE ROW LEVEL SECURITY;
ALTER TABLE session_signatures FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS session_signatures_select ON session_signatures;
CREATE POLICY session_signatures_select ON session_signatures FOR SELECT
  USING (
    tenant_id = app.current_tenant_id()
    AND (
      app.current_role() IN ('owner', 'manager')
      OR (app.current_role() = 'therapist' AND app.can_access_appointment(appointment_id))
      OR (app.current_role() = 'guardian' AND app.can_access_client(client_id))
    )
  );

DROP POLICY IF EXISTS session_signatures_insert ON session_signatures;
CREATE POLICY session_signatures_insert ON session_signatures FOR INSERT
  WITH CHECK (
    tenant_id = app.current_tenant_id()
    AND (
      (
        app.current_role() IN ('owner', 'manager', 'therapist')
        AND app.can_access_appointment(appointment_id)
        AND method IN ('provider_login', 'in_person')
      )
      OR (
        app.current_role() = 'guardian'
        AND app.can_access_client(client_id)
        AND signer_kind = 'guardian'
        AND method = 'guardian_login'
      )
    )
  );

DROP POLICY IF EXISTS session_signatures_update ON session_signatures;
CREATE POLICY session_signatures_update ON session_signatures FOR UPDATE
  USING (false)
  WITH CHECK (false);

DROP POLICY IF EXISTS session_signatures_delete ON session_signatures;
CREATE POLICY session_signatures_delete ON session_signatures FOR DELETE
  USING (false);

REVOKE ALL ON session_signatures FROM khcenter_app;
GRANT SELECT, INSERT ON session_signatures TO khcenter_app;

GRANT EXECUTE ON FUNCTION app.reject_signature_change() TO khcenter_app;
GRANT EXECUTE ON FUNCTION app.guard_guardian_signature() TO khcenter_app;
GRANT EXECUTE ON FUNCTION app.audit_guardian_signature() TO khcenter_app;
GRANT EXECUTE ON FUNCTION app.guard_session_signature() TO khcenter_app;
GRANT EXECUTE ON FUNCTION app.audit_session_signature() TO khcenter_app;

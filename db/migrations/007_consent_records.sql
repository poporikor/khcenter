-- PRD §4.3 (CO-01/CO-04/CO-06), §6.2 consent_records, §7.2.
-- Versioned consent texts + an append-only signature ledger.
-- Draft wording only: the UI and every seeded body say "초안 · 확정 전".
-- 주민등록번호/고유식별정보 수집 동의와 필드는 이번 범위에 없다.

CREATE TABLE IF NOT EXISTS consent_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  type text NOT NULL CHECK (type IN ('privacy', 'sensitive', 'voucher', 'legal_rep')),
  doc_version text NOT NULL,
  title text NOT NULL,
  body text NOT NULL,
  effective_from timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (length(btrim(doc_version)) > 0),
  CHECK (length(btrim(title)) > 0),
  CHECK (length(btrim(body)) > 0),
  UNIQUE (tenant_id, type, doc_version),
  UNIQUE (id, tenant_id)
);

CREATE TABLE IF NOT EXISTS consent_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  client_id uuid NOT NULL,
  guardian_id uuid NOT NULL,
  type text NOT NULL CHECK (type IN ('privacy', 'sensitive', 'voucher', 'legal_rep')),
  document_id uuid NOT NULL,
  doc_version text NOT NULL,
  signed_name text NOT NULL,
  signed_text text NOT NULL,
  method text NOT NULL CHECK (method IN ('guardian_login', 'in_person')),
  signer_user_id uuid,
  conducted_by_user_id uuid,
  conducted_by_name text,
  signer_is_legal_rep boolean NOT NULL,
  action text NOT NULL DEFAULT 'sign' CHECK (action IN ('sign', 'revoke')),
  signed_at timestamptz NOT NULL DEFAULT now(),
  supersedes_id uuid,
  CHECK (action = 'sign' OR supersedes_id IS NOT NULL),
  CHECK (length(btrim(signed_name)) > 0),
  CHECK (length(btrim(signed_text)) > 0),
  UNIQUE (id, tenant_id),
  -- No cascades: a signature blocks deletion of what it points to.
  FOREIGN KEY (client_id, tenant_id) REFERENCES clients(id, tenant_id),
  FOREIGN KEY (guardian_id, tenant_id) REFERENCES guardians(id, tenant_id),
  FOREIGN KEY (document_id, tenant_id) REFERENCES consent_documents(id, tenant_id),
  FOREIGN KEY (conducted_by_user_id, tenant_id) REFERENCES users(id, tenant_id),
  FOREIGN KEY (supersedes_id, tenant_id) REFERENCES consent_records(id, tenant_id)
);

CREATE INDEX IF NOT EXISTS consent_records_client_idx
  ON consent_records (tenant_id, client_id, type, signed_at DESC);
CREATE INDEX IF NOT EXISTS consent_records_guardian_idx
  ON consent_records (tenant_id, guardian_id, signed_at DESC);
CREATE INDEX IF NOT EXISTS consent_documents_type_idx
  ON consent_documents (tenant_id, type, effective_from DESC);

-- signed_at is server time and the signer must be a linked guardian who may sign.
-- Under-14 requires a legal representative. The signed sentence must equal the
-- stored document version. Evidence columns are filled here, never by the caller.
CREATE OR REPLACE FUNCTION app.guard_consent_record() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, app AS $$
DECLARE
  v_guardian record;
  v_birth_date date;
  v_today date := (now() AT TIME ZONE 'Asia/Seoul')::date;
  v_under14 boolean;
  v_role text := coalesce(app.current_role(), '');
BEGIN
  IF NEW.tenant_id IS DISTINCT FROM app.current_tenant_id() THEN
    RAISE EXCEPTION 'tenant does not match the session' USING ERRCODE = '42501';
  END IF;
  NEW.signed_at := now();

  SELECT c.birth_date INTO v_birth_date
  FROM clients c
  WHERE c.id = NEW.client_id AND c.tenant_id = NEW.tenant_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'client not found in tenant' USING ERRCODE = '42501';
  END IF;
  v_under14 := date_part('year', age(v_today, v_birth_date)) < 14;

  -- A guardian may be linked under several roles; the strongest valid signer link counts.
  SELECT g.name, g.user_id, cg.is_legal_rep
    INTO v_guardian
  FROM client_guardians cg
  JOIN guardians g ON g.id = cg.guardian_id AND g.tenant_id = cg.tenant_id
  WHERE cg.tenant_id = NEW.tenant_id
    AND cg.client_id = NEW.client_id
    AND cg.guardian_id = NEW.guardian_id
    AND cg.is_signer
    AND cg.valid_from <= v_today
    AND (cg.valid_to IS NULL OR cg.valid_to >= v_today)
  ORDER BY cg.is_legal_rep DESC
  LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'guardian cannot sign for this client' USING ERRCODE = '42501';
  END IF;
  IF v_under14 AND NOT v_guardian.is_legal_rep THEN
    RAISE EXCEPTION 'legal representative is required to sign for a child under 14'
      USING ERRCODE = '42501';
  END IF;
  IF NEW.type = 'legal_rep' AND NOT v_under14 THEN
    RAISE EXCEPTION 'legal representative confirmation applies under 14 only' USING ERRCODE = '23514';
  END IF;
  NEW.signer_is_legal_rep := v_guardian.is_legal_rep;

  PERFORM 1 FROM consent_documents d
  WHERE d.id = NEW.document_id
    AND d.tenant_id = NEW.tenant_id
    AND d.type = NEW.type
    AND d.doc_version = NEW.doc_version
    AND d.body = NEW.signed_text;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'signed text must match the document version' USING ERRCODE = '23514';
  END IF;

  IF btrim(NEW.signed_name) <> btrim(v_guardian.name) THEN
    RAISE EXCEPTION 'signed name does not match the guardian' USING ERRCODE = '23514';
  END IF;

  IF NEW.method = 'guardian_login' THEN
    IF v_role <> 'guardian'
       OR NEW.signer_user_id IS DISTINCT FROM app.current_user_id()
       OR v_guardian.user_id IS DISTINCT FROM app.current_user_id()
       OR NEW.conducted_by_user_id IS NOT NULL THEN
      RAISE EXCEPTION 'invalid guardian signature method' USING ERRCODE = '42501';
    END IF;
    NEW.conducted_by_name := NULL;
  ELSE
    IF v_role NOT IN ('owner', 'manager')
       OR NEW.signer_user_id IS NOT NULL
       OR NEW.conducted_by_user_id IS DISTINCT FROM app.current_user_id() THEN
      RAISE EXCEPTION 'invalid in-person signature method' USING ERRCODE = '42501';
    END IF;
    SELECT u.name INTO NEW.conducted_by_name
    FROM users u
    WHERE u.id = NEW.conducted_by_user_id AND u.tenant_id = NEW.tenant_id;
  END IF;

  IF NEW.action = 'revoke' OR NEW.supersedes_id IS NOT NULL THEN
    PERFORM 1 FROM consent_records r
    WHERE r.id = NEW.supersedes_id
      AND r.tenant_id = NEW.tenant_id
      AND r.client_id = NEW.client_id
      AND r.type = NEW.type
      -- A withdrawal points at the signature it withdraws and keeps its text.
      AND (NEW.action = 'sign' OR (r.action = 'sign' AND r.document_id = NEW.document_id));
    IF NOT FOUND THEN
      RAISE EXCEPTION 'invalid supersedes link' USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS consent_records_guard ON consent_records;
CREATE TRIGGER consent_records_guard
BEFORE INSERT ON consent_records
FOR EACH ROW EXECUTE FUNCTION app.guard_consent_record();

-- Append-only for every session, table owner included. Demo/test cleanup has to
-- disable these triggers on purpose (scripts/seed.mjs).
CREATE OR REPLACE FUNCTION app.reject_consent_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% is append-only; insert a new row', TG_TABLE_NAME USING ERRCODE = '42501';
END $$;

DROP TRIGGER IF EXISTS consent_records_append_only ON consent_records;
CREATE TRIGGER consent_records_append_only
BEFORE UPDATE OR DELETE ON consent_records
FOR EACH ROW EXECUTE FUNCTION app.reject_consent_change();
DROP TRIGGER IF EXISTS consent_records_no_truncate ON consent_records;
CREATE TRIGGER consent_records_no_truncate
BEFORE TRUNCATE ON consent_records
FOR EACH STATEMENT EXECUTE FUNCTION app.reject_consent_change();
DROP TRIGGER IF EXISTS consent_documents_append_only ON consent_documents;
CREATE TRIGGER consent_documents_append_only
BEFORE UPDATE OR DELETE ON consent_documents
FOR EACH ROW EXECUTE FUNCTION app.reject_consent_change();

ALTER TABLE consent_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE consent_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE consent_documents FORCE ROW LEVEL SECURITY;
ALTER TABLE consent_records FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS consent_documents_select ON consent_documents;
CREATE POLICY consent_documents_select ON consent_documents FOR SELECT
  USING (tenant_id = app.current_tenant_id());

-- Same scope as the rest of the app: owner/manager all, therapist assigned
-- clients (read only), guardian linked clients they may view.
DROP POLICY IF EXISTS consent_records_select ON consent_records;
CREATE POLICY consent_records_select ON consent_records FOR SELECT
  USING (tenant_id = app.current_tenant_id() AND app.can_access_client(client_id));

DROP POLICY IF EXISTS consent_records_insert ON consent_records;
CREATE POLICY consent_records_insert ON consent_records FOR INSERT
  WITH CHECK (
    tenant_id = app.current_tenant_id()
    AND app.can_access_client(client_id)
    AND (
      (app.current_role() = 'guardian' AND method = 'guardian_login'
        AND signer_user_id = app.current_user_id() AND conducted_by_user_id IS NULL)
      OR (app.current_role() IN ('owner', 'manager') AND method = 'in_person'
        AND signer_user_id IS NULL AND conducted_by_user_id = app.current_user_id())
    )
  );

-- The app may read documents and append records. UPDATE/DELETE never reach the
-- table from the app role; the trigger above is the second line of defence.
GRANT SELECT ON consent_documents TO khcenter_app;
GRANT SELECT, INSERT ON consent_records TO khcenter_app;

-- Draft examples for existing tenants. Demo text only; a real version needs
-- centre/legal review before use.
CREATE OR REPLACE FUNCTION app.seed_consent_documents(p_tenant uuid) RETURNS void
LANGUAGE sql SET search_path = public AS $$
    INSERT INTO consent_documents (tenant_id, type, doc_version, title, body) VALUES
      (p_tenant, 'privacy', 'v1-draft',
       '개인정보 수집·이용 동의 (초안 · 확정 전)',
       '[초안 · 확정 전] 이 문구는 법률 검토 전 예시이며 실제 효력이 없습니다.

경희언어심리지원센터는 상담·치료 서비스 제공을 위해 아래와 같이 개인정보를 수집·이용합니다.

1. 수집 항목: 아동 성명, 생년월일, 성별, 보호자 성명, 연락처, 서비스 이용 기록
2. 이용 목적: 상담·치료 일정 관리, 서비스 제공 및 안내, 요금 안내
3. 보유 기간: 서비스 종료 후 관계 법령이 정한 기간
4. 동의 거부 권리: 동의를 거부할 수 있으나, 이 경우 서비스 제공이 제한될 수 있습니다.

위 내용을 확인하였고 개인정보 수집·이용에 동의합니다.'),
      (p_tenant, 'sensitive', 'v1-draft',
       '민감정보 처리 동의 (초안 · 확정 전)',
       '[초안 · 확정 전] 이 문구는 법률 검토 전 예시이며 실제 효력이 없습니다.

상담·치료 과정에서 아래 민감정보를 처리합니다.

1. 수집 항목: 상담·치료 기록, 발달·언어 평가 내용, 건강 관련 정보
2. 이용 목적: 치료 계획 수립, 경과 기록, 보호자 안내
3. 보유 기간: 서비스 종료 후 관계 법령이 정한 기간
4. 동의 거부 권리: 동의를 거부할 수 있으나, 이 경우 상담·치료 제공이 제한될 수 있습니다.

위 내용을 확인하였고 민감정보 처리에 동의합니다.'),
      (p_tenant, 'voucher', 'v1-draft',
       '바우처 이용 안내 확인 (초안 · 확정 전)',
       '[초안 · 확정 전] 이 문구는 법률 검토 전 예시이며 실제 효력이 없습니다.

바우처(발달재활·영유아발달지원 등) 이용과 관련하여 아래 안내를 받습니다.

1. 안내 내용: 이용 가능 횟수, 본인부담금, 결제·정산 절차, 이용 기간
2. 수신 방법: 센터 상담 및 서비스 안내 (광고성 정보 아님)
3. 변경 안내: 사업 지침이나 이용 조건이 바뀌면 다시 안내합니다.

위 안내를 확인하였습니다.'),
      (p_tenant, 'legal_rep', 'v1-draft',
       '만 14세 미만 법정대리인 동의 확인 (초안 · 확정 전)',
       '[초안 · 확정 전] 이 문구는 법률 검토 전 예시이며 실제 효력이 없습니다.

본인은 만 14세 미만 아동의 법정대리인으로서 아래 내용을 확인합니다.

1. 본인이 해당 아동의 법정대리인임을 확인합니다.
2. 개인정보 수집·이용 및 민감정보 처리 동의를 법정대리인 자격으로 서명합니다.
3. 서명자나 법정대리인 자격이 바뀌면 센터에 알리고 다시 동의합니다.

위 내용을 확인하였고 법정대리인으로서 동의합니다.')
    ON CONFLICT (tenant_id, type, doc_version) DO NOTHING
$$;
REVOKE ALL ON FUNCTION app.seed_consent_documents(uuid) FROM PUBLIC;

SELECT app.seed_consent_documents(id) FROM tenants;

-- Rollback for 016_audit_municipality_templates.sql
-- Non-destructive: drops only newly added functions/columns and restores previous trigger/defaults.

REVOKE EXECUTE ON FUNCTION app.seed_audit_checklist_defaults(uuid, text) FROM khcenter_app;
DROP FUNCTION IF EXISTS app.seed_audit_checklist_defaults(uuid, text);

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
    (p_tenant_id, 'default_2026', 'AU-CON-01', '라·자', 'consent_privacy',
     '[서식 제7호] 개인정보·민감정보·법정대리인 동의서 징구 여부',
     '활성 이용 아동 전원의 필수 동의서(만 14세 미만 법정대리인 포함) 징구율을 점검합니다.',
     '[서식 제7호] 개인정보 수집·이용·민감정보·법정대리인 동의서 원장',
     '/clients', 'auto', 'consent.coverage',
     '{"min_rate_percent": 100}'::jsonb, true, 10, 60)
  ON CONFLICT (tenant_id, template_code, item_code) DO NOTHING;
$$;
GRANT EXECUTE ON FUNCTION app.seed_audit_checklist_defaults(uuid) TO khcenter_app;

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

ALTER TABLE audit_checklist_items
  ALTER COLUMN template_code SET DEFAULT 'default_2026';

ALTER TABLE audit_export_packages
  ALTER COLUMN template_code SET DEFAULT 'default_2026';

ALTER TABLE org_profile
  DROP COLUMN IF EXISTS checklist_template_code;

ALTER TABLE audit_checklist_items
  DROP COLUMN IF EXISTS law_source;

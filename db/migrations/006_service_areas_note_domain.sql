-- PRD v1.6 §2.3 / owner decision 2026-12-05:
-- therapy areas become tenant configuration data shared by service registrations
-- and session notes. Existing free text is mapped to codes; anything that does
-- not match a configured label is preserved as "other" with the original text
-- in a memo. "other" never compares equal to another area, including itself, in
-- overlap checks. Empty area keeps the existing "same or both empty" rule.

CREATE TABLE IF NOT EXISTS service_areas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  code text NOT NULL,
  label text NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, code),
  UNIQUE (id, tenant_id),
  CHECK (length(btrim(code)) > 0),
  CHECK (length(btrim(label)) > 0)
);

INSERT INTO service_areas (tenant_id, code, label, sort_order)
SELECT t.id, preset.code, preset.label, preset.sort_order
FROM tenants t
CROSS JOIN (
  VALUES
    ('speech', '언어치료', 1),
    ('play', '놀이치료', 2),
    ('art', '미술치료', 3),
    ('sensory', '감각통합', 4),
    ('cognitive', '인지치료', 5),
    ('counseling', '심리상담', 6),
    ('other', '기타', 7)
) AS preset(code, label, sort_order)
ON CONFLICT (tenant_id, code) DO NOTHING;

ALTER TABLE client_service_registrations
  ADD COLUMN IF NOT EXISTS area_memo text;

ALTER TABLE client_service_registrations DISABLE TRIGGER client_service_registrations_guard;

UPDATE client_service_registrations
SET
  area_memo = CASE
    WHEN area IS NULL OR btrim(area) = '' THEN area_memo
    WHEN area IN ('언어치료', '놀이치료', '미술치료', '감각통합', '인지치료', '심리상담') THEN area_memo
    WHEN area IN ('speech', 'play', 'art', 'sensory', 'cognitive', 'counseling') THEN area_memo
    WHEN area IN ('기타', 'other') THEN COALESCE(NULLIF(btrim(area_memo), ''), '기타')
    ELSE COALESCE(NULLIF(btrim(area_memo), ''), area)
  END,
  area = CASE
    WHEN area IS NULL OR btrim(area) = '' THEN NULL
    WHEN area = '언어치료' THEN 'speech'
    WHEN area = '놀이치료' THEN 'play'
    WHEN area = '미술치료' THEN 'art'
    WHEN area = '감각통합' THEN 'sensory'
    WHEN area = '인지치료' THEN 'cognitive'
    WHEN area = '심리상담' THEN 'counseling'
    WHEN area = '기타' THEN 'other'
    WHEN area IN ('speech', 'play', 'art', 'sensory', 'cognitive', 'counseling', 'other') THEN area
    ELSE 'other'
  END
WHERE area IS NOT NULL;

ALTER TABLE client_service_registrations ENABLE TRIGGER client_service_registrations_guard;

ALTER TABLE client_service_registrations
  ADD CONSTRAINT client_service_registrations_area_fk
  FOREIGN KEY (tenant_id, area) REFERENCES service_areas (tenant_id, code)
  ON UPDATE CASCADE ON DELETE RESTRICT;

ALTER TABLE client_service_registrations
  ADD CONSTRAINT client_service_registrations_other_area_memo
  CHECK (area IS DISTINCT FROM 'other' OR length(btrim(coalesce(area_memo, ''))) > 0);

UPDATE service_overlap_rules
SET
  service_area = CASE
    WHEN service_area IS NULL OR btrim(service_area) = '' THEN NULL
    WHEN service_area = '언어치료' THEN 'speech'
    WHEN service_area = '놀이치료' THEN 'play'
    WHEN service_area = '미술치료' THEN 'art'
    WHEN service_area = '감각통합' THEN 'sensory'
    WHEN service_area = '인지치료' THEN 'cognitive'
    WHEN service_area = '심리상담' THEN 'counseling'
    WHEN service_area = '기타' THEN 'other'
    ELSE service_area
  END,
  conflicts_area = CASE
    WHEN conflicts_area IS NULL OR btrim(conflicts_area) = '' THEN NULL
    WHEN conflicts_area = '언어치료' THEN 'speech'
    WHEN conflicts_area = '놀이치료' THEN 'play'
    WHEN conflicts_area = '미술치료' THEN 'art'
    WHEN conflicts_area = '감각통합' THEN 'sensory'
    WHEN conflicts_area = '인지치료' THEN 'cognitive'
    WHEN conflicts_area = '심리상담' THEN 'counseling'
    WHEN conflicts_area = '기타' THEN 'other'
    ELSE conflicts_area
  END;

CREATE OR REPLACE FUNCTION app.areas_equal(a text, b text) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog AS $$
  SELECT CASE
    WHEN coalesce(btrim(a), '') = '' AND coalesce(btrim(b), '') = '' THEN true
    WHEN coalesce(btrim(a), '') = 'other' OR coalesce(btrim(b), '') = 'other' THEN false
    ELSE coalesce(btrim(a), '') = coalesce(btrim(b), '')
  END
$$;

CREATE OR REPLACE FUNCTION app.area_matches(rule_area text, actual_area text) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog AS $$
  SELECT CASE
    WHEN rule_area IS NULL OR btrim(rule_area) = '' THEN true
    WHEN coalesce(btrim(actual_area), '') = 'other' THEN false
    WHEN btrim(rule_area) = 'other' THEN false
    ELSE btrim(rule_area) = coalesce(btrim(actual_area), '')
  END
$$;

CREATE OR REPLACE FUNCTION app.service_registration_conflict(
  p_tenant_id uuid,
  p_client_id uuid,
  p_service_type_id uuid,
  p_area text,
  p_exclude_id uuid DEFAULT NULL
) RETURNS TABLE (other_service_type_id uuid, other_name text, other_area text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, app AS $$
  SELECT other.service_type_id, ost.name, other.area
  FROM client_service_registrations other
  JOIN service_types ost
    ON ost.id = other.service_type_id AND ost.tenant_id = other.tenant_id
  JOIN service_overlap_rules r
    ON r.tenant_id = other.tenant_id
   AND (
     (r.service_type_id = p_service_type_id AND r.conflicts_with_service_type_id = other.service_type_id)
     OR (r.service_type_id = other.service_type_id AND r.conflicts_with_service_type_id = p_service_type_id)
   )
  WHERE other.tenant_id = p_tenant_id
    AND other.client_id = p_client_id
    AND other.status = 'active'
    AND (p_exclude_id IS NULL OR other.id <> p_exclude_id)
    AND (
      (
        r.service_type_id = p_service_type_id
        AND app.area_matches(r.service_area, p_area)
        AND app.area_matches(r.conflicts_area, other.area)
        AND (NOT r.same_area_only OR app.areas_equal(p_area, other.area))
      )
      OR
      (
        r.service_type_id = other.service_type_id
        AND app.area_matches(r.service_area, other.area)
        AND app.area_matches(r.conflicts_area, p_area)
        AND (NOT r.same_area_only OR app.areas_equal(p_area, other.area))
      )
    )
  LIMIT 1;
$$;

-- Add the memo key to current and historical notes, and map old free text.
-- The old shape check rejects the extra key, and the archive trigger must not
-- turn this representation migration into a note revision.
ALTER TABLE session_notes DROP CONSTRAINT IF EXISTS session_notes_content_shape;
ALTER TABLE session_note_revisions DROP CONSTRAINT IF EXISTS session_note_revisions_content_shape;
ALTER TABLE session_notes DISABLE TRIGGER session_notes_archive;

UPDATE session_notes
SET content = jsonb_set(
  jsonb_set(
    content,
    '{domain_memo}',
    to_jsonb(
      CASE
        WHEN content->>'domain' IS NULL OR btrim(content->>'domain') = '' THEN ''
        WHEN content->>'domain' IN ('언어치료', '놀이치료', '미술치료', '감각통합', '인지치료', '심리상담') THEN coalesce(content->>'domain_memo', '')
        WHEN content->>'domain' IN ('speech', 'play', 'art', 'sensory', 'cognitive', 'counseling') THEN coalesce(content->>'domain_memo', '')
        WHEN content->>'domain' IN ('기타', 'other') THEN coalesce(nullif(btrim(content->>'domain_memo'), ''), '기타')
        ELSE coalesce(nullif(btrim(content->>'domain_memo'), ''), content->>'domain')
      END
    ),
    true
  ),
  '{domain}',
  to_jsonb(
    CASE
      WHEN content->>'domain' IS NULL OR btrim(content->>'domain') = '' THEN ''
      WHEN content->>'domain' = '언어치료' THEN 'speech'
      WHEN content->>'domain' = '놀이치료' THEN 'play'
      WHEN content->>'domain' = '미술치료' THEN 'art'
      WHEN content->>'domain' = '감각통합' THEN 'sensory'
      WHEN content->>'domain' = '인지치료' THEN 'cognitive'
      WHEN content->>'domain' = '심리상담' THEN 'counseling'
      WHEN content->>'domain' = '기타' THEN 'other'
      WHEN content->>'domain' IN ('speech', 'play', 'art', 'sensory', 'cognitive', 'counseling', 'other') THEN content->>'domain'
      ELSE 'other'
    END
  ),
  true
);

UPDATE session_note_revisions
SET content = jsonb_set(
  jsonb_set(
    content,
    '{domain_memo}',
    to_jsonb(
      CASE
        WHEN content->>'domain' IS NULL OR btrim(content->>'domain') = '' THEN ''
        WHEN content->>'domain' IN ('언어치료', '놀이치료', '미술치료', '감각통합', '인지치료', '심리상담') THEN coalesce(content->>'domain_memo', '')
        WHEN content->>'domain' IN ('speech', 'play', 'art', 'sensory', 'cognitive', 'counseling') THEN coalesce(content->>'domain_memo', '')
        WHEN content->>'domain' IN ('기타', 'other') THEN coalesce(nullif(btrim(content->>'domain_memo'), ''), '기타')
        ELSE coalesce(nullif(btrim(content->>'domain_memo'), ''), content->>'domain')
      END
    ),
    true
  ),
  '{domain}',
  to_jsonb(
    CASE
      WHEN content->>'domain' IS NULL OR btrim(content->>'domain') = '' THEN ''
      WHEN content->>'domain' = '언어치료' THEN 'speech'
      WHEN content->>'domain' = '놀이치료' THEN 'play'
      WHEN content->>'domain' = '미술치료' THEN 'art'
      WHEN content->>'domain' = '감각통합' THEN 'sensory'
      WHEN content->>'domain' = '인지치료' THEN 'cognitive'
      WHEN content->>'domain' = '심리상담' THEN 'counseling'
      WHEN content->>'domain' = '기타' THEN 'other'
      WHEN content->>'domain' IN ('speech', 'play', 'art', 'sensory', 'cognitive', 'counseling', 'other') THEN content->>'domain'
      ELSE 'other'
    END
  ),
  true
);

ALTER TABLE session_notes ENABLE TRIGGER session_notes_archive;

ALTER TABLE session_notes ADD CONSTRAINT session_notes_content_shape CHECK (
  jsonb_typeof(content) = 'object'
  AND content ?& ARRAY['domain', 'domain_memo', 'goal', 'activity', 'child_response', 'evaluation', 'next_plan']
  AND (content - ARRAY['domain', 'domain_memo', 'goal', 'activity', 'child_response', 'evaluation', 'next_plan']) = '{}'::jsonb
);

ALTER TABLE session_note_revisions ADD CONSTRAINT session_note_revisions_content_shape CHECK (
  jsonb_typeof(content) = 'object'
  AND content ?& ARRAY['domain', 'domain_memo', 'goal', 'activity', 'child_response', 'evaluation', 'next_plan']
  AND (content - ARRAY['domain', 'domain_memo', 'goal', 'activity', 'child_response', 'evaluation', 'next_plan']) = '{}'::jsonb
);

CREATE OR REPLACE FUNCTION app.guard_note_domain() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, app AS $$
DECLARE
  domain text;
  memo text;
BEGIN
  domain := nullif(btrim(coalesce(NEW.content->>'domain', '')), '');
  memo := btrim(coalesce(NEW.content->>'domain_memo', ''));
  IF domain IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM service_areas a
    WHERE a.tenant_id = NEW.tenant_id AND a.code = domain AND a.active
  ) THEN
    RAISE EXCEPTION 'unknown note area %', domain USING ERRCODE = '23514';
  END IF;
  IF domain = 'other' AND memo = '' THEN
    RAISE EXCEPTION 'other note area requires a memo' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS session_notes_domain_guard ON session_notes;
CREATE TRIGGER session_notes_domain_guard
BEFORE INSERT OR UPDATE ON session_notes
FOR EACH ROW EXECUTE FUNCTION app.guard_note_domain();

ALTER TABLE service_areas ENABLE ROW LEVEL SECURITY;
ALTER TABLE service_areas FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS service_areas_select ON service_areas;
CREATE POLICY service_areas_select ON service_areas FOR SELECT
  USING (tenant_id = app.current_tenant_id());

GRANT SELECT ON service_areas TO khcenter_app;
GRANT EXECUTE ON FUNCTION app.areas_equal(text, text) TO khcenter_app;
GRANT EXECUTE ON FUNCTION app.area_matches(text, text) TO khcenter_app;
GRANT EXECUTE ON FUNCTION app.guard_note_domain() TO khcenter_app;

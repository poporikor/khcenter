-- Voucher business (service type) presets, child registrations, and the AG-02
-- overlap rules. Prices, grades, caps, claims and settlement math are out of scope.

CREATE TABLE IF NOT EXISTS service_types (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  code text NOT NULL,
  name text NOT NULL,
  category text NOT NULL CHECK (category IN ('voucher', 'local', 'edu', 'school', 'private')),
  settlement_unit text NOT NULL DEFAULT 'per_session' CHECK (settlement_unit = 'per_session'),
  billing_cycle text NOT NULL CHECK (billing_cycle IN ('evoucher_3period', 'monthly', 'term', 'immediate')),
  badge_key text NOT NULL DEFAULT 'sage' CHECK (badge_key IN ('sage', 'blue', 'lavender', 'coral', 'sand', 'amber')),
  active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, code),
  UNIQUE (id, tenant_id)
);

CREATE TABLE IF NOT EXISTS service_overlap_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  service_type_id uuid NOT NULL,
  conflicts_with_service_type_id uuid NOT NULL,
  same_area_only boolean NOT NULL DEFAULT false,
  service_area text,
  conflicts_area text,
  note text,
  UNIQUE (tenant_id, service_type_id, conflicts_with_service_type_id),
  FOREIGN KEY (service_type_id, tenant_id)
    REFERENCES service_types(id, tenant_id) ON DELETE CASCADE,
  FOREIGN KEY (conflicts_with_service_type_id, tenant_id)
    REFERENCES service_types(id, tenant_id) ON DELETE CASCADE,
  CHECK (service_type_id <> conflicts_with_service_type_id)
);

CREATE TABLE IF NOT EXISTS client_service_registrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  client_id uuid NOT NULL,
  service_type_id uuid NOT NULL,
  area text,
  status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'pending', 'rejected', 'ended')),
  started_on date NOT NULL DEFAULT current_date,
  ended_on date,
  exception_reason text,
  exception_evidence text,
  exception_status text NOT NULL DEFAULT 'none'
    CHECK (exception_status IN ('none', 'pending', 'approved', 'rejected')),
  requested_by uuid REFERENCES users(id) ON DELETE SET NULL,
  decided_by uuid REFERENCES users(id) ON DELETE SET NULL,
  decided_at timestamptz,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (client_id, tenant_id) REFERENCES clients(id, tenant_id) ON DELETE CASCADE,
  FOREIGN KEY (service_type_id, tenant_id)
    REFERENCES service_types(id, tenant_id) ON DELETE RESTRICT,
  CHECK (area IS NULL OR length(area) <= 60),
  CHECK (status <> 'active' OR exception_status IN ('none', 'approved')),
  CHECK (status <> 'pending' OR exception_status = 'pending'),
  CHECK (
    exception_status = 'none'
    OR (
      length(btrim(coalesce(exception_reason, ''))) > 0
      AND length(btrim(coalesce(exception_evidence, ''))) > 0
    )
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS client_service_registrations_active_unique
  ON client_service_registrations (tenant_id, client_id, service_type_id)
  WHERE status IN ('active', 'pending');

ALTER TABLE service_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE service_overlap_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE client_service_registrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE service_types FORCE ROW LEVEL SECURITY;
ALTER TABLE service_overlap_rules FORCE ROW LEVEL SECURITY;
ALTER TABLE client_service_registrations FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS service_types_select ON service_types;
CREATE POLICY service_types_select ON service_types FOR SELECT
  USING (tenant_id = app.current_tenant_id());

DROP POLICY IF EXISTS service_overlap_rules_select ON service_overlap_rules;
CREATE POLICY service_overlap_rules_select ON service_overlap_rules FOR SELECT
  USING (tenant_id = app.current_tenant_id());

DROP POLICY IF EXISTS client_service_registrations_select ON client_service_registrations;
CREATE POLICY client_service_registrations_select ON client_service_registrations FOR SELECT
  USING (tenant_id = app.current_tenant_id() AND app.can_access_client(client_id));

DROP POLICY IF EXISTS client_service_registrations_manage ON client_service_registrations;
CREATE POLICY client_service_registrations_manage ON client_service_registrations FOR ALL
  USING (tenant_id = app.current_tenant_id() AND app.current_role() IN ('owner', 'manager'))
  WITH CHECK (tenant_id = app.current_tenant_id() AND app.current_role() IN ('owner', 'manager'));

-- Single source of truth for AG-02, used by both the server action and the trigger.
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
        AND (r.service_area IS NULL OR coalesce(r.service_area, '') = coalesce(p_area, ''))
        AND (r.conflicts_area IS NULL OR coalesce(r.conflicts_area, '') = coalesce(other.area, ''))
        AND (NOT r.same_area_only OR coalesce(p_area, '') = coalesce(other.area, ''))
      )
      OR
      (
        r.service_type_id = other.service_type_id
        AND (r.service_area IS NULL OR coalesce(r.service_area, '') = coalesce(other.area, ''))
        AND (r.conflicts_area IS NULL OR coalesce(r.conflicts_area, '') = coalesce(p_area, ''))
        AND (NOT r.same_area_only OR coalesce(p_area, '') = coalesce(other.area, ''))
      )
    )
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION app.guard_service_registration() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, app AS $$
DECLARE
  conflict record;
BEGIN
  IF NEW.exception_status IN ('approved', 'rejected')
     AND app.current_role() IS DISTINCT FROM 'owner' THEN
    RAISE EXCEPTION 'only owner can decide an overlap exception' USING ERRCODE = '42501';
  END IF;

  IF NEW.status = 'active' THEN
    IF NEW.exception_status = 'approved' THEN
      RETURN NEW;
    END IF;

    SELECT * INTO conflict
    FROM app.service_registration_conflict(
      NEW.tenant_id, NEW.client_id, NEW.service_type_id, NEW.area, NEW.id
    );

    IF FOUND THEN
      RAISE EXCEPTION 'service overlap with %', conflict.other_name USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS client_service_registrations_guard ON client_service_registrations;
CREATE TRIGGER client_service_registrations_guard
BEFORE INSERT OR UPDATE ON client_service_registrations
FOR EACH ROW EXECUTE FUNCTION app.guard_service_registration();

GRANT SELECT ON service_types, service_overlap_rules TO khcenter_app;
GRANT SELECT, INSERT, UPDATE ON client_service_registrations TO khcenter_app;
GRANT EXECUTE ON FUNCTION app.service_registration_conflict(uuid, uuid, uuid, text, uuid) TO khcenter_app;
GRANT EXECUTE ON FUNCTION app.guard_service_registration() TO khcenter_app;

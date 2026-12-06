-- A session points at the child's service registration (the setting notes and
-- billing read). A makeup always inherits it from the missed session and keeps
-- that session's length. No prices or settlement math here.

CREATE UNIQUE INDEX IF NOT EXISTS client_service_registrations_id_tenant_key
  ON client_service_registrations (id, tenant_id);

ALTER TABLE appointments ADD COLUMN IF NOT EXISTS service_registration_id uuid;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'appointments_service_registration_fk' AND conrelid = 'appointments'::regclass
  ) THEN
    ALTER TABLE appointments
      ADD CONSTRAINT appointments_service_registration_fk
      FOREIGN KEY (service_registration_id, tenant_id)
      REFERENCES client_service_registrations(id, tenant_id);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS appointments_service_registration_idx
  ON appointments (tenant_id, service_registration_id)
  WHERE service_registration_id IS NOT NULL;

CREATE OR REPLACE FUNCTION app.guard_appointment_service() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, app AS $$
DECLARE
  v_source record;
BEGIN
  IF NEW.makeup_for_id IS NOT NULL THEN
    SELECT client_id, service_registration_id, end_at - start_at AS length
      INTO v_source
    FROM appointments
    WHERE id = NEW.makeup_for_id AND tenant_id = NEW.tenant_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'makeup source not found' USING ERRCODE = '23514';
    END IF;
    IF v_source.client_id <> NEW.client_id THEN
      RAISE EXCEPTION 'makeup client must match the missed session' USING ERRCODE = '23514';
    END IF;
    IF v_source.length <> NEW.end_at - NEW.start_at THEN
      RAISE EXCEPTION 'makeup duration must match the missed session' USING ERRCODE = '23514';
    END IF;
    NEW.service_registration_id := v_source.service_registration_id;
  END IF;

  IF NEW.service_registration_id IS NOT NULL THEN
    PERFORM 1 FROM client_service_registrations r
    WHERE r.id = NEW.service_registration_id
      AND r.tenant_id = NEW.tenant_id
      AND r.client_id = NEW.client_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'service registration does not belong to this child' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS appointments_guard_service ON appointments;
CREATE TRIGGER appointments_guard_service
BEFORE INSERT OR UPDATE ON appointments
FOR EACH ROW EXECUTE FUNCTION app.guard_appointment_service();

-- Therapists still change attendance status only: the new column joins the locked list.
CREATE OR REPLACE FUNCTION app.guard_appointment_update() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, app AS $$
BEGIN
  IF app.current_role() = 'therapist' THEN
    IF NEW.tenant_id IS DISTINCT FROM OLD.tenant_id
       OR NEW.client_id IS DISTINCT FROM OLD.client_id
       OR NEW.staff_id IS DISTINCT FROM OLD.staff_id
       OR NEW.room IS DISTINCT FROM OLD.room
       OR NEW.start_at IS DISTINCT FROM OLD.start_at
       OR NEW.end_at IS DISTINCT FROM OLD.end_at
       OR NEW.kind IS DISTINCT FROM OLD.kind
       OR NEW.series_id IS DISTINCT FROM OLD.series_id
       OR NEW.recurrence_rule IS DISTINCT FROM OLD.recurrence_rule
       OR NEW.makeup_for_id IS DISTINCT FROM OLD.makeup_for_id
       OR NEW.service_registration_id IS DISTINCT FROM OLD.service_registration_id
    THEN
      RAISE EXCEPTION 'therapist may only change appointment status'
        USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END $$;

-- Existing sessions: link only when the child has exactly one active registration.
UPDATE appointments a
SET service_registration_id = r.id
FROM (
  SELECT tenant_id, client_id, (array_agg(id))[1] AS id
  FROM client_service_registrations
  WHERE status = 'active'
  GROUP BY tenant_id, client_id
  HAVING count(*) = 1
) r
WHERE a.tenant_id = r.tenant_id AND a.client_id = r.client_id
  AND a.service_registration_id IS NULL AND a.makeup_for_id IS NULL;

-- Makeups follow their missed session.
UPDATE appointments m
SET service_registration_id = s.service_registration_id
FROM appointments s
WHERE m.makeup_for_id = s.id AND m.tenant_id = s.tenant_id
  AND m.service_registration_id IS DISTINCT FROM s.service_registration_id;

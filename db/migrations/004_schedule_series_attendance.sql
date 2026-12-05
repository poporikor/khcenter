-- Schedule editing: weekly series, makeup links, attendance permissions, and
-- server/DB conflict guards for therapist and room double-booking.

CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE appointments ADD COLUMN IF NOT EXISTS series_id uuid;
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS recurrence_rule jsonb;
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS makeup_for_id uuid;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'appointments_makeup_for_fk' AND conrelid = 'appointments'::regclass
  ) THEN
    ALTER TABLE appointments
      ADD CONSTRAINT appointments_makeup_for_fk
      FOREIGN KEY (makeup_for_id, tenant_id)
      REFERENCES appointments(id, tenant_id)
      ON DELETE SET NULL;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS appointments_series_idx
  ON appointments (tenant_id, series_id, start_at);

-- At most one active makeup per missed session.
CREATE UNIQUE INDEX IF NOT EXISTS appointments_one_makeup_per_source
  ON appointments (tenant_id, makeup_for_id)
  WHERE makeup_for_id IS NOT NULL AND status <> 'canceled';

-- Cancelled rows do not hold a slot, so a cancelled session can be rebooked.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'appointments_no_staff_overlap' AND conrelid = 'appointments'::regclass
  ) THEN
    ALTER TABLE appointments
      ADD CONSTRAINT appointments_no_staff_overlap
      EXCLUDE USING gist (
        tenant_id WITH =,
        staff_id WITH =,
        tstzrange(start_at, end_at) WITH &&
      ) WHERE (status <> 'canceled');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'appointments_no_room_overlap' AND conrelid = 'appointments'::regclass
  ) THEN
    ALTER TABLE appointments
      ADD CONSTRAINT appointments_no_room_overlap
      EXCLUDE USING gist (
        tenant_id WITH =,
        room WITH =,
        tstzrange(start_at, end_at) WITH &&
      ) WHERE (status <> 'canceled' AND room IS NOT NULL);
  END IF;
END $$;

-- Therapists may record attendance on their own appointments. The trigger below
-- keeps that update column-scoped: time, room, client and staff stay manager-only.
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
    THEN
      RAISE EXCEPTION 'therapist may only change appointment status'
        USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS appointments_guard_update ON appointments;
CREATE TRIGGER appointments_guard_update
BEFORE UPDATE ON appointments
FOR EACH ROW EXECUTE FUNCTION app.guard_appointment_update();

DROP POLICY IF EXISTS appointments_therapist_update ON appointments;
CREATE POLICY appointments_therapist_update ON appointments FOR UPDATE
  USING (
    tenant_id = app.current_tenant_id()
    AND app.current_role() = 'therapist'
    AND EXISTS (
      SELECT 1 FROM staff s
      WHERE s.id = appointments.staff_id
        AND s.tenant_id = appointments.tenant_id
        AND s.user_id = app.current_user_id()
    )
  )
  WITH CHECK (
    tenant_id = app.current_tenant_id()
    AND app.current_role() = 'therapist'
    AND EXISTS (
      SELECT 1 FROM staff s
      WHERE s.id = appointments.staff_id
        AND s.tenant_id = appointments.tenant_id
        AND s.user_id = app.current_user_id()
    )
  );

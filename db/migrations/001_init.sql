-- KH Center MVP common skeleton: multi-tenant schema + RLS.
-- Idempotent on purpose: local setup/tests can re-run it.

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE SCHEMA IF NOT EXISTS app;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'user_role') THEN
    CREATE TYPE user_role AS ENUM ('owner', 'manager', 'therapist', 'guardian');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'appointment_status') THEN
    CREATE TYPE appointment_status AS ENUM ('scheduled', 'done', 'no_show', 'canceled');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'note_status') THEN
    CREATE TYPE note_status AS ENUM ('draft', 'approved');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS tenants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  email text NOT NULL,
  name text NOT NULL,
  password_hash text NOT NULL,
  role user_role NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, tenant_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS users_email_unique ON users (lower(email));

CREATE TABLE IF NOT EXISTS staff (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, tenant_id),
  UNIQUE (tenant_id, user_id),
  FOREIGN KEY (user_id, tenant_id) REFERENCES users(id, tenant_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS guardians (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id uuid,
  name text NOT NULL,
  relation text NOT NULL DEFAULT 'other',
  phone text,
  email text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, tenant_id),
  FOREIGN KEY (user_id, tenant_id) REFERENCES users(id, tenant_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS guardians_user_unique ON guardians (user_id) WHERE user_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS clients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name text NOT NULL,
  birth_date date NOT NULL,
  gender text,
  age_group text NOT NULL DEFAULT 'child' CHECK (age_group IN ('child', 'adult')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('prospect', 'active', 'closed')),
  primary_staff_id uuid,
  referral_source text,
  memo text,
  closed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, tenant_id),
  FOREIGN KEY (primary_staff_id, tenant_id) REFERENCES staff(id, tenant_id)
);

CREATE TABLE IF NOT EXISTS client_guardians (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  client_id uuid NOT NULL,
  guardian_id uuid NOT NULL,
  role text NOT NULL DEFAULT 'other',
  is_legal_rep boolean NOT NULL DEFAULT false,
  is_payer boolean NOT NULL DEFAULT false,
  is_notifier boolean NOT NULL DEFAULT false,
  is_signer boolean NOT NULL DEFAULT false,
  can_view_report boolean NOT NULL DEFAULT true,
  valid_from date NOT NULL DEFAULT current_date,
  valid_to date,
  UNIQUE (client_id, guardian_id, role),
  FOREIGN KEY (client_id, tenant_id) REFERENCES clients(id, tenant_id) ON DELETE CASCADE,
  FOREIGN KEY (guardian_id, tenant_id) REFERENCES guardians(id, tenant_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS appointments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  client_id uuid NOT NULL,
  staff_id uuid NOT NULL,
  room text,
  start_at timestamptz NOT NULL,
  end_at timestamptz NOT NULL,
  kind text NOT NULL DEFAULT 'regular' CHECK (kind IN ('regular', 'single', 'makeup')),
  status appointment_status NOT NULL DEFAULT 'scheduled',
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (end_at > start_at),
  UNIQUE (id, tenant_id),
  FOREIGN KEY (client_id, tenant_id) REFERENCES clients(id, tenant_id) ON DELETE CASCADE,
  FOREIGN KEY (staff_id, tenant_id) REFERENCES staff(id, tenant_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS session_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  appointment_id uuid NOT NULL,
  content text NOT NULL,
  status note_status NOT NULL DEFAULT 'draft',
  version integer NOT NULL DEFAULT 1,
  approved_by uuid REFERENCES users(id),
  approved_at timestamptz,
  created_by uuid NOT NULL REFERENCES users(id),
  updated_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (length(content) BETWEEN 1 AND 20000),
  UNIQUE (appointment_id),
  UNIQUE (id, tenant_id),
  FOREIGN KEY (appointment_id, tenant_id) REFERENCES appointments(id, tenant_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS session_note_revisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  session_note_id uuid NOT NULL,
  version integer NOT NULL,
  content text NOT NULL,
  status note_status NOT NULL,
  approved_by uuid REFERENCES users(id),
  approved_at timestamptz,
  revised_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (session_note_id, version),
  FOREIGN KEY (session_note_id, tenant_id) REFERENCES session_notes(id, tenant_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS notification_outbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  recipient_guardian_id uuid,
  channel text NOT NULL CHECK (channel IN ('push', 'sms', 'kakao')),
  category text NOT NULL,
  dedupe_key text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  scheduled_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'failed', 'canceled')),
  merged_count integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, dedupe_key),
  FOREIGN KEY (recipient_guardian_id, tenant_id) REFERENCES guardians(id, tenant_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS clients_tenant_idx ON clients (tenant_id);
CREATE INDEX IF NOT EXISTS appointments_tenant_start_idx ON appointments (tenant_id, start_at);
CREATE INDEX IF NOT EXISTS session_notes_tenant_idx ON session_notes (tenant_id);
CREATE INDEX IF NOT EXISTS notification_outbox_pending_idx ON notification_outbox (tenant_id, status, scheduled_at);

CREATE OR REPLACE FUNCTION app.current_tenant_id() RETURNS uuid
LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('app.tenant_id', true), '')::uuid
$$;

CREATE OR REPLACE FUNCTION app.current_user_id() RETURNS uuid
LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('app.user_id', true), '')::uuid
$$;

CREATE OR REPLACE FUNCTION app.current_role() RETURNS text
LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('app.role', true), '')
$$;

-- SECURITY DEFINER helpers centralize row scoping and keep policies free of
-- recursive policy references (clients <-> client_guardians).
CREATE OR REPLACE FUNCTION app.can_access_client(p_client uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, app AS $$
  SELECT EXISTS (
    SELECT 1
    FROM clients c
    WHERE c.id = p_client
      AND c.tenant_id = app.current_tenant_id()
      AND (
        app.current_role() IN ('owner', 'manager')
        OR (
          app.current_role() = 'therapist'
          AND EXISTS (
            SELECT 1 FROM staff s
            WHERE s.id = c.primary_staff_id
              AND s.tenant_id = c.tenant_id
              AND s.user_id = app.current_user_id()
          )
        )
        OR (
          app.current_role() = 'guardian'
          AND EXISTS (
            SELECT 1
            FROM client_guardians cg
            JOIN guardians g ON g.id = cg.guardian_id AND g.tenant_id = cg.tenant_id
            WHERE cg.client_id = c.id
              AND cg.tenant_id = c.tenant_id
              AND g.user_id = app.current_user_id()
              AND cg.can_view_report
              AND cg.valid_from <= current_date
              AND (cg.valid_to IS NULL OR cg.valid_to >= current_date)
          )
        )
      )
  )
$$;

CREATE OR REPLACE FUNCTION app.can_access_appointment(p_appointment uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, app AS $$
  SELECT EXISTS (
    SELECT 1
    FROM appointments a
    WHERE a.id = p_appointment
      AND a.tenant_id = app.current_tenant_id()
      AND (
        app.current_role() IN ('owner', 'manager')
        OR (
          app.current_role() = 'therapist'
          AND EXISTS (
            SELECT 1 FROM staff s
            WHERE s.id = a.staff_id
              AND s.tenant_id = a.tenant_id
              AND s.user_id = app.current_user_id()
          )
        )
        OR (
          app.current_role() = 'guardian'
          AND app.can_access_client(a.client_id)
        )
      )
  )
$$;

-- Login lookup runs before a tenant context exists. Narrow SECURITY DEFINER
-- surface: one active user by exact email.
CREATE OR REPLACE FUNCTION auth_lookup_user(p_email text)
RETURNS TABLE (id uuid, tenant_id uuid, name text, role user_role, password_hash text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT u.id, u.tenant_id, u.name, u.role, u.password_hash
  FROM users u
  WHERE lower(u.email) = lower(p_email)
    AND u.status = 'active'
  LIMIT 1
$$;

-- Guardians may see their therapist's display name, but the users RLS policy
-- must not expose staff emails or password hashes to them.
CREATE OR REPLACE FUNCTION app.therapist_name_for_client(p_client uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, app AS $$
  SELECT u.name
  FROM clients c
  JOIN staff s ON s.id = c.primary_staff_id AND s.tenant_id = c.tenant_id
  JOIN users u ON u.id = s.user_id AND u.tenant_id = s.tenant_id
  WHERE c.id = p_client
    AND c.tenant_id = app.current_tenant_id()
    AND app.can_access_client(c.id)
$$;

CREATE OR REPLACE FUNCTION app.therapist_name_for_appointment(p_appointment uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, app AS $$
  SELECT u.name
  FROM appointments a
  JOIN staff s ON s.id = a.staff_id AND s.tenant_id = a.tenant_id
  JOIN users u ON u.id = s.user_id AND u.tenant_id = s.tenant_id
  WHERE a.id = p_appointment
    AND a.tenant_id = app.current_tenant_id()
    AND app.can_access_appointment(a.id)
$$;

CREATE OR REPLACE FUNCTION app.archive_session_note() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, app AS $$
BEGIN
  IF NEW.content IS DISTINCT FROM OLD.content OR NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO session_note_revisions (
      id, tenant_id, session_note_id, version, content, status,
      approved_by, approved_at, revised_by, created_at
    ) VALUES (
      gen_random_uuid(), OLD.tenant_id, OLD.id, OLD.version, OLD.content, OLD.status,
      OLD.approved_by, OLD.approved_at, NEW.updated_by, now()
    );
    NEW.version := OLD.version + 1;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS session_notes_archive ON session_notes;
CREATE TRIGGER session_notes_archive
BEFORE UPDATE ON session_notes
FOR EACH ROW EXECUTE FUNCTION app.archive_session_note();

ALTER TABLE tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE staff ENABLE ROW LEVEL SECURITY;
ALTER TABLE guardians ENABLE ROW LEVEL SECURITY;
ALTER TABLE clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE client_guardians ENABLE ROW LEVEL SECURITY;
ALTER TABLE appointments ENABLE ROW LEVEL SECURITY;
ALTER TABLE session_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE session_note_revisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE notification_outbox ENABLE ROW LEVEL SECURITY;

ALTER TABLE tenants FORCE ROW LEVEL SECURITY;
ALTER TABLE users FORCE ROW LEVEL SECURITY;
ALTER TABLE staff FORCE ROW LEVEL SECURITY;
ALTER TABLE guardians FORCE ROW LEVEL SECURITY;
ALTER TABLE clients FORCE ROW LEVEL SECURITY;
ALTER TABLE client_guardians FORCE ROW LEVEL SECURITY;
ALTER TABLE appointments FORCE ROW LEVEL SECURITY;
ALTER TABLE session_notes FORCE ROW LEVEL SECURITY;
ALTER TABLE session_note_revisions FORCE ROW LEVEL SECURITY;
ALTER TABLE notification_outbox FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenants_select ON tenants;
CREATE POLICY tenants_select ON tenants FOR SELECT
  USING (id = app.current_tenant_id());

DROP POLICY IF EXISTS users_select ON users;
CREATE POLICY users_select ON users FOR SELECT
  USING (
    tenant_id = app.current_tenant_id()
    AND (app.current_role() <> 'guardian' OR id = app.current_user_id())
  );

DROP POLICY IF EXISTS staff_select ON staff;
CREATE POLICY staff_select ON staff FOR SELECT
  USING (tenant_id = app.current_tenant_id());

DROP POLICY IF EXISTS staff_manage ON staff;
CREATE POLICY staff_manage ON staff FOR ALL
  USING (tenant_id = app.current_tenant_id() AND app.current_role() IN ('owner', 'manager'))
  WITH CHECK (tenant_id = app.current_tenant_id() AND app.current_role() IN ('owner', 'manager'));

DROP POLICY IF EXISTS guardians_select ON guardians;
CREATE POLICY guardians_select ON guardians FOR SELECT
  USING (
    tenant_id = app.current_tenant_id()
    AND (app.current_role() <> 'guardian' OR user_id = app.current_user_id())
  );

DROP POLICY IF EXISTS guardians_manage ON guardians;
CREATE POLICY guardians_manage ON guardians FOR ALL
  USING (tenant_id = app.current_tenant_id() AND app.current_role() IN ('owner', 'manager'))
  WITH CHECK (tenant_id = app.current_tenant_id() AND app.current_role() IN ('owner', 'manager'));

DROP POLICY IF EXISTS clients_select ON clients;
CREATE POLICY clients_select ON clients FOR SELECT
  USING (tenant_id = app.current_tenant_id() AND app.can_access_client(id));

DROP POLICY IF EXISTS clients_manage ON clients;
CREATE POLICY clients_manage ON clients FOR ALL
  USING (tenant_id = app.current_tenant_id() AND app.current_role() IN ('owner', 'manager'))
  WITH CHECK (tenant_id = app.current_tenant_id() AND app.current_role() IN ('owner', 'manager'));

DROP POLICY IF EXISTS client_guardians_select ON client_guardians;
CREATE POLICY client_guardians_select ON client_guardians FOR SELECT
  USING (tenant_id = app.current_tenant_id() AND app.can_access_client(client_id));

DROP POLICY IF EXISTS client_guardians_manage ON client_guardians;
CREATE POLICY client_guardians_manage ON client_guardians FOR ALL
  USING (tenant_id = app.current_tenant_id() AND app.current_role() IN ('owner', 'manager'))
  WITH CHECK (tenant_id = app.current_tenant_id() AND app.current_role() IN ('owner', 'manager'));

DROP POLICY IF EXISTS appointments_select ON appointments;
CREATE POLICY appointments_select ON appointments FOR SELECT
  USING (tenant_id = app.current_tenant_id() AND app.can_access_appointment(id));

DROP POLICY IF EXISTS appointments_manage ON appointments;
CREATE POLICY appointments_manage ON appointments FOR ALL
  USING (tenant_id = app.current_tenant_id() AND app.current_role() IN ('owner', 'manager'))
  WITH CHECK (tenant_id = app.current_tenant_id() AND app.current_role() IN ('owner', 'manager'));

DROP POLICY IF EXISTS session_notes_select_guardian ON session_notes;
CREATE POLICY session_notes_select_guardian ON session_notes FOR SELECT
  USING (
    tenant_id = app.current_tenant_id()
    AND app.current_role() = 'guardian'
    AND status = 'approved'
    AND app.can_access_appointment(appointment_id)
  );

DROP POLICY IF EXISTS session_notes_select_staff ON session_notes;
CREATE POLICY session_notes_select_staff ON session_notes FOR SELECT
  USING (
    tenant_id = app.current_tenant_id()
    AND app.current_role() IN ('owner', 'manager', 'therapist')
    AND app.can_access_appointment(appointment_id)
  );

DROP POLICY IF EXISTS session_notes_write ON session_notes;
CREATE POLICY session_notes_write ON session_notes FOR ALL
  USING (
    tenant_id = app.current_tenant_id()
    AND app.current_role() IN ('owner', 'manager', 'therapist')
    AND app.can_access_appointment(appointment_id)
  )
  WITH CHECK (
    tenant_id = app.current_tenant_id()
    AND app.current_role() IN ('owner', 'manager', 'therapist')
    AND app.can_access_appointment(appointment_id)
  );

DROP POLICY IF EXISTS session_note_revisions_select ON session_note_revisions;
CREATE POLICY session_note_revisions_select ON session_note_revisions FOR SELECT
  USING (
    tenant_id = app.current_tenant_id()
    AND EXISTS (
      SELECT 1 FROM session_notes n
      WHERE n.id = session_note_id
        AND n.tenant_id = tenant_id
        AND app.can_access_appointment(n.appointment_id)
        AND (app.current_role() <> 'guardian' OR n.status = 'approved')
    )
  );

DROP POLICY IF EXISTS notification_outbox_manage ON notification_outbox;
CREATE POLICY notification_outbox_manage ON notification_outbox FOR ALL
  USING (tenant_id = app.current_tenant_id() AND app.current_role() IN ('owner', 'manager'))
  WITH CHECK (tenant_id = app.current_tenant_id() AND app.current_role() IN ('owner', 'manager'));

GRANT USAGE ON SCHEMA public, app TO khcenter_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO khcenter_app;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA app TO khcenter_app;
GRANT EXECUTE ON FUNCTION auth_lookup_user(text) TO khcenter_app;
GRANT EXECUTE ON FUNCTION app.can_access_client(uuid) TO khcenter_app;
GRANT EXECUTE ON FUNCTION app.can_access_appointment(uuid) TO khcenter_app;
GRANT EXECUTE ON FUNCTION app.therapist_name_for_client(uuid) TO khcenter_app;
GRANT EXECUTE ON FUNCTION app.therapist_name_for_appointment(uuid) TO khcenter_app;

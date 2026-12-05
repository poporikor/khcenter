-- PRD §6.2/§6.3: structured six-field note body, goal scores, review status
-- support (002), and tenant_members as the single role source.

CREATE TABLE IF NOT EXISTS tenant_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  role user_role NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, user_id),
  UNIQUE (id, tenant_id),
  FOREIGN KEY (user_id, tenant_id) REFERENCES users(id, tenant_id) ON DELETE CASCADE
);

-- Existing local rows carried their role on users.role before this migration.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'users' AND column_name = 'role'
  ) THEN
    EXECUTE $sql$
      INSERT INTO tenant_members (tenant_id, user_id, role, status)
      SELECT tenant_id, id, role, 'active' FROM users
      ON CONFLICT (tenant_id, user_id) DO NOTHING
    $sql$;
  END IF;
END $$;

-- Role now comes from tenant_members, not a session claim or users.role.
CREATE OR REPLACE FUNCTION app.current_role() RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, app AS $$
  SELECT tm.role::text
  FROM tenant_members tm
  WHERE tm.tenant_id = app.current_tenant_id()
    AND tm.user_id = app.current_user_id()
    AND tm.status = 'active'
$$;

CREATE OR REPLACE FUNCTION auth_lookup_user(p_email text)
RETURNS TABLE (id uuid, tenant_id uuid, name text, role user_role, password_hash text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, app AS $$
  SELECT u.id, u.tenant_id, u.name, tm.role, u.password_hash
  FROM users u
  JOIN tenant_members tm
    ON tm.user_id = u.id
   AND tm.tenant_id = u.tenant_id
   AND tm.status = 'active'
  WHERE lower(u.email) = lower(p_email)
    AND u.status = 'active'
  LIMIT 1
$$;

ALTER TABLE users DROP COLUMN IF EXISTS role;

-- Old free-form text is preserved in activity so no existing note is lost.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'session_notes'
      AND column_name = 'content' AND data_type <> 'jsonb'
  ) THEN
    ALTER TABLE session_notes DROP CONSTRAINT IF EXISTS session_notes_content_check;
    ALTER TABLE session_notes
      ALTER COLUMN content TYPE jsonb
      USING jsonb_build_object(
        'domain', '',
        'goal', '',
        'activity', content,
        'child_response', '',
        'evaluation', '',
        'next_plan', ''
      );
  END IF;
END $$;

ALTER TABLE session_notes
  ADD COLUMN IF NOT EXISTS goal_scores jsonb NOT NULL DEFAULT '{}'::jsonb;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'session_note_revisions'
      AND column_name = 'content' AND data_type <> 'jsonb'
  ) THEN
    ALTER TABLE session_note_revisions
      ALTER COLUMN content TYPE jsonb
      USING jsonb_build_object(
        'domain', '',
        'goal', '',
        'activity', content,
        'child_response', '',
        'evaluation', '',
        'next_plan', ''
      );
  END IF;
END $$;

ALTER TABLE session_notes DROP CONSTRAINT IF EXISTS session_notes_content_shape;
ALTER TABLE session_notes ADD CONSTRAINT session_notes_content_shape CHECK (
  jsonb_typeof(content) = 'object'
  AND content ?& ARRAY['domain', 'goal', 'activity', 'child_response', 'evaluation', 'next_plan']
  AND (content - ARRAY['domain', 'goal', 'activity', 'child_response', 'evaluation', 'next_plan']) = '{}'::jsonb
);

ALTER TABLE session_note_revisions DROP CONSTRAINT IF EXISTS session_note_revisions_content_shape;
ALTER TABLE session_note_revisions ADD CONSTRAINT session_note_revisions_content_shape CHECK (
  jsonb_typeof(content) = 'object'
  AND content ?& ARRAY['domain', 'goal', 'activity', 'child_response', 'evaluation', 'next_plan']
  AND (content - ARRAY['domain', 'goal', 'activity', 'child_response', 'evaluation', 'next_plan']) = '{}'::jsonb
);

ALTER TABLE tenant_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenant_members FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_members_select ON tenant_members;
CREATE POLICY tenant_members_select ON tenant_members FOR SELECT
  USING (
    tenant_id = app.current_tenant_id()
    AND (
      app.current_role() IN ('owner', 'manager')
      OR user_id = app.current_user_id()
    )
  );

DROP POLICY IF EXISTS tenant_members_manage ON tenant_members;
CREATE POLICY tenant_members_manage ON tenant_members FOR ALL
  USING (
    tenant_id = app.current_tenant_id()
    AND app.current_role() IN ('owner', 'manager')
  )
  WITH CHECK (
    tenant_id = app.current_tenant_id()
    AND app.current_role() IN ('owner', 'manager')
  );

GRANT SELECT, INSERT, UPDATE, DELETE ON tenant_members TO khcenter_app;
GRANT EXECUTE ON FUNCTION app.current_role() TO khcenter_app;

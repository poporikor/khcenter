-- Voice / memo notes (PRD 5.2, 6.2). The audio bytes live in a local folder
-- outside the DB and outside git; this table keeps only the pointer, the hash
-- and the expiry. Child voice is sensitive: only the assigned therapist and
-- owner/manager can touch these rows, never a guardian.

CREATE OR REPLACE FUNCTION app.can_use_appointment_audio(p_appointment uuid) RETURNS boolean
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
            WHERE s.id = a.staff_id AND s.tenant_id = a.tenant_id
              AND s.user_id = app.current_user_id()
          )
        )
      )
  )
$$;
REVOKE ALL ON FUNCTION app.can_use_appointment_audio(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.can_use_appointment_audio(uuid) TO khcenter_app;

CREATE TABLE IF NOT EXISTS audio_assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  appointment_id uuid NOT NULL,
  source text NOT NULL CHECK (source IN ('recording', 'upload')),
  mime_type text NOT NULL,
  size_bytes integer NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 10485760),
  duration_sec integer CHECK (duration_sec IS NULL OR duration_sec BETWEEN 0 AND 3600),
  -- Path relative to the local audio folder (storage/audio), never a URL.
  storage_key text NOT NULL CHECK (storage_key !~ '(^/|\.\.|\\)'),
  sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '14 days',
  purged_at timestamptz,
  UNIQUE (id, tenant_id),
  UNIQUE (tenant_id, appointment_id, sha256),
  FOREIGN KEY (appointment_id, tenant_id) REFERENCES appointments(id, tenant_id) ON DELETE CASCADE
);

-- Despite the PRD name, the text here is the speech-to-text original, not an
-- AI-written draft. model says where it came from.
CREATE TABLE IF NOT EXISTS ai_drafts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  appointment_id uuid NOT NULL,
  kind text NOT NULL DEFAULT 'note' CHECK (kind = 'note'),
  audio_asset_id uuid,
  transcript text NOT NULL CHECK (length(btrim(transcript)) > 0 AND length(transcript) <= 20000),
  model text NOT NULL CHECK (model IN ('browser', 'mock', 'manual')),
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (appointment_id, tenant_id) REFERENCES appointments(id, tenant_id) ON DELETE CASCADE,
  FOREIGN KEY (audio_asset_id, tenant_id) REFERENCES audio_assets(id, tenant_id)
);

CREATE INDEX IF NOT EXISTS audio_assets_appointment_idx ON audio_assets (tenant_id, appointment_id, created_at DESC);
CREATE INDEX IF NOT EXISTS audio_assets_expiry_idx ON audio_assets (expires_at) WHERE purged_at IS NULL;
CREATE INDEX IF NOT EXISTS ai_drafts_appointment_idx ON ai_drafts (tenant_id, appointment_id, created_at DESC);

ALTER TABLE audio_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_drafts ENABLE ROW LEVEL SECURITY;
ALTER TABLE audio_assets FORCE ROW LEVEL SECURITY;
ALTER TABLE ai_drafts FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS audio_assets_select ON audio_assets;
CREATE POLICY audio_assets_select ON audio_assets FOR SELECT
  USING (tenant_id = app.current_tenant_id() AND app.can_use_appointment_audio(appointment_id));
DROP POLICY IF EXISTS audio_assets_insert ON audio_assets;
CREATE POLICY audio_assets_insert ON audio_assets FOR INSERT
  WITH CHECK (
    tenant_id = app.current_tenant_id()
    AND created_by = app.current_user_id()
    AND app.can_use_appointment_audio(appointment_id)
  );

DROP POLICY IF EXISTS ai_drafts_select ON ai_drafts;
CREATE POLICY ai_drafts_select ON ai_drafts FOR SELECT
  USING (tenant_id = app.current_tenant_id() AND app.can_use_appointment_audio(appointment_id));
DROP POLICY IF EXISTS ai_drafts_insert ON ai_drafts;
CREATE POLICY ai_drafts_insert ON ai_drafts FOR INSERT
  WITH CHECK (
    tenant_id = app.current_tenant_id()
    AND created_by = app.current_user_id()
    AND app.can_use_appointment_audio(appointment_id)
  );

-- The app role reads and appends. Marking a file purged is done by
-- scripts/purge-expired-audio.mjs with the admin connection, never by the app.
GRANT SELECT, INSERT ON audio_assets TO khcenter_app;
GRANT SELECT, INSERT ON ai_drafts TO khcenter_app;

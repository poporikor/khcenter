-- Rollback for 017_esignature_integrity.sql
-- Non-destructive to pre-existing 013 guardian_signatures rows; drops session_signatures
-- and restores prior policies/columns on guardian_signatures.

-- 1. Drop session_signatures and its triggers/functions
DROP TRIGGER IF EXISTS session_signatures_audit ON session_signatures;
DROP TRIGGER IF EXISTS session_signatures_no_truncate ON session_signatures;
DROP TRIGGER IF EXISTS session_signatures_append_only ON session_signatures;
DROP TRIGGER IF EXISTS session_signatures_guard ON session_signatures;

DROP TABLE IF EXISTS session_signatures;

REVOKE EXECUTE ON FUNCTION app.audit_session_signature() FROM khcenter_app;
REVOKE EXECUTE ON FUNCTION app.guard_session_signature() FROM khcenter_app;
DROP FUNCTION IF EXISTS app.audit_session_signature();
DROP FUNCTION IF EXISTS app.guard_session_signature();

-- 2. Restore guardian_signatures triggers, policies, and grants
DROP TRIGGER IF EXISTS guardian_signatures_audit ON guardian_signatures;
DROP TRIGGER IF EXISTS guardian_signatures_no_truncate ON guardian_signatures;
DROP TRIGGER IF EXISTS guardian_signatures_append_only ON guardian_signatures;
DROP TRIGGER IF EXISTS guardian_signatures_guard ON guardian_signatures;

REVOKE EXECUTE ON FUNCTION app.audit_guardian_signature() FROM khcenter_app;
REVOKE EXECUTE ON FUNCTION app.guard_guardian_signature() FROM khcenter_app;
REVOKE EXECUTE ON FUNCTION app.reject_signature_change() FROM khcenter_app;
DROP FUNCTION IF EXISTS app.audit_guardian_signature();
DROP FUNCTION IF EXISTS app.guard_guardian_signature();
DROP FUNCTION IF EXISTS app.reject_signature_change();

DROP POLICY IF EXISTS guardian_signatures_select ON guardian_signatures;
CREATE POLICY guardian_signatures_select ON guardian_signatures FOR SELECT
  USING (
    tenant_id = app.current_tenant_id()
    AND app.current_role() IN ('owner', 'manager', 'therapist')
  );

DROP POLICY IF EXISTS guardian_signatures_delete ON guardian_signatures;
CREATE POLICY guardian_signatures_delete ON guardian_signatures FOR DELETE
  USING (tenant_id = app.current_tenant_id() AND app.current_role() = 'owner');

GRANT SELECT, INSERT, UPDATE, DELETE ON guardian_signatures TO khcenter_app;

-- 3. Drop newly added guardian_signatures constraints and columns
ALTER TABLE guardian_signatures
  DROP CONSTRAINT IF EXISTS guardian_signatures_supersedes_fk,
  DROP CONSTRAINT IF EXISTS guardian_signatures_guardian_fk,
  DROP CONSTRAINT IF EXISTS guardian_signatures_signer_user_fk,
  DROP CONSTRAINT IF EXISTS guardian_signatures_user_agent_check,
  DROP CONSTRAINT IF EXISTS guardian_signatures_content_sha256_check,
  DROP CONSTRAINT IF EXISTS guardian_signatures_sha256_check,
  DROP CONSTRAINT IF EXISTS guardian_signatures_data_url_check;

ALTER TABLE guardian_signatures
  DROP COLUMN IF EXISTS supersedes_id,
  DROP COLUMN IF EXISTS content_sha256,
  DROP COLUMN IF EXISTS user_agent,
  DROP COLUMN IF EXISTS signer_is_legal_rep,
  DROP COLUMN IF EXISTS guardian_id,
  DROP COLUMN IF EXISTS signer_role,
  DROP COLUMN IF EXISTS signer_user_id,
  DROP COLUMN IF EXISTS signature_sha256,
  DROP COLUMN IF EXISTS signature_data_url;

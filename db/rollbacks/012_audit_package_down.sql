-- Manual rollback script for 012_audit_package.sql.
-- WARNING: Drops all M2.5 audit package tables, functions, and policies and removes
-- the 012_audit_package.sql entry from schema_migrations. Run only in local/non-prod
-- environments or after taking a full backup.

BEGIN;

DROP POLICY IF EXISTS audit_logs_insert_therapist_audit_pkg ON audit_logs;

DROP TABLE IF EXISTS audit_share_links CASCADE;
DROP TABLE IF EXISTS audit_export_packages CASCADE;
DROP TABLE IF EXISTS audit_checklist_items CASCADE;
DROP TABLE IF EXISTS cashbook_entries CASCADE;
DROP TABLE IF EXISTS retro_payment_cases CASCADE;
DROP TABLE IF EXISTS satisfaction_surveys CASCADE;
DROP TABLE IF EXISTS case_meetings CASCADE;
DROP TABLE IF EXISTS facility_safety_logs CASCADE;
DROP TABLE IF EXISTS staff_hr_documents CASCADE;
DROP TABLE IF EXISTS org_profile CASCADE;
DROP TABLE IF EXISTS audit_guard_rules CASCADE;

DROP FUNCTION IF EXISTS app.seed_audit_checklist_defaults(uuid);
DROP FUNCTION IF EXISTS app.seed_audit_guard_rules_defaults(uuid);
DROP FUNCTION IF EXISTS app.lookup_audit_share_link(text);
DROP FUNCTION IF EXISTS app.guard_audit_export_package();
DROP FUNCTION IF EXISTS app.guard_cashbook_entry();
DROP FUNCTION IF EXISTS app.guard_retro_payment_case();
DROP FUNCTION IF EXISTS app.guard_case_meeting();
DROP FUNCTION IF EXISTS app.is_my_guardian_id(uuid);

DELETE FROM schema_migrations WHERE version = '012_audit_package.sql';

COMMIT;

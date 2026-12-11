-- Manual rollback script for 011_payroll.sql.
-- WARNING: Drops all payroll tables, functions, and policies and removes the
-- 011_payroll.sql entry from schema_migrations. Run only in local/non-prod
-- environments or after taking a full backup.

BEGIN;

DROP POLICY IF EXISTS audit_logs_insert_therapist_payroll ON audit_logs;

DROP TABLE IF EXISTS payroll_disputes CASCADE;
DROP TABLE IF EXISTS payroll_statements CASCADE;
DROP TABLE IF EXISTS payroll_events CASCADE;
DROP TABLE IF EXISTS payroll_periods CASCADE;
DROP TABLE IF EXISTS work_attendance CASCADE;
DROP TABLE IF EXISTS staff_shifts CASCADE;
DROP TABLE IF EXISTS staff_payroll_profiles CASCADE;
DROP TABLE IF EXISTS payroll_policy_versions CASCADE;

DROP FUNCTION IF EXISTS app.seed_payroll_policy_defaults(uuid);
DROP FUNCTION IF EXISTS app.reject_payroll_policy_mutation();
DROP FUNCTION IF EXISTS app.guard_payroll_event();
DROP FUNCTION IF EXISTS app.guard_payroll_period();
DROP FUNCTION IF EXISTS app.can_close_payroll_period(uuid);
DROP FUNCTION IF EXISTS app.is_payroll_period_closed(uuid, date);

DELETE FROM schema_migrations WHERE version = '011_payroll.sql';

COMMIT;

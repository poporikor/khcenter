-- Manual rollback script for 014_saas_gating.sql.
-- WARNING: Drops the M4 SaaS gating tables, functions, and policies and removes
-- the 014_saas_gating.sql entry from schema_migrations. Run only in local/non-prod
-- environments or after taking a full backup.

BEGIN;

DROP TABLE IF EXISTS tenant_subscriptions CASCADE;
DROP TABLE IF EXISTS security_compliance_docs CASCADE;
DROP TABLE IF EXISTS plan_limits CASCADE;

DROP TRIGGER IF EXISTS clients_plan_limit ON clients;
DROP FUNCTION IF EXISTS app.guard_plan_child_limit();
DROP TRIGGER IF EXISTS tenant_members_plan_limit ON tenant_members;
DROP FUNCTION IF EXISTS app.guard_plan_staff_limit();
DROP FUNCTION IF EXISTS app.current_plan_limits();
DROP FUNCTION IF EXISTS app.saas_usage_counts(uuid);
DROP FUNCTION IF EXISTS app.guard_tenant_subscription();
DROP FUNCTION IF EXISTS app.guard_security_doc();

DELETE FROM schema_migrations WHERE version = '014_saas_gating.sql';

COMMIT;

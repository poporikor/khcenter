-- Manual rollback script for 013_intelligence.sql.
-- WARNING: Drops the M3 intelligence tables, functions, and policies and removes
-- the 013_intelligence.sql entry from schema_migrations. Run only in local/non-prod
-- environments or after taking a full backup.

BEGIN;

DROP TABLE IF EXISTS guardian_signatures CASCADE;
DROP TABLE IF EXISTS play_missions CASCADE;
DROP TABLE IF EXISTS report_documents CASCADE;

DROP FUNCTION IF EXISTS app.guard_report_document();
DROP FUNCTION IF EXISTS app.guard_play_mission();

ALTER TABLE ai_drafts DROP CONSTRAINT IF EXISTS ai_drafts_kind_check;
ALTER TABLE ai_drafts ADD CONSTRAINT ai_drafts_kind_check CHECK (kind = 'note');

DELETE FROM schema_migrations WHERE version = '013_intelligence.sql';

COMMIT;

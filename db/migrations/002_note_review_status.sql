-- Keep the enum extension isolated: a newly added enum value cannot be used
-- in the same transaction that adds it.
ALTER TYPE note_status ADD VALUE IF NOT EXISTS 'review' BEFORE 'approved';

-- Rollback for 018_form11_print_fields.sql
-- Removes optional staff.birth_date column and its range check constraint.

ALTER TABLE public.staff
  DROP CONSTRAINT IF EXISTS staff_birth_date_range_check;

ALTER TABLE public.staff
  DROP COLUMN IF EXISTS birth_date;

-- PROPOSAL ONLY: Structured classwork and homework in the class-level diary.
-- Do not apply until the deployed diary schema, unique constraints, RLS policies,
-- column grants, and diary editor/readers have been reviewed together.
--
-- This preserves the current class/date grain. Section-specific diaries and
-- attachment storage are intentionally excluded: they require a separate
-- granularity decision and an explicit parent-safe storage policy.

BEGIN;

DO $preflight$
BEGIN
  IF to_regclass('public.daily_diaries') IS NULL
     OR to_regclass('public.subjects') IS NULL THEN
    RAISE EXCEPTION 'The daily diary and subject tables are required.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_attribute AS attribute
    WHERE attribute.attrelid = 'public.daily_diaries'::regclass
      AND attribute.attname IN (
        'subject_id',
        'classwork_text',
        'homework_text'
      )
      AND NOT attribute.attisdropped
  ) THEN
    RAISE EXCEPTION
      'One or more proposed diary columns already exist; inspect the deployed schema first.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_attribute AS attribute
    WHERE attribute.attrelid = 'public.daily_diaries'::regclass
      AND attribute.attname = 'id'
      AND NOT attribute.attisdropped
  ) OR NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_attribute AS attribute
    WHERE attribute.attrelid = 'public.daily_diaries'::regclass
      AND attribute.attname = 'class_id'
      AND NOT attribute.attisdropped
  ) THEN
    RAISE EXCEPTION
      'The expected class-level daily diary schema differs; inspect it before proceeding.';
  END IF;
END;
$preflight$;

ALTER TABLE public.daily_diaries
  ADD COLUMN subject_id UUID
    REFERENCES public.subjects(id) ON DELETE SET NULL,
  ADD COLUMN classwork_text TEXT,
  ADD COLUMN homework_text TEXT;

COMMENT ON COLUMN public.daily_diaries.subject_id IS
  'Optional subject context for this class-level diary entry.';
COMMENT ON COLUMN public.daily_diaries.classwork_text IS
  'Optional classwork detail; existing diary_text content is preserved.';
COMMENT ON COLUMN public.daily_diaries.homework_text IS
  'Optional homework detail; existing diary_text content is preserved.';

COMMIT;

ALTER TABLE public.admission_applications
  ADD COLUMN IF NOT EXISTS cnic_number TEXT,
  ADD COLUMN IF NOT EXISTS whatsapp_number TEXT,
  ADD COLUMN IF NOT EXISTS address TEXT;

ALTER TABLE public.admission_applications
  ALTER COLUMN applying_class_id DROP NOT NULL,
  ALTER COLUMN gender DROP NOT NULL,
  ALTER COLUMN application_number DROP DEFAULT,
  ALTER COLUMN status SET DEFAULT 'enquiry';

DO $$
DECLARE
  status_constraint RECORD;
  student_id_attnum SMALLINT;
  foreign_key RECORD;
BEGIN
  SELECT attnum
  INTO student_id_attnum
  FROM pg_attribute
  WHERE attrelid = 'public.admission_applications'::regclass
    AND attname = 'student_id'
    AND NOT attisdropped;

  IF student_id_attnum IS NOT NULL THEN
    FOR foreign_key IN
      SELECT conname
      FROM pg_constraint
      WHERE conrelid = 'public.admission_applications'::regclass
        AND contype = 'f'
        AND confrelid = 'public.students'::regclass
        AND student_id_attnum = ANY (conkey)
    LOOP
      EXECUTE format(
        'ALTER TABLE public.admission_applications DROP CONSTRAINT %I',
        foreign_key.conname
      );
    END LOOP;
  END IF;

  FOR status_constraint IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.admission_applications'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ~* '\mstatus\M'
  LOOP
    EXECUTE format(
      'ALTER TABLE public.admission_applications DROP CONSTRAINT %I',
      status_constraint.conname
    );
  END LOOP;

  IF EXISTS (
    SELECT 1
    FROM public.admission_applications
    WHERE status IS NOT NULL
      AND lower(trim(status::TEXT)) NOT IN (
        'enquiry',
        'approved',
        'admitted',
        'reject',
        'rejected'
      )
  ) THEN
    RAISE EXCEPTION
      'Admission status migration found an unmapped legacy status; map it explicitly before retrying.';
  END IF;

  UPDATE public.admission_applications
  SET status = CASE lower(trim(status::TEXT))
    WHEN 'enquiry' THEN 'enquiry'
    WHEN 'approved' THEN 'approved'
    WHEN 'admitted' THEN 'admitted'
    WHEN 'reject' THEN 'reject'
    WHEN 'rejected' THEN 'reject'
    ELSE 'enquiry'
  END;

  ALTER TABLE public.admission_applications
    ADD CONSTRAINT admission_applications_status_check
    CHECK (status IN ('enquiry', 'approved', 'admitted', 'reject'));
END;
$$;

CREATE SEQUENCE IF NOT EXISTS public.admission_application_number_seq
  START WITH 99
  INCREMENT BY 1
  NO CYCLE;

DO $$
DECLARE
  highest_existing_number BIGINT;
  current_sequence_value BIGINT;
BEGIN
  SELECT COALESCE(
    MAX(substring(application_number FROM '^TCSS-ADM-([0-9]+)$')::BIGINT),
    99
  )
  INTO highest_existing_number
  FROM public.admission_applications
  WHERE application_number ~ '^TCSS-ADM-[0-9]+$';

  SELECT last_value
  INTO current_sequence_value
  FROM public.admission_application_number_seq;

  PERFORM setval(
    'public.admission_application_number_seq',
    GREATEST(highest_existing_number, current_sequence_value, 99),
    TRUE
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.set_admission_application_number()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  NEW.application_number :=
    'TCSS-ADM-' || nextval('public.admission_application_number_seq'::regclass);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_set_admission_application_number
  ON public.admission_applications;

CREATE TRIGGER trg_set_admission_application_number
BEFORE INSERT ON public.admission_applications
FOR EACH ROW
EXECUTE FUNCTION public.set_admission_application_number();

NOTIFY pgrst, 'reload schema';

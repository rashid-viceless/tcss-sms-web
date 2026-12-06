CREATE TABLE public.student_enrollment_roll_counters (
  academic_session_id uuid PRIMARY KEY
    REFERENCES public.academic_sessions(id) ON DELETE CASCADE,
  last_number bigint NOT NULL DEFAULT 999
    CONSTRAINT student_enrollment_roll_counters_last_number_check
    CHECK (last_number >= 999)
);

ALTER TABLE public.student_enrollment_roll_counters ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.student_enrollment_roll_counters
  FROM PUBLIC, anon, authenticated;

INSERT INTO public.student_enrollment_roll_counters AS existing_counter (
  academic_session_id,
  last_number
)
SELECT
  enrollment.academic_session_id,
  GREATEST(
    999,
    MAX(
      CASE
        WHEN enrollment.roll_number ~ '^(?:[Rr]-?)?[0-9]+$' THEN
          regexp_replace(enrollment.roll_number, '^[Rr]-?', '', 'g')::bigint
        ELSE NULL
      END
    )
  )
FROM public.student_enrollments AS enrollment
WHERE enrollment.roll_number ~ '^(?:[Rr]-?)?[0-9]+$'
GROUP BY enrollment.academic_session_id
ON CONFLICT (academic_session_id) DO UPDATE
SET last_number = GREATEST(
  existing_counter.last_number,
  EXCLUDED.last_number
);

DO $migration$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.student_enrollments'::regclass
      AND conname = 'student_enrollments_session_roll_number_key'
  ) THEN
    ALTER TABLE public.student_enrollments
      ADD CONSTRAINT student_enrollments_session_roll_number_key
      UNIQUE (academic_session_id, roll_number);
  END IF;
END;
$migration$;

CREATE OR REPLACE FUNCTION public.assign_student_enrollment_roll_number()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_roll_number bigint;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.academic_session_id IS DISTINCT FROM OLD.academic_session_id THEN
      RAISE EXCEPTION
        'An enrollment academic session cannot be changed; create an enrollment for the new session.'
        USING ERRCODE = '23514';
    END IF;

    NEW.roll_number := OLD.roll_number;
    RETURN NEW;
  END IF;

  INSERT INTO public.student_enrollment_roll_counters AS existing_counter (
    academic_session_id,
    last_number
  )
  VALUES (NEW.academic_session_id, 1000)
  ON CONFLICT (academic_session_id) DO UPDATE
  SET last_number = existing_counter.last_number + 1
  RETURNING last_number INTO v_roll_number;

  NEW.roll_number := 'R-' || v_roll_number::text;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.assign_student_enrollment_roll_number()
  FROM PUBLIC, anon, authenticated;

CREATE TRIGGER student_enrollments_assign_roll_number
BEFORE INSERT OR UPDATE OF academic_session_id, roll_number
ON public.student_enrollments
FOR EACH ROW
EXECUTE FUNCTION public.assign_student_enrollment_roll_number();

CREATE OR REPLACE FUNCTION public.preview_next_student_enrollment_roll_number(
  p_academic_session_id uuid
)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_last_number bigint;
BEGIN
  IF auth.uid() IS NULL
     OR public.has_permission('students', 'view') IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION 'You do not have permission to view student roll numbers.'
      USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.academic_sessions
    WHERE id = p_academic_session_id
  ) THEN
    RETURN NULL;
  END IF;

  SELECT last_number
  INTO v_last_number
  FROM public.student_enrollment_roll_counters
  WHERE academic_session_id = p_academic_session_id;

  RETURN 'R-' || COALESCE(v_last_number + 1, 1000)::text;
END;
$function$;

REVOKE ALL ON FUNCTION public.preview_next_student_enrollment_roll_number(uuid)
  FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.preview_next_student_enrollment_roll_number(uuid)
  TO authenticated;

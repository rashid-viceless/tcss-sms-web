BEGIN;

CREATE TABLE public.result_grading_policies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  academic_session_id uuid NOT NULL
    REFERENCES public.academic_sessions(id) ON DELETE RESTRICT,
  policy_name text NOT NULL CHECK (length(btrim(policy_name)) BETWEEN 1 AND 120),
  created_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT result_grading_policies_one_per_session UNIQUE (academic_session_id)
);

CREATE TABLE public.result_grade_bands (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  grading_policy_id uuid NOT NULL
    REFERENCES public.result_grading_policies(id) ON DELETE CASCADE,
  grade_label text NOT NULL CHECK (length(btrim(grade_label)) BETWEEN 1 AND 40),
  min_percentage numeric(5,2) NOT NULL CHECK (min_percentage BETWEEN 0 AND 100),
  max_percentage numeric(5,2) NOT NULL CHECK (max_percentage BETWEEN 0 AND 100),
  is_passing boolean NOT NULL,
  sort_order integer NOT NULL CHECK (sort_order > 0),
  CONSTRAINT result_grade_bands_range_valid CHECK (min_percentage <= max_percentage),
  CONSTRAINT result_grade_bands_label_unique UNIQUE (grading_policy_id, grade_label),
  CONSTRAINT result_grade_bands_order_unique UNIQUE (grading_policy_id, sort_order)
);

CREATE INDEX result_grade_bands_policy_range_idx
  ON public.result_grade_bands (grading_policy_id, min_percentage, max_percentage);

CREATE FUNCTION public.prevent_result_grade_band_overlap()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(
    hashtextextended(NEW.grading_policy_id::text, 0)
  );

  IF EXISTS (
    SELECT 1
    FROM public.result_grade_bands AS band
    WHERE band.grading_policy_id = NEW.grading_policy_id
      AND band.id IS DISTINCT FROM NEW.id
      AND NEW.min_percentage <= band.max_percentage
      AND band.min_percentage <= NEW.max_percentage
  ) THEN
    RAISE EXCEPTION 'Grade bands for a policy must not overlap.'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER result_grade_bands_no_overlap
  BEFORE INSERT OR UPDATE ON public.result_grade_bands
  FOR EACH ROW EXECUTE FUNCTION public.prevent_result_grade_band_overlap();

ALTER TABLE public.result_grading_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.result_grade_bands ENABLE ROW LEVEL SECURITY;

CREATE POLICY result_grading_policies_manager_all
  ON public.result_grading_policies
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.user_profiles AS profile
      JOIN public.user_roles AS assignment ON assignment.user_id = profile.id
      JOIN public.roles AS role ON role.id = assignment.role_id
      WHERE profile.id = (SELECT auth.uid())
        AND profile.is_active IS TRUE
        AND role.role_code IN ('SUPER_ADMIN', 'PRINCIPAL')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.user_profiles AS profile
      JOIN public.user_roles AS assignment ON assignment.user_id = profile.id
      JOIN public.roles AS role ON role.id = assignment.role_id
      WHERE profile.id = (SELECT auth.uid())
        AND profile.is_active IS TRUE
        AND role.role_code IN ('SUPER_ADMIN', 'PRINCIPAL')
    )
  );

CREATE POLICY result_grade_bands_manager_all
  ON public.result_grade_bands
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.user_profiles AS profile
      JOIN public.user_roles AS assignment ON assignment.user_id = profile.id
      JOIN public.roles AS role ON role.id = assignment.role_id
      WHERE profile.id = (SELECT auth.uid())
        AND profile.is_active IS TRUE
        AND role.role_code IN ('SUPER_ADMIN', 'PRINCIPAL')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.user_profiles AS profile
      JOIN public.user_roles AS assignment ON assignment.user_id = profile.id
      JOIN public.roles AS role ON role.id = assignment.role_id
      WHERE profile.id = (SELECT auth.uid())
        AND profile.is_active IS TRUE
        AND role.role_code IN ('SUPER_ADMIN', 'PRINCIPAL')
    )
  );

REVOKE ALL ON public.result_grading_policies, public.result_grade_bands
  FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE
  ON public.result_grading_policies, public.result_grade_bands
  TO authenticated;

CREATE TABLE public.exam_result_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_result_id uuid NOT NULL
    REFERENCES public.exam_results(id) ON DELETE RESTRICT,
  operation text NOT NULL CHECK (operation IN ('INSERT', 'UPDATE')),
  previous_obtained_marks numeric,
  new_obtained_marks numeric,
  previous_is_absent boolean,
  new_is_absent boolean NOT NULL,
  previous_remarks text,
  new_remarks text,
  changed_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  changed_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX exam_result_history_result_changed_idx
  ON public.exam_result_history (exam_result_id, changed_at DESC);

ALTER TABLE public.exam_result_history ENABLE ROW LEVEL SECURITY;

CREATE POLICY exam_result_history_manager_read
  ON public.exam_result_history
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.user_profiles AS profile
      JOIN public.user_roles AS assignment ON assignment.user_id = profile.id
      JOIN public.roles AS role ON role.id = assignment.role_id
      WHERE profile.id = (SELECT auth.uid())
        AND profile.is_active IS TRUE
        AND role.role_code IN ('SUPER_ADMIN', 'PRINCIPAL')
    )
  );

REVOKE ALL ON public.exam_result_history FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.exam_result_history TO authenticated;

CREATE FUNCTION public.capture_exam_result_history()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  INSERT INTO public.exam_result_history (
    exam_result_id,
    operation,
    previous_obtained_marks,
    new_obtained_marks,
    previous_is_absent,
    new_is_absent,
    previous_remarks,
    new_remarks,
    changed_by
  ) VALUES (
    NEW.id,
    TG_OP,
    CASE WHEN TG_OP = 'UPDATE' THEN OLD.obtained_marks ELSE NULL END,
    NEW.obtained_marks,
    CASE WHEN TG_OP = 'UPDATE' THEN OLD.is_absent ELSE NULL END,
    NEW.is_absent,
    CASE WHEN TG_OP = 'UPDATE' THEN OLD.remarks ELSE NULL END,
    NEW.remarks,
    COALESCE((SELECT auth.uid()), NEW.entered_by)
  );
  RETURN NEW;
END;
$$;

CREATE TRIGGER exam_results_capture_history
  AFTER INSERT OR UPDATE ON public.exam_results
  FOR EACH ROW EXECUTE FUNCTION public.capture_exam_result_history();

COMMIT;

-- PROPOSAL ONLY: Explicit, auditable examination-result publication.
-- Do not apply until the deployed schema and existing result-read RLS
-- policies/grants have been reviewed and this workflow is approved.
--
-- Results are published only by an explicit authenticated RPC call from an
-- active SUPER_ADMIN, PRINCIPAL, or DIRECTOR. Exam completion and result_date
-- are not publication signals. Publication records are immutable.

BEGIN;

DO $preflight$
DECLARE
  v_relation TEXT;
  v_column TEXT;
BEGIN
  IF to_regclass('public.examinations') IS NULL
     OR to_regclass('public.student_enrollments') IS NULL
     OR to_regclass('public.parents') IS NULL
     OR to_regclass('public.student_guardians') IS NULL
     OR to_regclass('public.user_profiles') IS NULL THEN
    RAISE EXCEPTION 'A required examination or parent relationship table is missing.';
  END IF;

  IF to_regprocedure('public.has_role(text)') IS NULL THEN
    RAISE EXCEPTION 'The existing public.has_role(text) authorization helper is required.';
  END IF;

  IF to_regclass('public.exam_result_publications') IS NOT NULL
     OR to_regprocedure('public.parent_can_view_exam_result_publication(uuid)') IS NOT NULL
     OR to_regprocedure('public.publish_exam_results(uuid)') IS NOT NULL THEN
    RAISE EXCEPTION 'A proposed publication object already exists; inspect it first.';
  END IF;

  FOR v_relation, v_column IN
    SELECT *
    FROM (VALUES
      ('examinations', 'id'),
      ('examinations', 'academic_session_id'),
      ('examinations', 'class_id'),
      ('examinations', 'section_id'),
      ('student_enrollments', 'student_id'),
      ('student_enrollments', 'academic_session_id'),
      ('student_enrollments', 'class_id'),
      ('student_enrollments', 'section_id'),
      ('student_enrollments', 'enrollment_status'),
      ('parents', 'id'),
      ('parents', 'user_id'),
      ('student_guardians', 'parent_id'),
      ('student_guardians', 'student_id'),
      ('user_profiles', 'id'),
      ('user_profiles', 'is_active')
    ) AS required_columns(table_name, column_name)
  LOOP
    IF NOT EXISTS (
      SELECT 1
      FROM pg_catalog.pg_attribute AS attribute
      WHERE attribute.attrelid =
        pg_catalog.format('public.%I', v_relation)::regclass
        AND attribute.attname = v_column
        AND NOT attribute.attisdropped
    ) THEN
      RAISE EXCEPTION 'Required column public.%.% is missing.',
        v_relation,
        v_column;
    END IF;
  END LOOP;

  IF to_regrole('postgres') IS NULL
     OR (
       CURRENT_USER <> 'postgres'
       AND NOT pg_catalog.pg_has_role(CURRENT_USER, 'postgres', 'MEMBER')
     ) THEN
    RAISE EXCEPTION 'The migration role cannot assign the proposed function owner.';
  END IF;
END;
$preflight$;

CREATE TABLE public.exam_result_publications (
  examination_id UUID PRIMARY KEY
    REFERENCES public.examinations(id) ON DELETE RESTRICT,
  published_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  published_by UUID NOT NULL
    REFERENCES public.user_profiles(id) ON DELETE RESTRICT
);

ALTER TABLE public.exam_result_publications ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION public.parent_can_view_exam_result_publication(
  p_examination_id UUID
)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT
    (SELECT auth.uid()) IS NOT NULL
    AND COALESCE(public.has_role('PARENT'), FALSE)
    AND EXISTS (
      SELECT 1
      FROM public.user_profiles AS profile
      WHERE profile.id = (SELECT auth.uid())
        AND profile.is_active IS TRUE
    )
    AND (
      SELECT pg_catalog.count(*)
      FROM public.parents AS parent
      WHERE parent.user_id = (SELECT auth.uid())
    ) = 1
    AND EXISTS (
      SELECT 1
      FROM public.parents AS parent
      JOIN public.student_guardians AS guardian
        ON guardian.parent_id = parent.id
      JOIN public.student_enrollments AS enrollment
        ON enrollment.student_id = guardian.student_id
      JOIN public.examinations AS examination
        ON examination.id = p_examination_id
       AND examination.academic_session_id = enrollment.academic_session_id
       AND examination.class_id = enrollment.class_id
       AND (
         examination.section_id IS NULL
         OR enrollment.section_id = examination.section_id
       )
      WHERE parent.user_id = (SELECT auth.uid())
        AND enrollment.enrollment_status IN ('enrolled', 'promoted')
    );
$function$;

ALTER FUNCTION public.parent_can_view_exam_result_publication(UUID)
  OWNER TO postgres;

REVOKE ALL ON FUNCTION
  public.parent_can_view_exam_result_publication(UUID)
  FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
  public.parent_can_view_exam_result_publication(UUID)
  TO authenticated;

CREATE POLICY exam_result_publications_parent_select
  ON public.exam_result_publications
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (
    public.parent_can_view_exam_result_publication(examination_id)
  );

CREATE POLICY exam_result_publications_authorized_admin_select
  ON public.exam_result_publications
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.user_profiles AS profile
      WHERE profile.id = (SELECT auth.uid())
        AND profile.is_active IS TRUE
    )
    AND (
      public.has_role('SUPER_ADMIN')
      OR public.has_role('PRINCIPAL')
      OR public.has_role('DIRECTOR')
    )
  );

REVOKE ALL ON TABLE public.exam_result_publications
  FROM PUBLIC, anon, authenticated;

GRANT SELECT ON TABLE public.exam_result_publications
  TO authenticated;

CREATE FUNCTION public.publish_exam_results(p_examination_id UUID)
RETURNS TIMESTAMPTZ
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user_id UUID := (SELECT auth.uid());
  v_published_at TIMESTAMPTZ;
BEGIN
  IF v_user_id IS NULL
     OR NOT EXISTS (
       SELECT 1
       FROM public.user_profiles AS profile
       WHERE profile.id = v_user_id
         AND profile.is_active IS TRUE
     )
     OR NOT (
       COALESCE(public.has_role('SUPER_ADMIN'), FALSE)
       OR COALESCE(public.has_role('PRINCIPAL'), FALSE)
       OR COALESCE(public.has_role('DIRECTOR'), FALSE)
     ) THEN
    RAISE EXCEPTION 'Only an active SUPER_ADMIN, PRINCIPAL, or DIRECTOR may publish results.'
      USING ERRCODE = '42501';
  END IF;

  PERFORM 1
  FROM public.examinations AS examination
  WHERE examination.id = p_examination_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'The examination is unavailable.'
      USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.exam_result_publications (
    examination_id,
    published_by
  )
  VALUES (
    p_examination_id,
    v_user_id
  )
  ON CONFLICT (examination_id) DO NOTHING;

  SELECT publication.published_at
  INTO v_published_at
  FROM public.exam_result_publications AS publication
  WHERE publication.examination_id = p_examination_id;

  RETURN v_published_at;
END;
$function$;

ALTER FUNCTION public.publish_exam_results(UUID)
  OWNER TO postgres;

REVOKE ALL ON FUNCTION
  public.publish_exam_results(UUID)
  FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
  public.publish_exam_results(UUID)
  TO authenticated;

DO $postflight$
DECLARE
  v_parent_function OID :=
    'public.parent_can_view_exam_result_publication(uuid)'::regprocedure;
  v_publish_function OID :=
    'public.publish_exam_results(uuid)'::regprocedure;
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_class AS relation
    WHERE relation.oid = 'public.exam_result_publications'::regclass
      AND relation.relrowsecurity IS TRUE
  ) THEN
    RAISE EXCEPTION 'RLS must be enabled on public.exam_result_publications.';
  END IF;

  IF NOT has_table_privilege(
    'authenticated', 'public.exam_result_publications', 'SELECT'
  ) OR has_table_privilege(
    'authenticated', 'public.exam_result_publications', 'INSERT'
  ) OR has_table_privilege(
    'authenticated', 'public.exam_result_publications', 'UPDATE'
  ) OR has_table_privilege(
    'authenticated', 'public.exam_result_publications', 'DELETE'
  ) OR has_table_privilege(
    'anon', 'public.exam_result_publications', 'SELECT'
  ) THEN
    RAISE EXCEPTION 'Publication table grants failed postflight.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_proc AS function_definition
    WHERE function_definition.oid = v_parent_function
      AND function_definition.prosecdef IS TRUE
      AND function_definition.proowner = 'postgres'::regrole
      AND function_definition.proconfig @> ARRAY['search_path=""']
  ) OR NOT has_function_privilege(
    'authenticated', v_parent_function, 'EXECUTE'
  ) OR has_function_privilege(
    'anon', v_parent_function, 'EXECUTE'
  ) OR NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_proc AS function_definition
    WHERE function_definition.oid = v_publish_function
      AND function_definition.prosecdef IS TRUE
      AND function_definition.proowner = 'postgres'::regrole
      AND function_definition.proconfig @> ARRAY['search_path=""']
  ) OR NOT has_function_privilege(
    'authenticated', v_publish_function, 'EXECUTE'
  ) OR has_function_privilege(
    'anon', v_publish_function, 'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'Publication function ownership, search_path, or grants failed postflight.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_proc AS function_definition
    CROSS JOIN LATERAL pg_catalog.aclexplode(function_definition.proacl) AS privilege
    WHERE function_definition.oid IN (v_parent_function, v_publish_function)
      AND privilege.grantee = 0
      AND privilege.privilege_type = 'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'PUBLIC must not retain execution rights on publication functions.';
  END IF;
END;
$postflight$;

COMMIT;

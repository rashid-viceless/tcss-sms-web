-- PROPOSAL ONLY: Parent read access to linked-child homework submissions.
-- Do not apply until deployed policies, grants, and schema are verified.

BEGIN;

DO $preflight$
DECLARE
  v_relation TEXT;
  v_column TEXT;
BEGIN
  IF to_regclass('public.homework_submissions') IS NULL
     OR to_regclass('public.homework_assignments') IS NULL
     OR to_regclass('public.student_enrollments') IS NULL
     OR to_regclass('public.parents') IS NULL
     OR to_regclass('public.student_guardians') IS NULL
     OR to_regclass('public.user_profiles') IS NULL THEN
    RAISE EXCEPTION 'A required homework or parent relationship table is missing.';
  END IF;

  IF to_regprocedure('public.has_role(text)') IS NULL THEN
    RAISE EXCEPTION 'The existing public.has_role(text) authorization helper is required.';
  END IF;

  IF to_regprocedure(
       'public.homework_parent_can_read_submission(uuid,uuid)'
     ) IS NOT NULL THEN
    RAISE EXCEPTION 'The proposed parent-read helper already exists; inspect it first.';
  END IF;

  FOR v_relation, v_column IN
    SELECT *
    FROM (VALUES
      ('homework_submissions', 'student_id'),
      ('homework_submissions', 'assignment_id'),
      ('homework_submissions', 'id'),
      ('homework_submissions', 'status'),
      ('homework_submissions', 'submitted_at'),
      ('homework_submissions', 'marks_obtained'),
      ('homework_submissions', 'teacher_remarks'),
      ('homework_assignments', 'id'),
      ('homework_assignments', 'academic_session_id'),
      ('homework_assignments', 'class_id'),
      ('homework_assignments', 'section_id'),
      ('homework_assignments', 'status'),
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

  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_class AS relation
    WHERE relation.oid = 'public.homework_submissions'::regclass
      AND relation.relrowsecurity IS TRUE
  ) THEN
    RAISE EXCEPTION 'RLS must remain enabled on public.homework_submissions.';
  END IF;

  IF has_table_privilege(
    'authenticated',
    'public.homework_submissions',
    'SELECT'
  ) THEN
    RAISE EXCEPTION
      'Authenticated already has table-wide SELECT on homework_submissions; review its ACL and use a restricted parent projection before proceeding.';
  END IF;

  FOR v_column IN
    SELECT attribute.attname::TEXT
    FROM pg_catalog.pg_attribute AS attribute
    WHERE attribute.attrelid = 'public.homework_submissions'::regclass
      AND attribute.attnum > 0
      AND NOT attribute.attisdropped
      AND attribute.attname NOT IN (
        'id',
        'assignment_id',
        'status',
        'submitted_at',
        'marks_obtained',
        'teacher_remarks'
      )
  LOOP
    IF has_column_privilege(
      'authenticated',
      'public.homework_submissions',
      v_column,
      'SELECT'
    ) THEN
      RAISE EXCEPTION
        'Authenticated already has SELECT on private homework_submissions column %; review its ACL and use a restricted parent projection before proceeding.',
        v_column;
    END IF;
  END LOOP;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_policies AS policy
    WHERE policy.schemaname = 'public'
      AND policy.tablename = 'homework_submissions'
      AND policy.policyname = 'homework_submission_select_guard'
      AND policy.permissive = 'RESTRICTIVE'
      AND policy.cmd = 'SELECT'
      AND policy.roles @> ARRAY['authenticated'::name]
      AND policy.qual ILIKE '%homework_is_admin%'
      AND policy.qual ILIKE '%homework_student_owns%'
      AND policy.qual ILIKE '%homework_student_can_access%'
      AND policy.qual ILIKE '%homework_teacher_can_manage%'
  ) THEN
    RAISE EXCEPTION
      'The expected restrictive submission SELECT policy differs; inspect it before proceeding.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_policies AS policy
    WHERE policy.schemaname = 'public'
      AND policy.tablename = 'homework_submissions'
      AND policy.policyname = 'homework_submission_parent_select'
  ) THEN
    RAISE EXCEPTION 'The proposed parent SELECT policy already exists; inspect it first.';
  END IF;
END;
$preflight$;

CREATE FUNCTION public.homework_parent_can_read_submission(
  p_student_id UUID,
  p_assignment_id UUID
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
      JOIN public.homework_assignments AS assignment
        ON assignment.id = p_assignment_id
      JOIN public.student_enrollments AS enrollment
        ON enrollment.student_id = p_student_id
       AND enrollment.academic_session_id = assignment.academic_session_id
       AND enrollment.class_id = assignment.class_id
       AND (
         assignment.section_id IS NULL
         OR enrollment.section_id = assignment.section_id
       )
      WHERE parent.user_id = (SELECT auth.uid())
        AND guardian.student_id = p_student_id
        AND assignment.status = 'published'
        AND enrollment.enrollment_status = 'enrolled'
    );
$function$;

ALTER FUNCTION public.homework_parent_can_read_submission(UUID, UUID)
  OWNER TO postgres;

REVOKE ALL ON FUNCTION
  public.homework_parent_can_read_submission(UUID, UUID)
  FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
  public.homework_parent_can_read_submission(UUID, UUID)
  TO authenticated;

ALTER POLICY homework_submission_select_guard
  ON public.homework_submissions
  USING (
    public.homework_is_admin()
    OR (
      public.homework_student_owns(student_id)
      AND public.homework_student_can_access(assignment_id)
    )
    OR public.homework_teacher_can_manage(assignment_id)
    OR public.homework_parent_can_read_submission(student_id, assignment_id)
  );

CREATE POLICY homework_submission_parent_select
  ON public.homework_submissions
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (
    public.homework_parent_can_read_submission(student_id, assignment_id)
  );

GRANT SELECT (
  id,
  assignment_id,
  status,
  submitted_at,
  marks_obtained,
  teacher_remarks
)
ON public.homework_submissions
TO authenticated;

DO $postflight$
DECLARE
  v_function_oid OID :=
    'public.homework_parent_can_read_submission(uuid,uuid)'::regprocedure;
BEGIN
  IF has_table_privilege(
    'authenticated',
    'public.homework_submissions',
    'SELECT'
  ) OR EXISTS (
    SELECT 1
    FROM pg_catalog.pg_attribute AS attribute
    WHERE attribute.attrelid = 'public.homework_submissions'::regclass
      AND attribute.attnum > 0
      AND NOT attribute.attisdropped
      AND attribute.attname NOT IN (
        'id',
        'assignment_id',
        'status',
        'submitted_at',
        'marks_obtained',
        'teacher_remarks'
      )
      AND has_column_privilege(
        'authenticated',
        'public.homework_submissions',
        attribute.attname,
        'SELECT'
      )
  ) THEN
    RAISE EXCEPTION
      'Authenticated can read private homework_submissions columns; inspect the effective ACL before allowing parent access.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_proc AS function_definition
    WHERE function_definition.oid = v_function_oid
      AND function_definition.prosecdef IS TRUE
      AND function_definition.proowner = 'postgres'::regrole
      AND function_definition.proconfig @> ARRAY['search_path=""']
  ) OR NOT has_function_privilege(
    'authenticated', v_function_oid, 'EXECUTE'
  ) OR has_function_privilege(
    'anon', v_function_oid, 'EXECUTE'
  ) OR EXISTS (
    SELECT 1
    FROM pg_catalog.aclexplode(
      (SELECT function_definition.proacl
       FROM pg_catalog.pg_proc AS function_definition
       WHERE function_definition.oid = v_function_oid)
    ) AS privilege
    WHERE privilege.grantee = 0
      AND privilege.privilege_type = 'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'Parent-read helper ownership, search_path, or grants failed postflight.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_policies AS policy
    WHERE policy.schemaname = 'public'
      AND policy.tablename = 'homework_submissions'
      AND policy.policyname = 'homework_submission_parent_select'
      AND policy.permissive = 'PERMISSIVE'
      AND policy.cmd = 'SELECT'
      AND policy.qual ILIKE '%homework_parent_can_read_submission%'
  ) OR NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_policies AS policy
    WHERE policy.schemaname = 'public'
      AND policy.tablename = 'homework_submissions'
      AND policy.policyname = 'homework_submission_select_guard'
      AND policy.permissive = 'RESTRICTIVE'
      AND policy.cmd = 'SELECT'
      AND policy.qual ILIKE '%homework_parent_can_read_submission%'
  ) THEN
    RAISE EXCEPTION 'Parent read policies failed postflight.';
  END IF;
END;
$postflight$;

COMMIT;

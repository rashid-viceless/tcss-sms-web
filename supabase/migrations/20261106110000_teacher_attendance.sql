DO $$
DECLARE
  v_staff_id_attnum smallint;
  v_required record;
BEGIN
  IF to_regclass('public.staff') IS NULL
     OR to_regclass('public.user_roles') IS NULL
     OR to_regclass('public.roles') IS NULL
     OR to_regclass('public.user_profiles') IS NULL THEN
    RAISE EXCEPTION 'Teacher attendance requires public.staff, public.user_profiles, public.user_roles, and public.roles.';
  END IF;

  IF to_regprocedure('public.is_super_admin()') IS NULL THEN
    RAISE EXCEPTION 'Teacher attendance requires the existing public.is_super_admin() helper.';
  END IF;

  FOR v_required IN
    SELECT *
    FROM (VALUES
      ('staff', 'id'),
      ('staff', 'user_id'),
      ('staff', 'employee_number'),
      ('staff', 'first_name'),
      ('staff', 'last_name'),
      ('staff', 'employment_status'),
      ('user_profiles', 'id'),
      ('user_profiles', 'is_active'),
      ('user_roles', 'user_id'),
      ('user_roles', 'role_id'),
      ('roles', 'id'),
      ('roles', 'role_code')
    ) AS required_columns(table_name, column_name)
  LOOP
    IF NOT EXISTS (
      SELECT 1
      FROM pg_attribute
      WHERE attrelid = format('public.%I', v_required.table_name)::regclass
        AND attname = v_required.column_name
        AND NOT attisdropped
    ) THEN
      RAISE EXCEPTION 'Teacher attendance requires public.%.%.',
        v_required.table_name, v_required.column_name;
    END IF;
  END LOOP;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_attribute
    WHERE attrelid = 'public.staff'::regclass
      AND attname = 'id'
      AND atttypid = 'uuid'::regtype
      AND NOT attisdropped
  ) THEN
    RAISE EXCEPTION 'Teacher attendance requires public.staff.id to be a UUID.';
  END IF;

  SELECT attnum
  INTO v_staff_id_attnum
  FROM pg_attribute
  WHERE attrelid = 'public.staff'::regclass
    AND attname = 'id'
    AND NOT attisdropped;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_index
    WHERE indrelid = 'public.staff'::regclass
      AND indisunique
      AND indpred IS NULL
      AND indnkeyatts = 1
      AND indkey[0] = v_staff_id_attnum
  ) THEN
    RAISE EXCEPTION 'Teacher attendance requires public.staff.id to have a primary-key or unique constraint.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM (VALUES
      ('staff', 'id'),
      ('staff', 'user_id'),
      ('user_profiles', 'id'),
      ('user_roles', 'user_id'),
      ('user_roles', 'role_id'),
      ('roles', 'id')
    ) AS uuid_columns(table_name, column_name)
    WHERE NOT EXISTS (
      SELECT 1
      FROM pg_attribute
      WHERE attrelid = format('public.%I', uuid_columns.table_name)::regclass
        AND attname = uuid_columns.column_name
        AND atttypid = 'uuid'::regtype
        AND NOT attisdropped
    )
  ) THEN
    RAISE EXCEPTION 'Teacher attendance requires UUID user, role, and staff identity columns.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_attribute
    WHERE attrelid = 'public.user_profiles'::regclass
      AND attname = 'is_active'
      AND atttypid = 'boolean'::regtype
      AND NOT attisdropped
  ) THEN
    RAISE EXCEPTION 'Teacher attendance requires public.user_profiles.is_active to be boolean.';
  END IF;
END;
$$;

CREATE TABLE public.teacher_attendance_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  attendance_date date NOT NULL UNIQUE,
  marking_method text NOT NULL DEFAULT 'manual',
  marked_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT teacher_attendance_sessions_date_check
    CHECK (attendance_date >= DATE '1900-01-01')
);

CREATE TABLE public.teacher_attendance_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  attendance_session_id uuid NOT NULL
    REFERENCES public.teacher_attendance_sessions(id) ON DELETE CASCADE,
  staff_id uuid NOT NULL
    REFERENCES public.staff(id) ON DELETE RESTRICT,
  employee_number_snapshot text,
  teacher_name_snapshot text NOT NULL,
  attendance_status text NOT NULL
    CHECK (attendance_status IN ('present', 'absent', 'late', 'leave')),
  remarks text,
  marked_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT teacher_attendance_records_session_staff_key
    UNIQUE (attendance_session_id, staff_id),
  CONSTRAINT teacher_attendance_records_remarks_length_check
    CHECK (remarks IS NULL OR char_length(remarks) <= 1000)
);

CREATE INDEX teacher_attendance_records_staff_session_idx
  ON public.teacher_attendance_records (staff_id, attendance_session_id);

CREATE TABLE public.teacher_attendance_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  record_id uuid NOT NULL,
  attendance_session_id uuid NOT NULL,
  staff_id uuid NOT NULL,
  operation text NOT NULL CHECK (operation IN ('INSERT', 'UPDATE')),
  previous_status text,
  new_status text NOT NULL
    CHECK (new_status IN ('present', 'absent', 'late', 'leave')),
  previous_remarks text,
  new_remarks text,
  actor_user_id uuid,
  actor_staff_id uuid,
  changed_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX teacher_attendance_audit_logs_record_changed_idx
  ON public.teacher_attendance_audit_logs (record_id, changed_at DESC);

CREATE INDEX teacher_attendance_audit_logs_changed_idx
  ON public.teacher_attendance_audit_logs (changed_at DESC);

CREATE FUNCTION public.can_manage_teacher_attendance()
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
BEGIN
  IF v_user_id IS NULL THEN
    RETURN false;
  END IF;

  RETURN EXISTS (
      SELECT 1
      FROM public.user_profiles AS up
      WHERE up.id = v_user_id
        AND up.is_active
    )
    AND (
      COALESCE(public.is_super_admin(), false)
      OR EXISTS (
        SELECT 1
        FROM public.user_roles AS ur
        JOIN public.roles AS r ON r.id = ur.role_id
        WHERE ur.user_id = v_user_id
          AND r.role_code = 'PRINCIPAL'
      )
    );
END;
$$;

CREATE FUNCTION public.current_teacher_attendance_actor_staff_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT s.id
  FROM public.staff AS s
  WHERE auth.uid() IS NOT NULL
    AND s.user_id = auth.uid()
  ORDER BY s.id
  LIMIT 1;
$$;

CREATE FUNCTION public.is_teacher_attendance_self(p_staff_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT auth.uid() IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.user_profiles AS up
      WHERE up.id = auth.uid()
        AND up.is_active
    )
    AND EXISTS (
      SELECT 1
      FROM public.staff AS s
      JOIN public.user_roles AS ur ON ur.user_id = s.user_id
      JOIN public.roles AS r ON r.id = ur.role_id
      WHERE s.id = p_staff_id
        AND s.user_id = auth.uid()
        AND r.role_code = 'TEACHER'
    );
$$;

CREATE FUNCTION public.get_own_teacher_attendance_staff_id()
RETURNS uuid
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_staff_id uuid;
  v_staff_count bigint;
BEGIN
  IF v_user_id IS NULL
     OR NOT EXISTS (
       SELECT 1
       FROM public.user_profiles AS up
       WHERE up.id = v_user_id
         AND up.is_active
     ) THEN
    RAISE EXCEPTION 'An active authenticated account is required.'
      USING ERRCODE = '42501';
  END IF;

  SELECT count(*), (array_agg(s.id ORDER BY s.id))[1]
  INTO v_staff_count, v_staff_id
  FROM public.staff AS s
  JOIN public.user_roles AS ur ON ur.user_id = s.user_id
  JOIN public.roles AS r ON r.id = ur.role_id
  WHERE s.user_id = v_user_id
    AND r.role_code = 'TEACHER';

  IF v_staff_count <> 1 THEN
    RAISE EXCEPTION 'Exactly one Teacher staff record must be linked to this account.'
      USING ERRCODE = '42501';
  END IF;

  RETURN v_staff_id;
END;
$$;

CREATE FUNCTION public.get_teacher_attendance_roster()
RETURNS TABLE (
  staff_id uuid,
  employee_number text,
  first_name text,
  last_name text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL
     OR NOT public.can_manage_teacher_attendance() THEN
    RAISE EXCEPTION 'Teacher attendance manager permission required.'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT s.id, s.employee_number::text, s.first_name::text, s.last_name::text
  FROM public.staff AS s
  WHERE s.employment_status = 'active'
    AND EXISTS (
      SELECT 1
      FROM public.user_roles AS ur
      JOIN public.roles AS r ON r.id = ur.role_id
      WHERE ur.user_id = s.user_id
        AND r.role_code = 'TEACHER'
    )
  ORDER BY s.employee_number NULLS LAST, s.first_name, s.last_name, s.id;
END;
$$;

CREATE FUNCTION public.save_teacher_attendance(
  p_attendance_date date,
  p_records jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_actor_staff_id uuid;
  v_session_id uuid;
  v_item jsonb;
  v_staff_id uuid;
  v_status text;
  v_remarks text;
  v_employee_number text;
  v_teacher_name text;
  v_seen_staff_ids uuid[] := ARRAY[]::uuid[];
  v_is_active_teacher boolean;
  v_existing_record boolean;
BEGIN
  IF v_user_id IS NULL
     OR NOT public.can_manage_teacher_attendance() THEN
    RAISE EXCEPTION 'Teacher attendance manager permission required.'
      USING ERRCODE = '42501';
  END IF;

  IF p_attendance_date IS NULL
     OR p_attendance_date < DATE '1900-01-01' THEN
    RAISE EXCEPTION 'A valid attendance date is required.'
      USING ERRCODE = '22023';
  END IF;

  IF jsonb_typeof(p_records) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Attendance records must be a JSON array.'
      USING ERRCODE = '22023';
  END IF;

  IF jsonb_array_length(p_records) = 0
     OR jsonb_array_length(p_records) > 1000 THEN
    RAISE EXCEPTION 'Attendance records must be a non-empty array of at most 1000 entries.'
      USING ERRCODE = '22023';
  END IF;

  SELECT s.id
  INTO v_actor_staff_id
  FROM public.staff AS s
  WHERE s.user_id = v_user_id
  ORDER BY s.id
  LIMIT 1;

  INSERT INTO public.teacher_attendance_sessions (attendance_date, marked_by)
  VALUES (p_attendance_date, v_actor_staff_id)
  ON CONFLICT (attendance_date)
  DO NOTHING
  RETURNING id INTO v_session_id;

  IF v_session_id IS NULL THEN
    SELECT s.id
    INTO v_session_id
    FROM public.teacher_attendance_sessions AS s
    WHERE s.attendance_date = p_attendance_date;
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_records)
  LOOP
    IF jsonb_typeof(v_item) IS DISTINCT FROM 'object'
       OR COALESCE(v_item->>'staff_id', '') !~*
         '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
      RAISE EXCEPTION 'Each attendance record must contain a valid staff_id.'
        USING ERRCODE = '22023';
    END IF;

    v_staff_id := (v_item->>'staff_id')::uuid;
    v_status := v_item->>'attendance_status';

    IF v_status IS NULL
       OR v_status NOT IN ('present', 'absent', 'late', 'leave') THEN
      RAISE EXCEPTION 'Each attendance record must contain a valid attendance_status.'
        USING ERRCODE = '22023';
    END IF;

    IF v_staff_id = ANY(v_seen_staff_ids) THEN
      RAISE EXCEPTION 'A teacher may appear only once in an attendance submission.'
        USING ERRCODE = '22023';
    END IF;
    v_seen_staff_ids := array_append(v_seen_staff_ids, v_staff_id);

    IF v_item ? 'remarks'
       AND jsonb_typeof(v_item->'remarks') NOT IN ('string', 'null') THEN
      RAISE EXCEPTION 'Remarks must be a string or null.'
        USING ERRCODE = '22023';
    END IF;
    v_remarks := NULLIF(btrim(v_item->>'remarks'), '');

    IF char_length(v_remarks) > 1000 THEN
      RAISE EXCEPTION 'Remarks cannot exceed 1000 characters.'
        USING ERRCODE = '22023';
    END IF;

    SELECT s.employee_number::text,
           NULLIF(btrim(concat_ws(' ', s.first_name::text, s.last_name::text)), '')
    INTO v_employee_number, v_teacher_name
    FROM public.staff AS s
    WHERE s.id = v_staff_id;

    IF NOT FOUND OR v_teacher_name IS NULL THEN
      RAISE EXCEPTION 'Teacher staff record not found.'
        USING ERRCODE = '22023';
    END IF;

    SELECT EXISTS (
      SELECT 1
      FROM public.staff AS s
      JOIN public.user_roles AS ur ON ur.user_id = s.user_id
      JOIN public.roles AS r ON r.id = ur.role_id
      WHERE s.id = v_staff_id
        AND s.employment_status = 'active'
        AND r.role_code = 'TEACHER'
    )
    INTO v_is_active_teacher;

    SELECT EXISTS (
      SELECT 1
      FROM public.teacher_attendance_records AS ar
      WHERE ar.attendance_session_id = v_session_id
        AND ar.staff_id = v_staff_id
    )
    INTO v_existing_record;

    IF NOT v_is_active_teacher AND NOT v_existing_record THEN
      RAISE EXCEPTION 'Only active staff with the TEACHER role may be newly marked.'
        USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.teacher_attendance_records (
      attendance_session_id,
      staff_id,
      employee_number_snapshot,
      teacher_name_snapshot,
      attendance_status,
      remarks,
      marked_by
    )
    VALUES (
      v_session_id,
      v_staff_id,
      v_employee_number,
      v_teacher_name,
      v_status,
      v_remarks,
      v_actor_staff_id
    )
    ON CONFLICT (attendance_session_id, staff_id)
    DO UPDATE SET
      attendance_status = EXCLUDED.attendance_status,
      remarks = EXCLUDED.remarks,
      marked_by = EXCLUDED.marked_by,
      updated_at = now();
  END LOOP;

  RETURN v_session_id;
END;
$$;

CREATE FUNCTION public.correct_teacher_attendance_record(
  p_record_id uuid,
  p_attendance_status text,
  p_remarks text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_actor_staff_id uuid;
BEGIN
  IF v_user_id IS NULL
     OR NOT public.can_manage_teacher_attendance() THEN
    RAISE EXCEPTION 'Teacher attendance manager permission required.'
      USING ERRCODE = '42501';
  END IF;

  IF p_record_id IS NULL
     OR p_attendance_status IS NULL
     OR p_attendance_status NOT IN ('present', 'absent', 'late', 'leave')
     OR char_length(COALESCE(p_remarks, '')) > 1000 THEN
    RAISE EXCEPTION 'Invalid Teacher attendance correction.'
      USING ERRCODE = '22023';
  END IF;

  SELECT s.id
  INTO v_actor_staff_id
  FROM public.staff AS s
  WHERE s.user_id = v_user_id
  ORDER BY s.id
  LIMIT 1;

  UPDATE public.teacher_attendance_records AS ar
  SET attendance_status = p_attendance_status,
      remarks = NULLIF(btrim(p_remarks), ''),
      marked_by = v_actor_staff_id
  WHERE ar.id = p_record_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Teacher attendance record not found.'
      USING ERRCODE = 'P0002';
  END IF;

  RETURN true;
END;
$$;

CREATE FUNCTION public.update_teacher_attendance_record_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.attendance_session_id IS DISTINCT FROM OLD.attendance_session_id
     OR NEW.staff_id IS DISTINCT FROM OLD.staff_id THEN
    RAISE EXCEPTION 'Attendance session and Teacher identity cannot be changed.'
      USING ERRCODE = '22023';
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE FUNCTION public.log_teacher_attendance_record_changes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_user_id uuid := auth.uid();
  v_actor_staff_id uuid;
BEGIN
  IF v_actor_user_id IS NULL THEN
    RAISE EXCEPTION 'An authenticated actor is required to change attendance.'
      USING ERRCODE = '42501';
  END IF;

  IF TG_OP = 'UPDATE'
     AND OLD.attendance_status IS NOT DISTINCT FROM NEW.attendance_status
     AND OLD.remarks IS NOT DISTINCT FROM NEW.remarks
     AND OLD.marked_by IS NOT DISTINCT FROM NEW.marked_by THEN
    RETURN NEW;
  END IF;

  IF v_actor_user_id IS NOT NULL THEN
    SELECT s.id
    INTO v_actor_staff_id
    FROM public.staff AS s
    WHERE s.user_id = v_actor_user_id
    ORDER BY s.id
    LIMIT 1;
  END IF;

  INSERT INTO public.teacher_attendance_audit_logs (
    record_id,
    attendance_session_id,
    staff_id,
    operation,
    previous_status,
    new_status,
    previous_remarks,
    new_remarks,
    actor_user_id,
    actor_staff_id
  )
  VALUES (
    NEW.id,
    NEW.attendance_session_id,
    NEW.staff_id,
    TG_OP,
    CASE WHEN TG_OP = 'UPDATE' THEN OLD.attendance_status END,
    NEW.attendance_status,
    CASE WHEN TG_OP = 'UPDATE' THEN OLD.remarks END,
    NEW.remarks,
    v_actor_user_id,
    v_actor_staff_id
  );

  RETURN NEW;
END;
$$;

CREATE TRIGGER teacher_attendance_records_updated_at
  BEFORE UPDATE ON public.teacher_attendance_records
  FOR EACH ROW
  EXECUTE FUNCTION public.update_teacher_attendance_record_updated_at();

CREATE TRIGGER teacher_attendance_records_audit
  AFTER INSERT OR UPDATE ON public.teacher_attendance_records
  FOR EACH ROW
  EXECUTE FUNCTION public.log_teacher_attendance_record_changes();

ALTER TABLE public.teacher_attendance_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teacher_attendance_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teacher_attendance_audit_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Teacher attendance managers can read sessions"
  ON public.teacher_attendance_sessions
  FOR SELECT
  TO authenticated
  USING (
    (SELECT public.can_manage_teacher_attendance())
    OR EXISTS (
      SELECT 1
      FROM public.teacher_attendance_records AS ar
      WHERE ar.attendance_session_id = teacher_attendance_sessions.id
        AND public.is_teacher_attendance_self(ar.staff_id)
    )
  );

CREATE POLICY "Teacher attendance managers can create sessions"
  ON public.teacher_attendance_sessions
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT public.can_manage_teacher_attendance())
    AND marked_by IS NOT DISTINCT FROM
      (SELECT public.current_teacher_attendance_actor_staff_id())
  );

CREATE POLICY "Teachers can read only their own attendance records"
  ON public.teacher_attendance_records
  FOR SELECT
  TO authenticated
  USING (
    (SELECT public.can_manage_teacher_attendance())
    OR public.is_teacher_attendance_self(staff_id)
  );

CREATE POLICY "Managers can insert attendance for active teachers"
  ON public.teacher_attendance_records
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT public.can_manage_teacher_attendance())
    AND EXISTS (
      SELECT 1
      FROM public.get_teacher_attendance_roster() AS eligible_teacher
      WHERE eligible_teacher.staff_id = teacher_attendance_records.staff_id
    )
    AND marked_by IS NOT DISTINCT FROM
      (SELECT public.current_teacher_attendance_actor_staff_id())
  );

CREATE POLICY "Managers can correct teacher attendance"
  ON public.teacher_attendance_records
  FOR UPDATE
  TO authenticated
  USING ((SELECT public.can_manage_teacher_attendance()))
  WITH CHECK (
    (SELECT public.can_manage_teacher_attendance())
    AND marked_by IS NOT DISTINCT FROM
      (SELECT public.current_teacher_attendance_actor_staff_id())
  );

CREATE POLICY "Teacher attendance managers can read audit history"
  ON public.teacher_attendance_audit_logs
  FOR SELECT
  TO authenticated
  USING ((SELECT public.can_manage_teacher_attendance()));

REVOKE ALL ON public.teacher_attendance_sessions,
              public.teacher_attendance_records,
              public.teacher_attendance_audit_logs
  FROM PUBLIC, anon, authenticated;

GRANT SELECT
  ON public.teacher_attendance_sessions
  TO authenticated;

GRANT SELECT
  ON public.teacher_attendance_records
  TO authenticated;

GRANT SELECT
  ON public.teacher_attendance_audit_logs
  TO authenticated;

REVOKE ALL ON FUNCTION public.can_manage_teacher_attendance()
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.current_teacher_attendance_actor_staff_id()
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.is_teacher_attendance_self(uuid)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_own_teacher_attendance_staff_id()
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_teacher_attendance_roster()
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.save_teacher_attendance(date, jsonb)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.correct_teacher_attendance_record(uuid, text, text)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.update_teacher_attendance_record_updated_at()
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.log_teacher_attendance_record_changes()
  FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.can_manage_teacher_attendance()
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.current_teacher_attendance_actor_staff_id()
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_teacher_attendance_self(uuid)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_own_teacher_attendance_staff_id()
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_teacher_attendance_roster()
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.save_teacher_attendance(date, jsonb)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.correct_teacher_attendance_record(uuid, text, text)
  TO authenticated;


-- ============================================================
-- TCSS ERP
-- PHASE 2A: NOTIFICATION DELIVERY SECURITY
-- Recipient-scoped access + independent sender permissions
--
-- Approved sender roles:
-- SUPER_ADMIN, PRINCIPAL, DIRECTOR
--
-- This migration does not modify notification or delivery-log
-- records. It changes security policies, grants, functions,
-- and sender permission metadata.
-- ============================================================

BEGIN;

-- ============================================================
-- 1. PREFLIGHT VALIDATION
-- ============================================================

DO $preflight$
DECLARE
  v_required RECORD;
  v_role_count BIGINT;
  v_distinct_role_count BIGINT;
  v_policy_count BIGINT;
  v_manage_policy_count BIGINT;
  v_select_policy_count BIGINT;
  v_rls_enabled BOOLEAN;
  v_role_name TEXT;
  v_privilege TEXT;
  v_current_user_oid OID;
  v_bypasses_rls BOOLEAN;
BEGIN
  IF to_regclass('public.notifications') IS NULL
     OR to_regclass('public.notification_delivery_logs') IS NULL
     OR to_regclass('public.user_profiles') IS NULL
     OR to_regclass('public.user_roles') IS NULL
     OR to_regclass('public.roles') IS NULL
     OR to_regclass('public.staff') IS NULL
     OR to_regclass('public.students') IS NULL
     OR to_regclass('public.parents') IS NULL
     OR to_regclass('public.student_guardians') IS NULL THEN
    RAISE EXCEPTION
      'Notification security requires the audited notification and identity tables.';
  END IF;

  IF to_regclass('public.notification_sender_role_permissions') IS NOT NULL THEN
    RAISE EXCEPTION
      'Sender permission table already exists. Inspect it before proceeding.';
  END IF;

  IF to_regprocedure('public.has_notification_sender_permission(text)') IS NOT NULL
     OR to_regprocedure('public.is_notification_recipient_owner(text,uuid)') IS NOT NULL
     OR to_regprocedure('public.mark_notification_read(uuid)') IS NOT NULL THEN
    RAISE EXCEPTION
      'A notification security function already exists. Inspect existing functions before proceeding.';
  END IF;

  FOR v_required IN
    SELECT *
    FROM (VALUES
      ('notifications', 'id', 'uuid'),
      ('notifications', 'recipient_type', 'any'),
      ('notifications', 'recipient_id', 'uuid'),
      ('notifications', 'notification_type', 'any'),
      ('notifications', 'title', 'any'),
      ('notifications', 'message', 'any'),
      ('notifications', 'related_announcement_id', 'any'),
      ('notifications', 'delivery_status', 'any'),
      ('notifications', 'sent_at', 'any'),
      ('notifications', 'read_at', 'timestamptz'),
      ('notifications', 'created_at', 'any'),
      ('notification_delivery_logs', 'id', 'any'),
      ('notification_delivery_logs', 'notification_id', 'any'),
      ('notification_delivery_logs', 'provider_name', 'any'),
      ('notification_delivery_logs', 'provider_message_id', 'any'),
      ('notification_delivery_logs', 'delivery_status', 'any'),
      ('notification_delivery_logs', 'response_details', 'any'),
      ('notification_delivery_logs', 'attempted_at', 'any'),
      ('user_profiles', 'id', 'uuid'),
      ('user_profiles', 'is_active', 'boolean'),
      ('user_roles', 'user_id', 'uuid'),
      ('user_roles', 'role_id', 'uuid'),
      ('roles', 'id', 'uuid'),
      ('roles', 'role_code', 'text'),
      ('staff', 'id', 'uuid'),
      ('staff', 'user_id', 'uuid'),
      ('students', 'id', 'uuid'),
      ('students', 'user_id', 'uuid'),
      ('parents', 'id', 'uuid'),
      ('parents', 'user_id', 'uuid'),
      ('student_guardians', 'parent_id', 'uuid'),
      ('student_guardians', 'student_id', 'uuid')
    ) AS required_columns(table_name, column_name, expected_type)
  LOOP
    IF NOT EXISTS (
      SELECT 1
      FROM pg_catalog.pg_attribute AS attribute
      WHERE attribute.attrelid =
        pg_catalog.format('public.%I', v_required.table_name)::regclass
        AND attribute.attname = v_required.column_name
        AND NOT attribute.attisdropped
        AND CASE v_required.expected_type
          WHEN 'uuid' THEN attribute.atttypid = 'uuid'::regtype
          WHEN 'boolean' THEN attribute.atttypid = 'boolean'::regtype
          WHEN 'timestamptz' THEN attribute.atttypid = 'timestamptz'::regtype
          WHEN 'text' THEN attribute.atttypid IN (
            'text'::regtype,
            'character varying'::regtype,
            'character'::regtype
          )
          WHEN 'any' THEN TRUE
          ELSE FALSE
        END
    ) THEN
      RAISE EXCEPTION
        'Required column public.%.% with type % was not found.',
        v_required.table_name,
        v_required.column_name,
        v_required.expected_type;
    END IF;
  END LOOP;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_index AS index_definition
    JOIN pg_catalog.pg_attribute AS attribute
      ON attribute.attrelid = index_definition.indrelid
     AND attribute.attname = 'id'
     AND NOT attribute.attisdropped
    WHERE index_definition.indrelid = 'public.notifications'::regclass
      AND index_definition.indisunique
      AND index_definition.indpred IS NULL
      AND index_definition.indnkeyatts = 1
      AND index_definition.indkey[0] = attribute.attnum
  ) THEN
    RAISE EXCEPTION
      'notifications.id must have a unique constraint or index.';
  END IF;

  SELECT relation.relrowsecurity
  INTO v_rls_enabled
  FROM pg_catalog.pg_class AS relation
  WHERE relation.oid = 'public.notifications'::regclass;

  IF v_rls_enabled IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION
      'RLS must already be enabled on public.notifications.';
  END IF;

  SELECT role.oid, role.rolsuper OR role.rolbypassrls
  INTO v_current_user_oid, v_bypasses_rls
  FROM pg_catalog.pg_roles AS role
  WHERE role.rolname = CURRENT_USER;

  IF v_current_user_oid IS NULL THEN
    RAISE EXCEPTION
      'Unable to verify the migration role.';
  END IF;

  IF NOT v_bypasses_rls AND EXISTS (
    SELECT 1
    FROM pg_catalog.pg_class AS relation
    WHERE relation.oid IN (
      'public.notifications'::regclass,
      'public.user_profiles'::regclass,
      'public.user_roles'::regclass,
      'public.roles'::regclass,
      'public.staff'::regclass,
      'public.students'::regclass,
      'public.parents'::regclass
    )
      AND (
        relation.relowner <> v_current_user_oid
        OR relation.relforcerowsecurity
      )
  ) THEN
    RAISE EXCEPTION
      'SECURITY DEFINER owner must own each lookup table and must not be subject to FORCE ROW LEVEL SECURITY.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_trigger AS trigger_definition
    WHERE trigger_definition.tgrelid = 'public.notifications'::regclass
      AND NOT trigger_definition.tgisinternal
      AND trigger_definition.tgenabled <> 'D'
  ) OR EXISTS (
    SELECT 1
    FROM pg_catalog.pg_rewrite AS rewrite_rule
    WHERE rewrite_rule.ev_class = 'public.notifications'::regclass
      AND rewrite_rule.rulename <> '_RETURN'
  ) THEN
    RAISE EXCEPTION
      'Enabled notification triggers or rewrite rules must be reviewed before installing the read-at-only RPC.';
  END IF;

  IF pg_catalog.to_regrole('anon') IS NULL
     OR pg_catalog.to_regrole('authenticated') IS NULL THEN
    RAISE EXCEPTION
      'Supabase anon and authenticated roles are required.';
  END IF;

  FOREACH v_role_name IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    FOREACH v_privilege IN ARRAY ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE'] LOOP
      IF pg_catalog.has_table_privilege(
           v_role_name,
           'public.notifications',
           v_privilege
         )
         OR (
           v_privilege IN ('SELECT', 'INSERT', 'UPDATE')
           AND pg_catalog.has_any_column_privilege(
             v_role_name,
             'public.notifications',
             v_privilege
           )
         ) THEN
        RAISE EXCEPTION
          'Unexpected effective % privilege on public.notifications for %; audit grants before proceeding.',
          v_privilege,
          v_role_name;
      END IF;
    END LOOP;
  END LOOP;

  SELECT
    pg_catalog.count(*),
    pg_catalog.count(*) FILTER (
      WHERE policy.policyname = 'notifications_manage'
        AND policy.cmd = 'ALL'
        AND policy.permissive = 'PERMISSIVE'
    ),
    pg_catalog.count(*) FILTER (
      WHERE policy.policyname = 'notifications_select'
        AND policy.cmd = 'SELECT'
        AND policy.permissive = 'PERMISSIVE'
    )
  INTO v_policy_count, v_manage_policy_count, v_select_policy_count
  FROM pg_catalog.pg_policies AS policy
  WHERE policy.schemaname = 'public'
    AND policy.tablename = 'notifications';

  IF v_policy_count <> 2
     OR v_manage_policy_count <> 1
     OR v_select_policy_count <> 1 THEN
    RAISE EXCEPTION
      'Expected only the two audited notifications_manage and notifications_select policies.';
  END IF;

  SELECT
    pg_catalog.count(*),
    pg_catalog.count(DISTINCT role.role_code)
  INTO v_role_count, v_distinct_role_count
  FROM public.roles AS role
  WHERE role.role_code IN ('SUPER_ADMIN', 'PRINCIPAL', 'DIRECTOR');

  IF v_role_count <> 3 OR v_distinct_role_count <> 3 THEN
    RAISE EXCEPTION
      'Expected exactly one role row for SUPER_ADMIN, PRINCIPAL, and DIRECTOR.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.notifications AS notification
    WHERE notification.recipient_type::text IS NULL
       OR notification.recipient_type::text NOT IN ('student', 'parent', 'staff')
  ) THEN
    RAISE EXCEPTION
      'Invalid notification recipient_type found.';
  END IF;
END;
$preflight$;


-- ============================================================
-- 2. INDEPENDENT SENDER PERMISSION TABLE
-- ============================================================

CREATE TABLE public.notification_sender_role_permissions (
  role_id UUID NOT NULL
    REFERENCES public.roles(id) ON DELETE CASCADE,
  permission_code TEXT NOT NULL
    CHECK (permission_code = 'send'),
  PRIMARY KEY (role_id, permission_code)
);

INSERT INTO public.notification_sender_role_permissions
  (role_id, permission_code)
SELECT role.id, 'send'
FROM public.roles AS role
WHERE role.role_code IN (
  'SUPER_ADMIN',
  'PRINCIPAL',
  'DIRECTOR'
);

ALTER TABLE public.notification_sender_role_permissions
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.notification_sender_role_permissions
  FROM PUBLIC, anon, authenticated;


-- ============================================================
-- 3. SENDER AUTHORIZATION FUNCTION
-- Exactly one role + active profile + approved send permission
-- ============================================================

CREATE FUNCTION public.has_notification_sender_permission(
  p_permission TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user_id UUID := (SELECT auth.uid());
  v_role_assignment_count BIGINT;
BEGIN
  IF p_permission <> 'send' OR v_user_id IS NULL THEN
    RETURN FALSE;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.user_profiles AS profile
    WHERE profile.id = v_user_id
      AND profile.is_active IS TRUE
  ) THEN
    RETURN FALSE;
  END IF;

  SELECT pg_catalog.count(*)
  INTO v_role_assignment_count
  FROM public.user_roles AS assignment
  WHERE assignment.user_id = v_user_id;

  IF v_role_assignment_count <> 1 THEN
    RETURN FALSE;
  END IF;

  RETURN EXISTS (
    SELECT 1
    FROM public.user_roles AS assignment
    JOIN public.roles AS role
      ON role.id = assignment.role_id
    JOIN public.notification_sender_role_permissions AS permission
      ON permission.role_id = role.id
    WHERE assignment.user_id = v_user_id
      AND permission.permission_code = p_permission
  );
END;
$function$;

REVOKE ALL ON FUNCTION
  public.has_notification_sender_permission(TEXT)
  FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
  public.has_notification_sender_permission(TEXT)
  TO authenticated;


-- ============================================================
-- 4. RECIPIENT OWNERSHIP FUNCTION
-- Staff / Student / Parent must match auth.uid()
-- Fails closed if identity mapping is missing or duplicated.
-- ============================================================

CREATE FUNCTION public.is_notification_recipient_owner(
  p_recipient_type TEXT,
  p_recipient_id UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user_id UUID := (SELECT auth.uid());
  v_match_count BIGINT;
  v_id_matches BOOLEAN;
BEGIN
  IF v_user_id IS NULL OR p_recipient_id IS NULL THEN
    RETURN FALSE;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.user_profiles AS profile
    WHERE profile.id = v_user_id
      AND profile.is_active IS TRUE
  ) THEN
    RETURN FALSE;
  END IF;

  CASE p_recipient_type
    WHEN 'staff' THEN
      SELECT
        pg_catalog.count(*),
        COALESCE(
          pg_catalog.bool_or(person.id = p_recipient_id),
          FALSE
        )
      INTO v_match_count, v_id_matches
      FROM public.staff AS person
      WHERE person.user_id = v_user_id;

    WHEN 'student' THEN
      SELECT
        pg_catalog.count(*),
        COALESCE(
          pg_catalog.bool_or(person.id = p_recipient_id),
          FALSE
        )
      INTO v_match_count, v_id_matches
      FROM public.students AS person
      WHERE person.user_id = v_user_id;

    WHEN 'parent' THEN
      SELECT
        pg_catalog.count(*),
        COALESCE(
          pg_catalog.bool_or(person.id = p_recipient_id),
          FALSE
        )
      INTO v_match_count, v_id_matches
      FROM public.parents AS person
      WHERE person.user_id = v_user_id;

    ELSE
      RETURN FALSE;
  END CASE;

  RETURN v_match_count = 1 AND v_id_matches;
END;
$function$;

REVOKE ALL ON FUNCTION
  public.is_notification_recipient_owner(TEXT, UUID)
  FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
  public.is_notification_recipient_owner(TEXT, UUID)
  TO authenticated;


-- ============================================================
-- 5. REMOVE OLD BROAD NOTIFICATION POLICIES
-- ============================================================

DROP POLICY notifications_manage
  ON public.notifications;

DROP POLICY notifications_select
  ON public.notifications;


-- ============================================================
-- 6. RECIPIENT-ONLY SELECT POLICY
-- Restrictive guard prevents permissive-policy bypass.
-- ============================================================

CREATE POLICY notifications_recipient_select
  ON public.notifications
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (
    public.is_notification_recipient_owner(
      recipient_type::text,
      recipient_id
    )
  );

CREATE POLICY notifications_recipient_select_guard
  ON public.notifications
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING (
    public.is_notification_recipient_owner(
      recipient_type::text,
      recipient_id
    )
  );


-- ============================================================
-- 7. SECURE MARK-AS-READ FUNCTION
-- Changes read_at only; does not change notification content.
-- ============================================================

CREATE FUNCTION public.mark_notification_read(
  p_notification_id UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF (SELECT auth.uid()) IS NULL
     OR p_notification_id IS NULL THEN
    RETURN FALSE;
  END IF;

  UPDATE public.notifications AS notification
  SET read_at = COALESCE(
    notification.read_at,
    pg_catalog.clock_timestamp()
  )
  WHERE notification.id = p_notification_id
    AND public.is_notification_recipient_owner(
      notification.recipient_type::text,
      notification.recipient_id
    );

  RETURN FOUND;
END;
$function$;

REVOKE ALL ON FUNCTION
  public.mark_notification_read(UUID)
  FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
  public.mark_notification_read(UUID)
  TO authenticated;


-- ============================================================
-- 8. REVOKE DIRECT NOTIFICATION TABLE ACCESS
-- ============================================================

REVOKE SELECT, INSERT, UPDATE, DELETE
ON TABLE public.notifications
FROM PUBLIC, anon, authenticated;

REVOKE SELECT (
  id, recipient_type, recipient_id, notification_type, title,
  message, related_announcement_id, delivery_status,
  sent_at, read_at, created_at
)
ON TABLE public.notifications
FROM PUBLIC, anon, authenticated;

REVOKE INSERT (
  id, recipient_type, recipient_id, notification_type, title,
  message, related_announcement_id, delivery_status,
  sent_at, read_at, created_at
)
ON TABLE public.notifications
FROM PUBLIC, anon, authenticated;

REVOKE UPDATE (
  id, recipient_type, recipient_id, notification_type, title,
  message, related_announcement_id, delivery_status,
  sent_at, read_at, created_at
)
ON TABLE public.notifications
FROM PUBLIC, anon, authenticated;

-- IMPORTANT:
-- TRUNCATE bypasses RLS. Explicitly revoke it from client roles.
REVOKE TRUNCATE ON TABLE
  public.notifications,
  public.notification_delivery_logs
FROM PUBLIC, anon, authenticated;


-- ============================================================
-- 9. GRANT ONLY REQUIRED INBOX READ COLUMNS
-- ============================================================

GRANT SELECT (
  id,
  notification_type,
  title,
  message,
  related_announcement_id,
  delivery_status,
  sent_at,
  read_at,
  created_at
)
ON TABLE public.notifications
TO authenticated;


-- ============================================================
-- 10. POSTFLIGHT POLICY VALIDATION
-- ============================================================

DO $policy_postflight$
DECLARE
  v_policy_count BIGINT;
  v_permissive_count BIGINT;
  v_restrictive_count BIGINT;
BEGIN
  SELECT
    pg_catalog.count(*),
    pg_catalog.count(*) FILTER (
      WHERE policy.policyname = 'notifications_recipient_select'
        AND policy.cmd = 'SELECT'
        AND policy.permissive = 'PERMISSIVE'
    ),
    pg_catalog.count(*) FILTER (
      WHERE policy.policyname = 'notifications_recipient_select_guard'
        AND policy.cmd = 'SELECT'
        AND policy.permissive = 'RESTRICTIVE'
    )
  INTO
    v_policy_count,
    v_permissive_count,
    v_restrictive_count
  FROM pg_catalog.pg_policies AS policy
  WHERE policy.schemaname = 'public'
    AND policy.tablename = 'notifications';

  IF v_policy_count <> 2
     OR v_permissive_count <> 1
     OR v_restrictive_count <> 1 THEN
    RAISE EXCEPTION
      'Unexpected notification RLS policy set.';
  END IF;
END;
$policy_postflight$;


-- ============================================================
-- 11. POSTFLIGHT TRUNCATE PRIVILEGE VALIDATION
-- ============================================================

DO $truncate_postflight$
BEGIN
  IF pg_catalog.has_table_privilege(
       'anon',
       'public.notifications',
       'TRUNCATE'
     )
     OR pg_catalog.has_table_privilege(
       'authenticated',
       'public.notifications',
       'TRUNCATE'
     )
     OR pg_catalog.has_table_privilege(
       'anon',
       'public.notification_delivery_logs',
       'TRUNCATE'
     )
     OR pg_catalog.has_table_privilege(
       'authenticated',
       'public.notification_delivery_logs',
       'TRUNCATE'
     ) THEN
    RAISE EXCEPTION
      'TRUNCATE privilege remains available to anon or authenticated.';
  END IF;
END;
$truncate_postflight$;


-- ============================================================
-- 12. COMMIT
-- ============================================================

COMMIT;


-- ============================================================
-- POST-MIGRATION VALIDATION
-- Run each query separately AFTER successful migration.
-- These queries are not part of the migration transaction.
-- ============================================================

-- 1. Exactly the approved roles have sender permission.
--
-- SELECT role.role_code, permission.permission_code
-- FROM public.notification_sender_role_permissions AS permission
-- JOIN public.roles AS role
--   ON role.id = permission.role_id
-- ORDER BY role.role_code;
--
-- Expected:
-- DIRECTOR/send
-- PRINCIPAL/send
-- SUPER_ADMIN/send
-- Exactly three rows.


-- 2. Verify notification policies.
--
-- SELECT
--   policyname,
--   permissive,
--   roles,
--   cmd,
--   qual,
--   with_check
-- FROM pg_catalog.pg_policies
-- WHERE schemaname = 'public'
--   AND tablename = 'notifications'
-- ORDER BY policyname;
--
-- Expected:
-- notifications_recipient_select (PERMISSIVE)
-- notifications_recipient_select_guard (RESTRICTIVE)


-- 3. Verify authenticated table privileges and inbox columns.
--
-- SELECT
--   has_table_privilege(
--     'authenticated',
--     'public.notifications',
--     'INSERT'
--   ) AS can_insert,
--   has_table_privilege(
--     'authenticated',
--     'public.notifications',
--     'UPDATE'
--   ) AS can_update,
--   has_table_privilege(
--     'authenticated',
--     'public.notifications',
--     'DELETE'
--   ) AS can_delete,
--   has_column_privilege(
--     'authenticated',
--     'public.notifications',
--     'title',
--     'SELECT'
--   ) AS can_read_title,
--   has_column_privilege(
--     'authenticated',
--     'public.notifications',
--     'recipient_id',
--     'SELECT'
--   ) AS can_read_recipient_id,
--   has_column_privilege(
--     'authenticated',
--     'public.notifications',
--     'read_at',
--     'UPDATE'
--   ) AS can_update_read_at;
--
-- Expected:
-- can_insert = false
-- can_update = false
-- can_delete = false
-- can_read_title = true
-- can_read_recipient_id = false
-- can_update_read_at = false


-- 4. Verify TRUNCATE is unavailable to client roles.
--
-- SELECT
--   has_table_privilege(
--     'anon',
--     'public.notifications',
--     'TRUNCATE'
--   ) AS anon_can_truncate_notifications,
--   has_table_privilege(
--     'authenticated',
--     'public.notifications',
--     'TRUNCATE'
--   ) AS authenticated_can_truncate_notifications,
--   has_table_privilege(
--     'anon',
--     'public.notification_delivery_logs',
--     'TRUNCATE'
--   ) AS anon_can_truncate_delivery_logs,
--   has_table_privilege(
--     'authenticated',
--     'public.notification_delivery_logs',
--     'TRUNCATE'
--   ) AS authenticated_can_truncate_delivery_logs;
--
-- Expected: all four values FALSE.


-- 5. Verify function security and execution grants.
--
-- SELECT
--   routine.proname,
--   routine.prosecdef,
--   routine.proconfig,
--   has_function_privilege(
--     'anon',
--     routine.oid,
--     'EXECUTE'
--   ) AS anon_can_execute,
--   has_function_privilege(
--     'authenticated',
--     routine.oid,
--     'EXECUTE'
--   ) AS authenticated_can_execute
-- FROM pg_catalog.pg_proc AS routine
-- JOIN pg_catalog.pg_namespace AS namespace
--   ON namespace.oid = routine.pronamespace
-- WHERE namespace.nspname = 'public'
--   AND routine.proname IN (
--     'has_notification_sender_permission',
--     'is_notification_recipient_owner',
--     'mark_notification_read'
--   )
-- ORDER BY routine.proname;
--
-- Expected:
-- prosecdef = true
-- proconfig includes search_path=""
-- anon_can_execute = false
-- authenticated_can_execute = true


-- 6. Verify delivery-log policies and records against
-- the previously captured audit.
--
-- SELECT
--   policyname,
--   permissive,
--   roles,
--   cmd,
--   qual,
--   with_check
-- FROM pg_catalog.pg_policies
-- WHERE schemaname = 'public'
--   AND tablename = 'notification_delivery_logs'
-- ORDER BY policyname;
--
-- SELECT pg_catalog.count(*) AS delivery_log_records
-- FROM public.notification_delivery_logs;
--
-- Compare with the pre-migration audit.


-- 7. Check ambiguous user identity mappings.
--
-- SELECT
--   'staff' AS recipient_type,
--   user_id,
--   pg_catalog.count(*) AS linked_rows
-- FROM public.staff
-- WHERE user_id IS NOT NULL
-- GROUP BY user_id
-- HAVING pg_catalog.count(*) > 1
--
-- UNION ALL
--
-- SELECT
--   'student',
--   user_id,
--   pg_catalog.count(*)
-- FROM public.students
-- WHERE user_id IS NOT NULL
-- GROUP BY user_id
-- HAVING pg_catalog.count(*) > 1
--
-- UNION ALL
--
-- SELECT
--   'parent',
--   user_id,
--   pg_catalog.count(*)
-- FROM public.parents
-- WHERE user_id IS NOT NULL
-- GROUP BY user_id
-- HAVING pg_catalog.count(*) > 1;
--
-- Expected currently: zero rows.


-- ============================================================
-- MANUAL ROLLBACK
-- DO NOT RUN AS PART OF THE MIGRATION.
-- Run only if intentionally reverting Phase 2A.
--
-- Rollback restores the original broad notification policies.
-- TRUNCATE remains revoked for anon/authenticated.
-- Existing notification and delivery-log records are untouched.
-- ============================================================

-- BEGIN;
--
-- DROP POLICY IF EXISTS
--   notifications_recipient_select_guard
--   ON public.notifications;
--
-- DROP POLICY IF EXISTS
--   notifications_recipient_select
--   ON public.notifications;
--
-- REVOKE SELECT (
--   id,
--   notification_type,
--   title,
--   message,
--   related_announcement_id,
--   delivery_status,
--   sent_at,
--   read_at,
--   created_at
-- )
-- ON TABLE public.notifications
-- FROM authenticated;
--
-- REVOKE ALL ON FUNCTION
--   public.mark_notification_read(UUID)
--   FROM PUBLIC, anon, authenticated;
--
-- REVOKE ALL ON FUNCTION
--   public.is_notification_recipient_owner(TEXT, UUID)
--   FROM PUBLIC, anon, authenticated;
--
-- REVOKE ALL ON FUNCTION
--   public.has_notification_sender_permission(TEXT)
--   FROM PUBLIC, anon, authenticated;
--
-- DROP FUNCTION public.mark_notification_read(UUID);
-- DROP FUNCTION public.is_notification_recipient_owner(TEXT, UUID);
-- DROP FUNCTION public.has_notification_sender_permission(TEXT);
--
-- DROP TABLE public.notification_sender_role_permissions;
--
-- CREATE POLICY notifications_manage
--   ON public.notifications
--   FOR ALL
--   TO authenticated
--   USING (
--     (SELECT public.has_role('SUPER_ADMIN'))
--     OR (SELECT public.has_role('DIRECTOR'))
--   )
--   WITH CHECK (
--     (SELECT public.has_role('SUPER_ADMIN'))
--     OR (SELECT public.has_role('DIRECTOR'))
--   );
--
-- CREATE POLICY notifications_select
--   ON public.notifications
--   FOR SELECT
--   TO authenticated
--   USING (
--     (SELECT public.has_role('SUPER_ADMIN'))
--     OR (SELECT public.has_role('DIRECTOR'))
--   );
--
-- -- Keep the TRUNCATE protection even after rollback.
-- REVOKE TRUNCATE ON TABLE
--   public.notifications,
--   public.notification_delivery_logs
-- FROM PUBLIC, anon, authenticated;
--
-- COMMIT;

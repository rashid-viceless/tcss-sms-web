
-- TCSS Notification Phase 2B
-- Single-recipient In-App Notification Creation RPC
-- Corrected: exactly one identity mapping across students, staff and parents.
-- Run only after reviewing and approving this SQL.

BEGIN;

DO $preflight$
DECLARE
  v_required RECORD;
  v_required_index RECORD;
  v_identity_table RECORD;
  v_policy_count BIGINT;
  v_expected_policy_count BIGINT;
  v_delivery_default TEXT;
  v_function_count BIGINT;
BEGIN
  IF to_regclass('public.notifications') IS NULL
     OR to_regclass('public.user_profiles') IS NULL
     OR to_regclass('public.students') IS NULL
     OR to_regclass('public.staff') IS NULL
     OR to_regclass('public.parents') IS NULL THEN
    RAISE EXCEPTION 'A required notification or identity table is missing.';
  END IF;

  IF to_regprocedure('public.has_notification_sender_permission(text)') IS NULL
     OR to_regprocedure('public.is_notification_recipient_owner(text,uuid)') IS NULL
     OR to_regprocedure('public.mark_notification_read(uuid)') IS NULL THEN
    RAISE EXCEPTION 'The verified Phase 2A notification functions are required.';
  END IF;

  SELECT pg_catalog.count(*)
  INTO v_function_count
  FROM pg_catalog.pg_proc AS function_definition
  JOIN pg_catalog.pg_namespace AS function_schema
    ON function_schema.oid = function_definition.pronamespace
  WHERE function_schema.nspname = 'public'
    AND function_definition.proname IN (
      'has_notification_sender_permission',
      'is_notification_recipient_owner'
    )
    AND function_definition.prosecdef IS TRUE
    AND function_definition.proowner = 'postgres'::regrole
    AND function_definition.proconfig @> ARRAY['search_path=""'];

  IF v_function_count <> 2
     OR NOT has_function_privilege(
       'authenticated',
       'public.has_notification_sender_permission(text)',
       'EXECUTE'
     )
     OR has_function_privilege(
       'anon',
       'public.has_notification_sender_permission(text)',
       'EXECUTE'
     )
     OR NOT has_function_privilege(
       'authenticated',
       'public.is_notification_recipient_owner(text,uuid)',
       'EXECUTE'
     )
     OR has_function_privilege(
       'anon',
       'public.is_notification_recipient_owner(text,uuid)',
       'EXECUTE'
     ) THEN
    RAISE EXCEPTION 'Phase 2A function ownership or execution grants differ from the verified contract.';
  END IF;

  IF to_regprocedure(
       'public.create_notification_for_recipient(text,uuid,text,text,text)'
     ) IS NOT NULL THEN
    RAISE EXCEPTION 'The proposed creation function already exists; inspect it first.';
  END IF;

  IF to_regrole('postgres') IS NULL
     OR (
       CURRENT_USER <> 'postgres'
       AND NOT pg_catalog.pg_has_role(CURRENT_USER, 'postgres', 'MEMBER')
     ) THEN
    RAISE EXCEPTION 'The migration role cannot assign the proposed function owner.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_class AS relation
    WHERE relation.oid = 'public.notifications'::regclass
      AND relation.relrowsecurity IS TRUE
  ) THEN
    RAISE EXCEPTION 'RLS must remain enabled on public.notifications.';
  END IF;

  FOR v_required IN
    SELECT *
    FROM (VALUES
      ('notifications', 'id', 'uuid', TRUE),
      ('notifications', 'recipient_type', 'text', TRUE),
      ('notifications', 'recipient_id', 'uuid', TRUE),
      ('notifications', 'notification_type', 'text', TRUE),
      ('notifications', 'title', 'text', TRUE),
      ('notifications', 'message', 'text', TRUE),
      ('notifications', 'delivery_status', 'text', TRUE),
      ('notifications', 'sent_at', 'timestamptz', FALSE),
      ('notifications', 'read_at', 'timestamptz', FALSE),
      ('notifications', 'created_at', 'timestamptz', TRUE),
      ('students', 'id', 'uuid', TRUE),
      ('students', 'user_id', 'uuid', FALSE),
      ('students', 'student_status', 'text', TRUE),
      ('staff', 'id', 'uuid', TRUE),
      ('staff', 'user_id', 'uuid', FALSE),
      ('staff', 'employment_status', 'text', TRUE),
      ('parents', 'id', 'uuid', TRUE),
      ('parents', 'user_id', 'uuid', FALSE),
      ('user_profiles', 'id', 'uuid', TRUE),
      ('user_profiles', 'is_active', 'boolean', TRUE)
    ) AS required(table_name, column_name, expected_type, expected_not_null)
  LOOP
    IF NOT EXISTS (
      SELECT 1
      FROM pg_catalog.pg_attribute AS attribute
      WHERE attribute.attrelid =
        pg_catalog.format('public.%I', v_required.table_name)::regclass
        AND attribute.attname = v_required.column_name
        AND attribute.atttypid = v_required.expected_type::regtype
        AND (NOT v_required.expected_not_null OR attribute.attnotnull)
        AND NOT attribute.attisdropped
    ) THEN
      RAISE EXCEPTION 'Required column public.%.% with type % is missing or nullable.',
        v_required.table_name,
        v_required.column_name,
        v_required.expected_type;
    END IF;
  END LOOP;

  SELECT pg_catalog.pg_get_expr(default_value.adbin, default_value.adrelid)
  INTO v_delivery_default
  FROM pg_catalog.pg_attribute AS attribute
  JOIN pg_catalog.pg_attrdef AS default_value
    ON default_value.adrelid = attribute.attrelid
   AND default_value.adnum = attribute.attnum
  WHERE attribute.attrelid = 'public.notifications'::regclass
    AND attribute.attname = 'delivery_status'
    AND NOT attribute.attisdropped;

  IF v_delivery_default IS DISTINCT FROM '''pending''::text' THEN
    RAISE EXCEPTION 'notifications.delivery_status must default to pending.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_attribute AS attribute
    JOIN pg_catalog.pg_attrdef AS default_value
      ON default_value.adrelid = attribute.attrelid
     AND default_value.adnum = attribute.attnum
    WHERE attribute.attrelid = 'public.notifications'::regclass
      AND attribute.attname = 'id'
      AND NOT attribute.attisdropped
  ) THEN
    RAISE EXCEPTION 'notifications.id must retain its database UUID default.';
  END IF;

  FOR v_identity_table IN
    SELECT table_name
    FROM (VALUES
      ('notifications'),
      ('students'),
      ('staff'),
      ('parents'),
      ('user_profiles')
    ) AS required(table_name)
  LOOP
    IF NOT EXISTS (
      SELECT 1
      FROM pg_catalog.pg_index AS index_definition
      JOIN pg_catalog.pg_attribute AS attribute
        ON attribute.attrelid = index_definition.indrelid
       AND attribute.attname = 'id'
       AND NOT attribute.attisdropped
      WHERE index_definition.indrelid =
        pg_catalog.format('public.%I', v_identity_table.table_name)::regclass
        AND index_definition.indisunique
        AND index_definition.indisvalid
        AND index_definition.indisready
        AND index_definition.indpred IS NULL
        AND index_definition.indnkeyatts = 1
        AND index_definition.indkey[0] = attribute.attnum
    ) THEN
      RAISE EXCEPTION 'A unique id index is required on public.%.',
        v_identity_table.table_name;
    END IF;
  END LOOP;

  FOR v_required_index IN
    SELECT *
    FROM (VALUES
      ('students', 'user_id'),
      ('staff', 'user_id'),
      ('parents', 'user_id')
    ) AS required(table_name, column_name)
  LOOP
    IF NOT EXISTS (
      SELECT 1
      FROM pg_catalog.pg_index AS index_definition
      JOIN pg_catalog.pg_attribute AS attribute
        ON attribute.attrelid = index_definition.indrelid
       AND attribute.attname = v_required_index.column_name
       AND NOT attribute.attisdropped
      WHERE index_definition.indrelid =
        pg_catalog.format('public.%I', v_required_index.table_name)::regclass
        AND index_definition.indisunique
        AND index_definition.indisvalid
        AND index_definition.indisready
        AND index_definition.indpred IS NOT NULL
        AND index_definition.indnkeyatts = 1
        AND index_definition.indkey[0] = attribute.attnum
        AND pg_catalog.pg_get_expr(
          index_definition.indpred,
          index_definition.indrelid
        ) ~* 'user_id IS NOT NULL'
    ) THEN
      RAISE EXCEPTION 'A valid partial unique index on public.%.% is required.',
        v_required_index.table_name,
        v_required_index.column_name;
    END IF;
  END LOOP;

  SELECT pg_catalog.count(*)
  INTO v_policy_count
  FROM pg_catalog.pg_policies AS policy
  WHERE policy.schemaname = 'public'
    AND policy.tablename = 'notifications';

  SELECT pg_catalog.count(*)
  INTO v_expected_policy_count
  FROM pg_catalog.pg_policies AS policy
  WHERE policy.schemaname = 'public'
    AND policy.tablename = 'notifications'
    AND policy.cmd = 'SELECT'
    AND policy.qual ILIKE '%is_notification_recipient_owner%'
    AND (
      (policy.policyname = 'notifications_recipient_select'
       AND policy.permissive = 'PERMISSIVE')
      OR
      (policy.policyname = 'notifications_recipient_select_guard'
       AND policy.permissive = 'RESTRICTIVE')
    );

  IF v_policy_count <> 2 OR v_expected_policy_count <> 2 THEN
    RAISE EXCEPTION 'The verified recipient-only notification policies differ; inspect before proceeding.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM unnest(ARRAY['anon', 'authenticated']) AS client_role(role_name)
    CROSS JOIN unnest(ARRAY['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) AS write_privilege(privilege_name)
    WHERE pg_catalog.has_table_privilege(
      client_role.role_name,
      'public.notifications',
      write_privilege.privilege_name
    )
  ) OR pg_catalog.has_any_column_privilege(
    'anon', 'public.notifications', 'INSERT'
  ) OR pg_catalog.has_any_column_privilege(
    'authenticated', 'public.notifications', 'INSERT'
  ) OR pg_catalog.has_any_column_privilege(
    'anon', 'public.notifications', 'UPDATE'
  ) OR pg_catalog.has_any_column_privilege(
    'authenticated', 'public.notifications', 'UPDATE'
  ) THEN
    RAISE EXCEPTION 'Direct notification write privileges must remain revoked.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_trigger AS trigger_definition
    WHERE trigger_definition.tgrelid = 'public.notifications'::regclass
      AND NOT trigger_definition.tgisinternal
      AND trigger_definition.tgenabled <> 'D'
  ) THEN
    RAISE EXCEPTION 'Review enabled notification triggers before proceeding; this proposal creates none.';
  END IF;
END;
$preflight$;

CREATE FUNCTION public.create_notification_for_recipient(
  p_recipient_type TEXT,
  p_recipient_id UUID,
  p_notification_type TEXT,
  p_title TEXT,
  p_message TEXT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_recipient_user_id UUID;
  v_mapping_count BIGINT;
  v_total_mapping_count BIGINT;
  v_title TEXT;
  v_message TEXT;
  v_notification_id UUID;
BEGIN
  IF (SELECT auth.uid()) IS NULL
     OR NOT public.has_notification_sender_permission('send') THEN
    RAISE EXCEPTION 'Notification sending is not authorized.'
      USING ERRCODE = '42501';
  END IF;

  IF p_recipient_type IS NULL
     OR p_recipient_type NOT IN ('student', 'parent', 'staff')
     OR p_recipient_id IS NULL
     OR p_notification_type IS DISTINCT FROM 'in_app'
     OR p_title IS NULL
     OR pg_catalog.char_length(pg_catalog.btrim(p_title)) NOT BETWEEN 1 AND 160
     OR p_message IS NULL
     OR pg_catalog.char_length(pg_catalog.btrim(p_message)) NOT BETWEEN 1 AND 5000 THEN
    RAISE EXCEPTION 'Notification input is invalid.'
      USING ERRCODE = '22023';
  END IF;

  v_title := pg_catalog.btrim(p_title);
  v_message := pg_catalog.btrim(p_message);

  CASE p_recipient_type
    WHEN 'student' THEN
      SELECT recipient.user_id
      INTO v_recipient_user_id
      FROM public.students AS recipient
      WHERE recipient.id = p_recipient_id
        AND recipient.user_id IS NOT NULL
        AND recipient.student_status = 'active'
      FOR SHARE;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'Recipient is unavailable.'
          USING ERRCODE = '42501';
      END IF;

      SELECT pg_catalog.count(*)
      INTO v_mapping_count
      FROM public.students AS recipient
      WHERE recipient.user_id = v_recipient_user_id;

    WHEN 'staff' THEN
      SELECT recipient.user_id
      INTO v_recipient_user_id
      FROM public.staff AS recipient
      WHERE recipient.id = p_recipient_id
        AND recipient.user_id IS NOT NULL
        AND recipient.employment_status = 'active'
      FOR SHARE;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'Recipient is unavailable.'
          USING ERRCODE = '42501';
      END IF;

      SELECT pg_catalog.count(*)
      INTO v_mapping_count
      FROM public.staff AS recipient
      WHERE recipient.user_id = v_recipient_user_id;

    WHEN 'parent' THEN
      SELECT recipient.user_id
      INTO v_recipient_user_id
      FROM public.parents AS recipient
      WHERE recipient.id = p_recipient_id
        AND recipient.user_id IS NOT NULL
      FOR SHARE;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'Recipient is unavailable.'
          USING ERRCODE = '42501';
      END IF;

      SELECT pg_catalog.count(*)
      INTO v_mapping_count
      FROM public.parents AS recipient
      WHERE recipient.user_id = v_recipient_user_id;
  END CASE;

  -- Lock any existing identity rows for this user in all three tables.
  -- This protects the rows being checked against concurrent updates/deletes.
  PERFORM 1
  FROM public.students AS recipient
  WHERE recipient.user_id = v_recipient_user_id
  FOR SHARE;

  PERFORM 1
  FROM public.staff AS recipient
  WHERE recipient.user_id = v_recipient_user_id
  FOR SHARE;

  PERFORM 1
  FROM public.parents AS recipient
  WHERE recipient.user_id = v_recipient_user_id
  FOR SHARE;

  -- Critical ownership check:
  -- exactly ONE mapping must exist across all recipient identity tables.
  SELECT
    (
      SELECT pg_catalog.count(*)
      FROM public.students AS recipient
      WHERE recipient.user_id = v_recipient_user_id
    )
    +
    (
      SELECT pg_catalog.count(*)
      FROM public.staff AS recipient
      WHERE recipient.user_id = v_recipient_user_id
    )
    +
    (
      SELECT pg_catalog.count(*)
      FROM public.parents AS recipient
      WHERE recipient.user_id = v_recipient_user_id
    )
  INTO v_total_mapping_count;

  IF v_mapping_count IS DISTINCT FROM 1
     OR v_total_mapping_count IS DISTINCT FROM 1 THEN
    RAISE EXCEPTION 'Recipient is unavailable.'
      USING ERRCODE = '42501';
  END IF;

  PERFORM 1
  FROM public.user_profiles AS profile
  WHERE profile.id = v_recipient_user_id
    AND profile.is_active IS TRUE
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Recipient is unavailable.'
      USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.notifications (
    recipient_type,
    recipient_id,
    notification_type,
    title,
    message
  )
  VALUES (
    p_recipient_type,
    p_recipient_id,
    'in_app',
    v_title,
    v_message
  )
  RETURNING id INTO v_notification_id;

  RETURN v_notification_id;
END;
$function$;

ALTER FUNCTION public.create_notification_for_recipient(
  TEXT, UUID, TEXT, TEXT, TEXT
) OWNER TO postgres;

REVOKE ALL ON FUNCTION
  public.create_notification_for_recipient(TEXT, UUID, TEXT, TEXT, TEXT)
  FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
  public.create_notification_for_recipient(TEXT, UUID, TEXT, TEXT, TEXT)
  TO authenticated;

DO $postflight$
DECLARE
  v_function_oid OID :=
    'public.create_notification_for_recipient(text,uuid,text,text,text)'::regprocedure;
BEGIN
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
    RAISE EXCEPTION 'Creation function owner, security mode, search_path, or grants failed postflight.';
  END IF;

  IF pg_catalog.has_table_privilege(
       'authenticated', 'public.notifications', 'INSERT'
     ) OR pg_catalog.has_any_column_privilege(
       'authenticated', 'public.notifications', 'INSERT'
     ) OR pg_catalog.has_table_privilege(
       'anon', 'public.notifications', 'INSERT'
     ) OR pg_catalog.has_any_column_privilege(
       'anon', 'public.notifications', 'INSERT'
     ) OR pg_catalog.has_any_column_privilege(
       'authenticated', 'public.notifications', 'UPDATE'
     ) OR pg_catalog.has_any_column_privilege(
       'anon', 'public.notifications', 'UPDATE'
     ) THEN
    RAISE EXCEPTION 'Direct notification INSERT privileges changed unexpectedly.';
  END IF;

  IF (
    SELECT pg_catalog.count(*)
    FROM pg_catalog.pg_policies AS policy
    WHERE policy.schemaname = 'public'
      AND policy.tablename = 'notifications'
  ) <> 2 THEN
    RAISE EXCEPTION 'Notification RLS policies changed unexpectedly.';
  END IF;
END;
$postflight$;

COMMIT;

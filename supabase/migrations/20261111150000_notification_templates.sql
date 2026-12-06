-- Dedicated notification template permissions, storage, and RLS.
-- This migration does not add provider credentials, sending, or delivery logs.
DO $preflight$
DECLARE
  v_required RECORD;
  v_role_count BIGINT;
  v_distinct_role_count BIGINT;
BEGIN
  IF to_regclass('public.user_profiles') IS NULL
     OR to_regclass('public.user_roles') IS NULL
     OR to_regclass('public.roles') IS NULL THEN
    RAISE EXCEPTION
      'Notification templates require public.user_profiles, public.user_roles, and public.roles.';
  END IF;

  FOR v_required IN
    SELECT *
    FROM (VALUES
      ('user_profiles', 'id', 'uuid'),
      ('user_profiles', 'is_active', 'bool'),
      ('user_roles', 'user_id', 'uuid'),
      ('user_roles', 'role_id', 'uuid'),
      ('roles', 'id', 'uuid'),
      ('roles', 'role_code', 'text')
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
          WHEN 'bool' THEN attribute.atttypid = 'boolean'::regtype
          WHEN 'text' THEN attribute.atttypid IN (
            'text'::regtype,
            'character varying'::regtype,
            'character'::regtype
          )
          ELSE FALSE
        END
    ) THEN
      RAISE EXCEPTION
        'Notification templates require public.%.% with type %.',
        v_required.table_name,
        v_required.column_name,
        v_required.expected_type;
    END IF;
  END LOOP;

  SELECT
    pg_catalog.count(*),
    pg_catalog.count(DISTINCT role.role_code)
  INTO v_role_count, v_distinct_role_count
  FROM public.roles AS role
  WHERE role.role_code IN ('SUPER_ADMIN', 'PRINCIPAL', 'DIRECTOR');

  IF v_role_count <> 3 OR v_distinct_role_count <> 3 THEN
    RAISE EXCEPTION
      'Expected exactly one public.roles row for each role code: SUPER_ADMIN, PRINCIPAL, DIRECTOR.';
  END IF;
END;
$preflight$;

CREATE TABLE public.notification_template_role_permissions (
  role_id UUID NOT NULL
    REFERENCES public.roles(id) ON DELETE CASCADE,
  permission_code TEXT NOT NULL CHECK (
    permission_code IN ('view', 'manage')
  ),
  PRIMARY KEY (role_id, permission_code)
);

INSERT INTO public.notification_template_role_permissions
  (role_id, permission_code)
SELECT role.id, grants.permission_code
FROM public.roles AS role
JOIN (
  VALUES
    ('SUPER_ADMIN', 'view'),
    ('SUPER_ADMIN', 'manage'),
    ('PRINCIPAL', 'view'),
    ('PRINCIPAL', 'manage'),
    ('DIRECTOR', 'view'),
    ('DIRECTOR', 'manage')
) AS grants(role_code, permission_code)
  ON grants.role_code = role.role_code;

ALTER TABLE public.notification_template_role_permissions
  ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.notification_template_role_permissions
  FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.has_notification_template_permission(
  p_permission TEXT
)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT
    p_permission IN ('view', 'manage')
    AND EXISTS (
      SELECT 1
      FROM public.user_profiles AS profile
      JOIN public.user_roles AS assignment
        ON assignment.user_id = profile.id
      JOIN public.roles AS role
        ON role.id = assignment.role_id
      JOIN public.notification_template_role_permissions AS permission
        ON permission.role_id = role.id
      WHERE profile.id = (SELECT auth.uid())
        AND profile.is_active IS TRUE
        AND (
          permission.permission_code = p_permission
          OR (
            p_permission = 'view'
            AND permission.permission_code = 'manage'
          )
        )
    );
$function$;

REVOKE ALL ON FUNCTION public.has_notification_template_permission(TEXT)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_notification_template_permission(TEXT)
  TO authenticated;

CREATE TABLE public.notification_templates (
  id UUID PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  template_name TEXT NOT NULL CHECK (
    pg_catalog.char_length(pg_catalog.btrim(template_name)) BETWEEN 1 AND 100
  ),
  channel TEXT NOT NULL CHECK (
    channel IN ('sms', 'whatsapp', 'in_app')
  ),
  category TEXT NOT NULL CHECK (
    category IN ('general', 'student', 'attendance', 'fees', 'results')
  ),
  title TEXT,
  body TEXT NOT NULL CHECK (
    pg_catalog.char_length(pg_catalog.btrim(body)) BETWEEN 1 AND 4096
  ),
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  created_by UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT notification_templates_app_title_check CHECK (
    (channel = 'in_app' AND title IS NOT NULL
      AND pg_catalog.char_length(pg_catalog.btrim(title)) BETWEEN 1 AND 120)
    OR (channel <> 'in_app' AND title IS NULL)
  ),
  CONSTRAINT notification_templates_name_channel_category_unique
    UNIQUE (template_name, channel, category)
);

CREATE UNIQUE INDEX notification_templates_one_default_per_scope_idx
  ON public.notification_templates (channel, category)
  WHERE is_default;
CREATE INDEX notification_templates_channel_category_updated_idx
  ON public.notification_templates (channel, category, updated_at DESC);

ALTER TABLE public.notification_templates ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.notification_templates FROM PUBLIC, anon, authenticated;
GRANT SELECT, DELETE ON public.notification_templates TO authenticated;
GRANT INSERT (
  template_name, channel, category, title, body, created_by
) ON public.notification_templates TO authenticated;
GRANT UPDATE (template_name, title, body)
  ON public.notification_templates TO authenticated;
GRANT UPDATE (is_default)
  ON public.notification_templates TO authenticated;

CREATE POLICY notification_templates_permission_read
  ON public.notification_templates
  FOR SELECT TO authenticated
  USING (
    (SELECT public.has_notification_template_permission('view'))
  );
CREATE POLICY notification_templates_permission_insert
  ON public.notification_templates
  FOR INSERT TO authenticated
  WITH CHECK (
    created_by = (SELECT auth.uid())
    AND (SELECT public.has_notification_template_permission('manage'))
  );
CREATE POLICY notification_templates_permission_update
  ON public.notification_templates
  FOR UPDATE TO authenticated
  USING (
    (SELECT public.has_notification_template_permission('manage'))
  )
  WITH CHECK (
    (SELECT public.has_notification_template_permission('manage'))
  );
CREATE POLICY notification_templates_permission_delete
  ON public.notification_templates
  FOR DELETE TO authenticated
  USING (
    (SELECT public.has_notification_template_permission('manage'))
  );

CREATE FUNCTION public.set_default_notification_template(
  p_template_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
  v_channel TEXT;
  v_category TEXT;
BEGIN
  IF (SELECT public.has_notification_template_permission('manage'))
     IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION USING
      ERRCODE = '42501',
      MESSAGE = 'Notification template management permission is required.';
  END IF;

  SELECT template.channel, template.category
  INTO v_channel, v_category
  FROM public.notification_templates AS template
  WHERE template.id = p_template_id;

  IF v_channel IS NULL OR v_category IS NULL THEN
    RAISE EXCEPTION USING
      ERRCODE = '23503',
      MESSAGE = 'The selected notification template does not exist.';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(
      'notification-template-default:' || v_channel || ':' || v_category,
      0
    )
  );

  UPDATE public.notification_templates
  SET is_default = FALSE
  WHERE channel = v_channel
    AND category = v_category
    AND is_default
    AND id <> p_template_id;

  UPDATE public.notification_templates
  SET is_default = TRUE
  WHERE id = p_template_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.set_default_notification_template(UUID)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_default_notification_template(UUID)
  TO authenticated;

CREATE FUNCTION public.set_notification_template_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  NEW.updated_at = pg_catalog.now();
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.set_notification_template_updated_at()
  FROM PUBLIC, anon, authenticated;

CREATE TRIGGER notification_templates_set_updated_at
  BEFORE UPDATE ON public.notification_templates
  FOR EACH ROW
  EXECUTE FUNCTION public.set_notification_template_updated_at();

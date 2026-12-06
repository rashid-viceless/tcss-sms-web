-- Result-card layouts are independent from result data and other design studios.
CREATE TABLE public.result_card_templates (
  id UUID PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  template_name TEXT NOT NULL CHECK (
    pg_catalog.char_length(pg_catalog.btrim(template_name)) BETWEEN 1 AND 100
  ),
  orientation TEXT NOT NULL CHECK (orientation IN ('portrait', 'landscape')),
  layout JSONB NOT NULL CHECK (
    CASE
      WHEN pg_catalog.jsonb_typeof(layout) = 'object'
        AND layout->>'version' = '1'
        AND pg_catalog.jsonb_typeof(layout->'elements') = 'array'
      THEN pg_catalog.jsonb_array_length(layout->'elements') <= 80
      ELSE FALSE
    END IS TRUE
  ),
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  created_by UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now()
);

CREATE UNIQUE INDEX result_card_templates_single_default_idx
  ON public.result_card_templates ((is_default))
  WHERE is_default;
CREATE INDEX result_card_templates_updated_at_idx
  ON public.result_card_templates (updated_at DESC);

ALTER TABLE public.result_card_templates ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.result_card_templates FROM PUBLIC, anon, authenticated;
GRANT SELECT, DELETE ON public.result_card_templates TO authenticated;
GRANT INSERT (template_name, orientation, layout, created_by)
  ON public.result_card_templates TO authenticated;
GRANT UPDATE (template_name, orientation, layout)
  ON public.result_card_templates TO authenticated;
GRANT UPDATE (is_default)
  ON public.result_card_templates TO authenticated;

CREATE POLICY result_card_templates_manager_read
  ON public.result_card_templates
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

CREATE POLICY result_card_templates_manager_insert
  ON public.result_card_templates
  FOR INSERT TO authenticated
  WITH CHECK (
    created_by = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.user_profiles AS profile
      JOIN public.user_roles AS assignment ON assignment.user_id = profile.id
      JOIN public.roles AS role ON role.id = assignment.role_id
      WHERE profile.id = (SELECT auth.uid())
        AND profile.is_active IS TRUE
        AND role.role_code IN ('SUPER_ADMIN', 'PRINCIPAL')
    )
  );

CREATE POLICY result_card_templates_manager_update
  ON public.result_card_templates
  FOR UPDATE TO authenticated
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

CREATE POLICY result_card_templates_manager_delete
  ON public.result_card_templates
  FOR DELETE TO authenticated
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

CREATE FUNCTION public.set_default_result_card_template(p_template_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.user_profiles AS profile
    JOIN public.user_roles AS assignment ON assignment.user_id = profile.id
    JOIN public.roles AS role ON role.id = assignment.role_id
    WHERE profile.id = (SELECT auth.uid())
      AND profile.is_active IS TRUE
      AND role.role_code IN ('SUPER_ADMIN', 'PRINCIPAL')
  ) THEN
    RAISE EXCEPTION USING
      ERRCODE = '42501',
      MESSAGE = 'An active SUPER_ADMIN or PRINCIPAL profile is required.';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('result-card-template-default', 0)
  );

  IF NOT EXISTS (
    SELECT 1 FROM public.result_card_templates WHERE id = p_template_id
  ) THEN
    RAISE EXCEPTION USING
      ERRCODE = '23503',
      MESSAGE = 'The selected result card template does not exist.';
  END IF;

  UPDATE public.result_card_templates SET is_default = FALSE WHERE is_default;
  UPDATE public.result_card_templates
  SET is_default = TRUE
  WHERE id = p_template_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.set_default_result_card_template(UUID)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_default_result_card_template(UUID)
  TO authenticated;

CREATE FUNCTION public.set_result_card_template_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  NEW.updated_at = pg_catalog.now();
  RETURN NEW;
END;
$function$;

CREATE TRIGGER result_card_templates_set_updated_at
  BEFORE UPDATE ON public.result_card_templates
  FOR EACH ROW
  EXECUTE FUNCTION public.set_result_card_template_updated_at();

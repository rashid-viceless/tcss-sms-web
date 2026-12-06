CREATE TABLE public.id_document_designs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category text NOT NULL CHECK (
    category IN ('student', 'teacher', 'parent', 'admit', 'certificate')
  ),
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 100),
  design jsonb NOT NULL,
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX id_document_designs_category_updated_idx
  ON public.id_document_designs (category, updated_at DESC);

CREATE UNIQUE INDEX id_document_designs_one_default_per_category_idx
  ON public.id_document_designs (category)
  WHERE is_default;

CREATE FUNCTION public.update_id_document_design_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER id_document_designs_updated_at
  BEFORE UPDATE ON public.id_document_designs
  FOR EACH ROW
  EXECUTE FUNCTION public.update_id_document_design_updated_at();

ALTER TABLE public.id_document_designs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Settings viewers can read shared ID document designs"
  ON public.id_document_designs
  FOR SELECT
  TO authenticated
  USING (
    (SELECT public.has_permission('settings', 'view'))
    OR (SELECT public.has_permission('settings', 'manage'))
  );

CREATE POLICY "Settings managers can create shared ID document designs"
  ON public.id_document_designs
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT public.has_permission('settings', 'manage'))
  );

CREATE POLICY "Settings managers can update shared ID document designs"
  ON public.id_document_designs
  FOR UPDATE
  TO authenticated
  USING (
    (SELECT public.has_permission('settings', 'manage'))
  )
  WITH CHECK (
    (SELECT public.has_permission('settings', 'manage'))
  );

CREATE POLICY "Settings managers can delete shared ID document designs"
  ON public.id_document_designs
  FOR DELETE
  TO authenticated
  USING (
    (SELECT public.has_permission('settings', 'manage'))
  );

GRANT SELECT, INSERT, UPDATE, DELETE
  ON public.id_document_designs
  TO authenticated;

CREATE FUNCTION public.set_id_document_default(p_design_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_category text;
BEGIN
  IF (SELECT public.has_permission('settings', 'manage')) IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Settings management permission required.';
  END IF;

  SELECT d.category
  INTO v_category
  FROM public.id_document_designs AS d
  WHERE d.id = p_design_id;

  IF v_category IS NULL THEN
    RAISE EXCEPTION 'Design not found.';
  END IF;

  PERFORM pg_advisory_xact_lock(
    hashtextextended('id-document-default:' || v_category, 0)
  );

  SELECT d.category
  INTO v_category
  FROM public.id_document_designs AS d
  WHERE d.id = p_design_id;

  IF v_category IS NULL THEN
    RAISE EXCEPTION 'Design not found.';
  END IF;

  UPDATE public.id_document_designs
  SET is_default = false
  WHERE category = v_category
    AND is_default
    AND id <> p_design_id;

  UPDATE public.id_document_designs
  SET is_default = true
  WHERE id = p_design_id;
END;
$$;

REVOKE ALL ON FUNCTION public.set_id_document_default(uuid)
  FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.set_id_document_default(uuid)
  TO authenticated;

CREATE TABLE public.id_document_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  design_id uuid REFERENCES public.id_document_designs(id) ON DELETE SET NULL,
  category text NOT NULL CHECK (
    category IN ('student', 'teacher', 'parent', 'admit', 'certificate')
  ),
  status text NOT NULL CHECK (status IN ('generated', 'partial')),
  selected_count integer NOT NULL CHECK (selected_count > 0),
  generated_count integer NOT NULL CHECK (generated_count >= 0),
  failed_count integer NOT NULL CHECK (failed_count >= 0),
  record_ids jsonb NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(record_ids) = 'array'),
  design_snapshot jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (generated_count + failed_count = selected_count)
);

CREATE INDEX id_document_jobs_owner_category_created_idx
  ON public.id_document_jobs (owner_id, category, created_at DESC);

ALTER TABLE public.id_document_jobs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can read their own ID document jobs"
  ON public.id_document_jobs
  FOR SELECT
  TO authenticated
  USING (
    owner_id = (SELECT auth.uid())
    AND (SELECT public.has_permission('settings', 'view'))
  );

CREATE POLICY "Settings viewers can create private ID document jobs"
  ON public.id_document_jobs
  FOR INSERT
  TO authenticated
  WITH CHECK (
    owner_id = (SELECT auth.uid())
    AND (SELECT public.has_permission('settings', 'view'))
    AND design_id IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.id_document_designs AS d
      WHERE d.id = id_document_jobs.design_id
        AND d.category = id_document_jobs.category
    )
  );

GRANT SELECT, INSERT
  ON public.id_document_jobs
  TO authenticated;

CREATE FUNCTION public.get_id_document_job_totals()
RETURNS TABLE (job_count bigint, generated_count bigint, failed_count bigint)
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT
    count(*)::bigint,
    COALESCE(sum(j.generated_count), 0)::bigint,
    COALESCE(sum(j.failed_count), 0)::bigint
  FROM public.id_document_jobs AS j
  WHERE j.owner_id = (SELECT auth.uid())
    AND (SELECT public.has_permission('settings', 'view'));
$$;

REVOKE ALL ON FUNCTION public.get_id_document_job_totals()
  FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.get_id_document_job_totals()
  TO authenticated;

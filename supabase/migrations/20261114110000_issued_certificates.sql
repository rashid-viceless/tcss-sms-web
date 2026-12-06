CREATE SEQUENCE public.issued_certificate_number_seq;

CREATE TABLE public.issued_certificates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  certificate_number text NOT NULL UNIQUE,
  certificate_type text NOT NULL CHECK (char_length(certificate_type) BETWEEN 1 AND 100),
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE RESTRICT,
  academic_session_id uuid NOT NULL REFERENCES public.academic_sessions(id) ON DELETE RESTRICT,
  issue_date date NOT NULL,
  purpose text,
  body_text text NOT NULL CHECK (char_length(body_text) BETWEEN 1 AND 5000),
  issued_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  design_id uuid REFERENCES public.id_document_designs(id) ON DELETE SET NULL,
  design_snapshot jsonb NOT NULL,
  record_snapshot jsonb NOT NULL CHECK (jsonb_typeof(record_snapshot) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (purpose IS NULL OR char_length(purpose) <= 1000)
);

CREATE INDEX issued_certificates_student_session_created_idx
  ON public.issued_certificates (student_id, academic_session_id, created_at DESC);

ALTER TABLE public.issued_certificates ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authorized managers can read issued certificates"
  ON public.issued_certificates
  FOR SELECT
  TO authenticated
  USING (
    (SELECT public.has_permission('settings', 'manage'))
    AND (SELECT public.has_permission('students', 'view'))
  );

CREATE POLICY "Authorized managers can issue certificates"
  ON public.issued_certificates
  FOR INSERT
  TO authenticated
  WITH CHECK (
    issued_by = (SELECT auth.uid())
    AND (SELECT public.has_permission('settings', 'manage'))
    AND (SELECT public.has_permission('students', 'view'))
    AND EXISTS (
      SELECT 1
      FROM public.id_document_designs AS design
      WHERE design.id = issued_certificates.design_id
        AND design.category = 'certificate'
    )
    AND EXISTS (
      SELECT 1
      FROM public.student_enrollments AS enrollment
      WHERE enrollment.student_id = issued_certificates.student_id
        AND enrollment.academic_session_id = issued_certificates.academic_session_id
    )
  );

GRANT SELECT, INSERT ON public.issued_certificates TO authenticated;
REVOKE UPDATE, DELETE ON public.issued_certificates FROM authenticated;
REVOKE ALL ON SEQUENCE public.issued_certificate_number_seq FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.assign_issued_certificate_number()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  NEW.certificate_number :=
    'TCSS-CERT-' ||
    to_char(NEW.issue_date, 'YYYY') ||
    '-' ||
    lpad(nextval('public.issued_certificate_number_seq')::text, 6, '0');
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.assign_issued_certificate_number() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER issued_certificates_assign_number
  BEFORE INSERT ON public.issued_certificates
  FOR EACH ROW
  EXECUTE FUNCTION public.assign_issued_certificate_number();

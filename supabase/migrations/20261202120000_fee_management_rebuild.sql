CREATE SEQUENCE IF NOT EXISTS public.tcss_invoice_number_seq START WITH 1000;
CREATE SEQUENCE IF NOT EXISTS public.tcss_receipt_number_seq START WITH 1000;

CREATE OR REPLACE FUNCTION public.generate_tcss_invoice_number()
RETURNS text
LANGUAGE sql
VOLATILE
SET search_path = ''
AS $function$
  SELECT 'TCSS-INV-' || pg_catalog.nextval('public.tcss_invoice_number_seq'::regclass)::text;
$function$;

CREATE OR REPLACE FUNCTION public.generate_tcss_receipt_number()
RETURNS text
LANGUAGE sql
VOLATILE
SET search_path = ''
AS $function$
  SELECT 'TCSS-REC-' || pg_catalog.nextval('public.tcss_receipt_number_seq'::regclass)::text;
$function$;

CREATE TABLE IF NOT EXISTS public.fee_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  description text,
  is_monthly boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.fee_structures (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  category_id uuid NOT NULL REFERENCES public.fee_categories(id) ON DELETE RESTRICT,
  class_name text NOT NULL,
  billing_frequency text NOT NULL CHECK (
    billing_frequency IN ('one_time', 'monthly', 'quarterly', 'yearly', 'custom')
  ),
  amount numeric(12, 2) NOT NULL CHECK (amount > 0),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.student_fee_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE RESTRICT,
  category_id uuid NOT NULL REFERENCES public.fee_categories(id) ON DELETE RESTRICT,
  fee_structure_id uuid REFERENCES public.fee_structures(id) ON DELETE SET NULL,
  custom_amount numeric(12, 2) CHECK (custom_amount IS NULL OR custom_amount > 0),
  billing_frequency text NOT NULL CHECK (
    billing_frequency IN ('one_time', 'monthly', 'quarterly', 'yearly', 'custom')
  ),
  is_active boolean NOT NULL DEFAULT true,
  remarks text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (student_id, category_id)
);

CREATE TABLE IF NOT EXISTS public.fee_invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_number text NOT NULL UNIQUE DEFAULT public.generate_tcss_invoice_number(),
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE RESTRICT,
  category_id uuid NOT NULL REFERENCES public.fee_categories(id) ON DELETE RESTRICT,
  fee_structure_id uuid REFERENCES public.fee_structures(id) ON DELETE SET NULL,
  billing_month date,
  billing_period text NOT NULL,
  issue_date date NOT NULL,
  due_date date NOT NULL,
  subtotal numeric(12, 2) NOT NULL CHECK (subtotal >= 0),
  discount_amount numeric(12, 2) NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  total_amount numeric(12, 2) NOT NULL CHECK (total_amount >= 0),
  paid_amount numeric(12, 2) NOT NULL DEFAULT 0 CHECK (paid_amount >= 0 AND paid_amount <= total_amount),
  balance_due numeric(12, 2) GENERATED ALWAYS AS (total_amount - paid_amount) STORED,
  status text NOT NULL DEFAULT 'unpaid' CHECK (status IN ('unpaid', 'partial', 'paid')),
  remarks text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (due_date >= issue_date)
);

CREATE TABLE IF NOT EXISTS public.fee_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  receipt_number text NOT NULL UNIQUE DEFAULT public.generate_tcss_receipt_number(),
  invoice_id uuid NOT NULL REFERENCES public.fee_invoices(id) ON DELETE RESTRICT,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE RESTRICT,
  category_id uuid NOT NULL REFERENCES public.fee_categories(id) ON DELETE RESTRICT,
  amount_paid numeric(12, 2) NOT NULL CHECK (amount_paid > 0),
  payment_method text NOT NULL CHECK (
    payment_method IN ('cash', 'bank_transfer', 'card', 'online', 'cheque', 'other')
  ),
  payment_date date NOT NULL DEFAULT CURRENT_DATE,
  transaction_reference text,
  remarks text,
  collected_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.deleted_fee_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  original_invoice_id uuid NOT NULL,
  invoice_number text NOT NULL,
  student_id uuid NOT NULL,
  student_name text,
  student_code text,
  category_id uuid,
  category_name text,
  billing_period text,
  billing_month date,
  total_amount numeric(12, 2) NOT NULL,
  paid_amount numeric(12, 2) NOT NULL,
  balance_due numeric(12, 2) NOT NULL,
  status_at_deletion text NOT NULL,
  deletion_reason text,
  deleted_by uuid,
  deleted_at timestamptz NOT NULL DEFAULT now(),
  raw_invoice_snapshot jsonb NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS fee_invoices_student_category_month_unique
  ON public.fee_invoices (student_id, category_id, billing_month)
  WHERE billing_month IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS fee_invoices_student_category_custom_period_unique
  ON public.fee_invoices (student_id, category_id, billing_period)
  WHERE billing_month IS NULL;
CREATE INDEX IF NOT EXISTS fee_invoices_student_due_idx
  ON public.fee_invoices (student_id, due_date);
CREATE INDEX IF NOT EXISTS fee_invoices_category_status_idx
  ON public.fee_invoices (category_id, status, due_date);
CREATE INDEX IF NOT EXISTS student_fee_assignments_student_active_idx
  ON public.student_fee_assignments (student_id, is_active);
CREATE INDEX IF NOT EXISTS fee_payments_payment_date_idx
  ON public.fee_payments (payment_date, category_id, payment_method);
CREATE INDEX IF NOT EXISTS deleted_fee_records_deleted_at_idx
  ON public.deleted_fee_records (deleted_at DESC);

CREATE OR REPLACE FUNCTION public.sync_invoice_payment_totals()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  target_invoice_id uuid;
BEGIN
  IF TG_OP = 'DELETE' OR (TG_OP = 'UPDATE' AND OLD.invoice_id <> NEW.invoice_id) THEN
    target_invoice_id := OLD.invoice_id;
    UPDATE public.fee_invoices AS invoice
    SET paid_amount = COALESCE((
          SELECT SUM(payment.amount_paid)
          FROM public.fee_payments AS payment
          WHERE payment.invoice_id = target_invoice_id
        ), 0),
        status = CASE
          WHEN COALESCE((SELECT SUM(payment.amount_paid) FROM public.fee_payments AS payment WHERE payment.invoice_id = target_invoice_id), 0) = 0 THEN 'unpaid'
          WHEN COALESCE((SELECT SUM(payment.amount_paid) FROM public.fee_payments AS payment WHERE payment.invoice_id = target_invoice_id), 0) >= invoice.total_amount THEN 'paid'
          ELSE 'partial'
        END,
        updated_at = now()
    WHERE invoice.id = target_invoice_id;
  END IF;

  IF TG_OP <> 'DELETE' THEN
    target_invoice_id := NEW.invoice_id;
    UPDATE public.fee_invoices AS invoice
    SET paid_amount = COALESCE((
          SELECT SUM(payment.amount_paid)
          FROM public.fee_payments AS payment
          WHERE payment.invoice_id = target_invoice_id
        ), 0),
        status = CASE
          WHEN COALESCE((SELECT SUM(payment.amount_paid) FROM public.fee_payments AS payment WHERE payment.invoice_id = target_invoice_id), 0) = 0 THEN 'unpaid'
          WHEN COALESCE((SELECT SUM(payment.amount_paid) FROM public.fee_payments AS payment WHERE payment.invoice_id = target_invoice_id), 0) >= invoice.total_amount THEN 'paid'
          ELSE 'partial'
        END,
        updated_at = now()
    WHERE invoice.id = target_invoice_id;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.guard_fee_payment_balance()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
DECLARE
  available_balance numeric(12, 2);
  invoice_student_id uuid;
  invoice_category_id uuid;
BEGIN
  SELECT invoice.balance_due, invoice.student_id, invoice.category_id
  INTO available_balance, invoice_student_id, invoice_category_id
  FROM public.fee_invoices AS invoice
  WHERE invoice.id = NEW.invoice_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invoice not found' USING ERRCODE = 'P0002';
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.invoice_id = NEW.invoice_id THEN
    available_balance := available_balance + OLD.amount_paid;
  END IF;
  IF NEW.amount_paid > available_balance THEN
    RAISE EXCEPTION 'Payment exceeds the remaining invoice balance' USING ERRCODE = '23514';
  END IF;
  IF NEW.student_id <> invoice_student_id OR NEW.category_id <> invoice_category_id THEN
    RAISE EXCEPTION 'Payment student or category does not match the invoice' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.log_deleted_fee_invoice()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  resolved_student_name text;
  resolved_student_code text;
  resolved_category_name text;
BEGIN
  SELECT concat_ws(' ', student.first_name, student.last_name),
         student.admission_number
  INTO resolved_student_name, resolved_student_code
  FROM public.students AS student
  WHERE student.id = OLD.student_id;

  SELECT category.name INTO resolved_category_name
  FROM public.fee_categories AS category
  WHERE category.id = OLD.category_id;

  INSERT INTO public.deleted_fee_records (
    original_invoice_id, invoice_number, student_id, student_name, student_code,
    category_id, category_name, billing_period, billing_month, total_amount,
    paid_amount, balance_due, status_at_deletion, deleted_by, raw_invoice_snapshot
  ) VALUES (
    OLD.id, OLD.invoice_number, OLD.student_id, resolved_student_name, resolved_student_code,
    OLD.category_id, resolved_category_name, OLD.billing_period, OLD.billing_month,
    OLD.total_amount, OLD.paid_amount, OLD.balance_due, OLD.status, auth.uid(), to_jsonb(OLD)
  );
  RETURN OLD;
END;
$function$;

CREATE OR REPLACE FUNCTION public.touch_fee_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_sync_invoice_payment_totals ON public.fee_payments;
CREATE TRIGGER trg_sync_invoice_payment_totals
AFTER INSERT OR UPDATE OR DELETE ON public.fee_payments
FOR EACH ROW EXECUTE FUNCTION public.sync_invoice_payment_totals();

DROP TRIGGER IF EXISTS trg_guard_fee_payment_balance ON public.fee_payments;
CREATE TRIGGER trg_guard_fee_payment_balance
BEFORE INSERT OR UPDATE ON public.fee_payments
FOR EACH ROW EXECUTE FUNCTION public.guard_fee_payment_balance();

DROP TRIGGER IF EXISTS trg_log_deleted_fee_invoice ON public.fee_invoices;
CREATE TRIGGER trg_log_deleted_fee_invoice
BEFORE DELETE ON public.fee_invoices
FOR EACH ROW EXECUTE FUNCTION public.log_deleted_fee_invoice();

DROP TRIGGER IF EXISTS fee_categories_touch_updated_at ON public.fee_categories;
CREATE TRIGGER fee_categories_touch_updated_at
BEFORE UPDATE ON public.fee_categories
FOR EACH ROW EXECUTE FUNCTION public.touch_fee_updated_at();

DROP TRIGGER IF EXISTS fee_structures_touch_updated_at ON public.fee_structures;
CREATE TRIGGER fee_structures_touch_updated_at
BEFORE UPDATE ON public.fee_structures
FOR EACH ROW EXECUTE FUNCTION public.touch_fee_updated_at();

DROP TRIGGER IF EXISTS student_fee_assignments_touch_updated_at ON public.student_fee_assignments;
CREATE TRIGGER student_fee_assignments_touch_updated_at
BEFORE UPDATE ON public.student_fee_assignments
FOR EACH ROW EXECUTE FUNCTION public.touch_fee_updated_at();

DROP TRIGGER IF EXISTS fee_invoices_touch_updated_at ON public.fee_invoices;
CREATE TRIGGER fee_invoices_touch_updated_at
BEFORE UPDATE ON public.fee_invoices
FOR EACH ROW EXECUTE FUNCTION public.touch_fee_updated_at();

ALTER TABLE public.fee_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fee_structures ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_fee_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fee_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fee_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.deleted_fee_records ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.fee_categories, public.fee_structures, public.fee_invoices,
  public.fee_payments, public.deleted_fee_records, public.student_fee_assignments TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.fee_categories, public.fee_structures, public.student_fee_assignments,
  public.fee_invoices, public.fee_payments TO authenticated;
GRANT UPDATE ON public.deleted_fee_records TO authenticated;

CREATE POLICY fee_categories_reader ON public.fee_categories FOR SELECT TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.user_profiles profile
  JOIN public.user_roles assignment ON assignment.user_id = profile.id
  JOIN public.roles role ON role.id = assignment.role_id
  WHERE profile.id = auth.uid() AND profile.is_active
    AND role.role_code IN ('SUPER_ADMIN', 'ACCOUNTANT', 'DIRECTOR', 'PRINCIPAL')
));
CREATE POLICY fee_categories_manager ON public.fee_categories FOR ALL TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.user_profiles profile
  JOIN public.user_roles assignment ON assignment.user_id = profile.id
  JOIN public.roles role ON role.id = assignment.role_id
  WHERE profile.id = auth.uid() AND profile.is_active
    AND role.role_code IN ('SUPER_ADMIN', 'ACCOUNTANT')
))
WITH CHECK (EXISTS (
  SELECT 1 FROM public.user_profiles profile
  JOIN public.user_roles assignment ON assignment.user_id = profile.id
  JOIN public.roles role ON role.id = assignment.role_id
  WHERE profile.id = auth.uid() AND profile.is_active
    AND role.role_code IN ('SUPER_ADMIN', 'ACCOUNTANT')
));

CREATE POLICY fee_structures_reader ON public.fee_structures FOR SELECT TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.user_profiles profile
  JOIN public.user_roles assignment ON assignment.user_id = profile.id
  JOIN public.roles role ON role.id = assignment.role_id
  WHERE profile.id = auth.uid() AND profile.is_active
    AND role.role_code IN ('SUPER_ADMIN', 'ACCOUNTANT', 'DIRECTOR', 'PRINCIPAL')
));
CREATE POLICY fee_structures_manager ON public.fee_structures FOR ALL TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.user_profiles profile
  JOIN public.user_roles assignment ON assignment.user_id = profile.id
  JOIN public.roles role ON role.id = assignment.role_id
  WHERE profile.id = auth.uid() AND profile.is_active
    AND role.role_code IN ('SUPER_ADMIN', 'ACCOUNTANT')
))
WITH CHECK (EXISTS (
  SELECT 1 FROM public.user_profiles profile
  JOIN public.user_roles assignment ON assignment.user_id = profile.id
  JOIN public.roles role ON role.id = assignment.role_id
  WHERE profile.id = auth.uid() AND profile.is_active
    AND role.role_code IN ('SUPER_ADMIN', 'ACCOUNTANT')
));

CREATE POLICY student_fee_assignments_reader ON public.student_fee_assignments FOR SELECT TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.user_profiles profile
  JOIN public.user_roles assignment ON assignment.user_id = profile.id
  JOIN public.roles role ON role.id = assignment.role_id
  WHERE profile.id = auth.uid() AND profile.is_active
    AND role.role_code IN ('SUPER_ADMIN', 'ACCOUNTANT', 'DIRECTOR', 'PRINCIPAL')
));
CREATE POLICY student_fee_assignments_manager ON public.student_fee_assignments FOR ALL TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.user_profiles profile
  JOIN public.user_roles assignment ON assignment.user_id = profile.id
  JOIN public.roles role ON role.id = assignment.role_id
  WHERE profile.id = auth.uid() AND profile.is_active
    AND role.role_code IN ('SUPER_ADMIN', 'ACCOUNTANT')
))
WITH CHECK (EXISTS (
  SELECT 1 FROM public.user_profiles profile
  JOIN public.user_roles assignment ON assignment.user_id = profile.id
  JOIN public.roles role ON role.id = assignment.role_id
  WHERE profile.id = auth.uid() AND profile.is_active
    AND role.role_code IN ('SUPER_ADMIN', 'ACCOUNTANT')
));

CREATE POLICY fee_invoices_reader ON public.fee_invoices FOR SELECT TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.user_profiles profile
  JOIN public.user_roles assignment ON assignment.user_id = profile.id
  JOIN public.roles role ON role.id = assignment.role_id
  WHERE profile.id = auth.uid() AND profile.is_active
    AND role.role_code IN ('SUPER_ADMIN', 'ACCOUNTANT', 'DIRECTOR', 'PRINCIPAL')
));
CREATE POLICY fee_invoices_manager ON public.fee_invoices FOR ALL TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.user_profiles profile
  JOIN public.user_roles assignment ON assignment.user_id = profile.id
  JOIN public.roles role ON role.id = assignment.role_id
  WHERE profile.id = auth.uid() AND profile.is_active
    AND role.role_code IN ('SUPER_ADMIN', 'ACCOUNTANT')
))
WITH CHECK (EXISTS (
  SELECT 1 FROM public.user_profiles profile
  JOIN public.user_roles assignment ON assignment.user_id = profile.id
  JOIN public.roles role ON role.id = assignment.role_id
  WHERE profile.id = auth.uid() AND profile.is_active
    AND role.role_code IN ('SUPER_ADMIN', 'ACCOUNTANT')
));

CREATE POLICY fee_payments_reader ON public.fee_payments FOR SELECT TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.user_profiles profile
  JOIN public.user_roles assignment ON assignment.user_id = profile.id
  JOIN public.roles role ON role.id = assignment.role_id
  WHERE profile.id = auth.uid() AND profile.is_active
    AND role.role_code IN ('SUPER_ADMIN', 'ACCOUNTANT', 'DIRECTOR', 'PRINCIPAL')
));
CREATE POLICY fee_payments_manager ON public.fee_payments FOR ALL TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.user_profiles profile
  JOIN public.user_roles assignment ON assignment.user_id = profile.id
  JOIN public.roles role ON role.id = assignment.role_id
  WHERE profile.id = auth.uid() AND profile.is_active
    AND role.role_code IN ('SUPER_ADMIN', 'ACCOUNTANT')
))
WITH CHECK (EXISTS (
  SELECT 1 FROM public.user_profiles profile
  JOIN public.user_roles assignment ON assignment.user_id = profile.id
  JOIN public.roles role ON role.id = assignment.role_id
  WHERE profile.id = auth.uid() AND profile.is_active
    AND role.role_code IN ('SUPER_ADMIN', 'ACCOUNTANT')
));

CREATE POLICY deleted_fee_records_reader ON public.deleted_fee_records FOR SELECT TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.user_profiles profile
  JOIN public.user_roles assignment ON assignment.user_id = profile.id
  JOIN public.roles role ON role.id = assignment.role_id
  WHERE profile.id = auth.uid() AND profile.is_active
    AND role.role_code IN ('SUPER_ADMIN', 'ACCOUNTANT', 'DIRECTOR', 'PRINCIPAL')
));
CREATE POLICY deleted_fee_records_manager_update ON public.deleted_fee_records FOR UPDATE TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.user_profiles profile
  JOIN public.user_roles assignment ON assignment.user_id = profile.id
  JOIN public.roles role ON role.id = assignment.role_id
  WHERE profile.id = auth.uid() AND profile.is_active
    AND role.role_code IN ('SUPER_ADMIN', 'ACCOUNTANT')
))
WITH CHECK (EXISTS (
  SELECT 1 FROM public.user_profiles profile
  JOIN public.user_roles assignment ON assignment.user_id = profile.id
  JOIN public.roles role ON role.id = assignment.role_id
  WHERE profile.id = auth.uid() AND profile.is_active
    AND role.role_code IN ('SUPER_ADMIN', 'ACCOUNTANT')
));

CREATE POLICY fee_categories_parent_linked_select ON public.fee_categories
FOR SELECT TO authenticated
USING (
  (SELECT public.has_role('PARENT'::text))
  AND EXISTS (
    SELECT 1
    FROM public.fee_invoices AS invoice
    JOIN public.student_guardians AS guardian ON guardian.student_id = invoice.student_id
    JOIN public.parents AS parent ON parent.id = guardian.parent_id
    WHERE invoice.category_id = fee_categories.id
      AND parent.user_id = (SELECT auth.uid())
  )
);

CREATE POLICY fee_invoices_parent_linked_select ON public.fee_invoices
FOR SELECT TO authenticated
USING (
  (SELECT public.has_role('PARENT'::text))
  AND EXISTS (
    SELECT 1
    FROM public.student_guardians AS guardian
    JOIN public.parents AS parent ON parent.id = guardian.parent_id
    WHERE guardian.student_id = fee_invoices.student_id
      AND parent.user_id = (SELECT auth.uid())
  )
);

CREATE POLICY fee_payments_parent_linked_select ON public.fee_payments
FOR SELECT TO authenticated
USING (
  (SELECT public.has_role('PARENT'::text))
  AND EXISTS (
    SELECT 1
    FROM public.student_guardians AS guardian
    JOIN public.parents AS parent ON parent.id = guardian.parent_id
    WHERE guardian.student_id = fee_payments.student_id
      AND parent.user_id = (SELECT auth.uid())
  )
);

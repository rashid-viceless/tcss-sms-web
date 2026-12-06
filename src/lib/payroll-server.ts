import "server-only";

import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

const viewRoles = new Set([
  "SUPER_ADMIN",
  "ACCOUNTANT",
  "DIRECTOR",
  "PRINCIPAL",
]);
const managerRoles = new Set(["SUPER_ADMIN", "ACCOUNTANT"]);
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function failure(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" && uuidPattern.test(value);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return false;

  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

function databaseFailure(
  error: { code?: string; message?: string },
  operation: string
) {
  console.error(`Payroll ${operation} error:`, error);

  if (error.code === "23505") {
    return failure("A payroll record already exists for this employee and month.", 409);
  }
  if (error.code === "23503") {
    return failure("The referenced employee or payroll record could not be found.", 409);
  }
  if (error.code === "42501") {
    return failure("The database denied this operation. Verify the authenticated-role grant and RLS policy.", 403);
  }
  if (
    error.code === "42P01" ||
    error.code === "42703" ||
    error.code === "PGRST204" ||
    error.code === "PGRST205"
  ) {
    return failure("The payroll database schema is unavailable or does not match this feature.", 503);
  }

  return failure(`Unable to ${operation}.`, 500);
}

async function authorize(
  request: Request,
  requireManager = false
): Promise<{
  supabase: Awaited<ReturnType<typeof createClient>>;
  roles: string[];
  response: null | NextResponse;
}> {
  if (requireManager && !isSameOrigin(request)) {
    return {
      supabase: null as never,
      roles: [],
      response: failure("Forbidden request origin.", 403),
    };
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      supabase: null as never,
      roles: [],
      response: failure("Unauthorized. Please log in.", 401),
    };
  }

  const { data: profile, error: profileError } = await supabase
    .from("user_profiles")
    .select("is_active")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError) {
    console.error("Payroll profile lookup error:", profileError);
    return {
      supabase: null as never,
      roles: [],
      response: failure("Unable to verify the active user profile.", 500),
    };
  }

  if (!profile?.is_active) {
    return {
      supabase: null as never,
      roles: [],
      response: failure("An active user profile is required.", 403),
    };
  }

  const { data: assignments, error: roleError } = await supabase
    .from("user_roles")
    .select("roles(role_code)")
    .eq("user_id", user.id);

  if (roleError) {
    console.error("Payroll role lookup error:", roleError);
    return {
      supabase: null as never,
      roles: [],
      response: failure("Unable to verify Payroll access.", 500),
    };
  }

  const roles = (assignments || []).flatMap((assignment) => {
    const roleData = assignment.roles;
    const role = Array.isArray(roleData) ? roleData[0] : roleData;
    return role?.role_code ? [role.role_code] : [];
  });

  const allowed = requireManager
    ? roles.some((role) => managerRoles.has(role))
    : roles.some((role) => viewRoles.has(role));

  if (!allowed) {
    return {
      supabase: null as never,
      roles,
      response: failure(
        requireManager
          ? "SUPER_ADMIN or ACCOUNTANT access is required to manage payroll."
          : "Payroll access is not available.",
        403
      ),
    };
  }

  return { supabase, roles, response: null };
}

function toCurrency(value: number | string | null | undefined) {
  const amount = Number(value ?? 0);
  if (!Number.isFinite(amount)) return 0;
  return amount;
}

function toMonthLabel(value: string | null | undefined) {
  if (!value) return "Not available";
  const normalized = value.length === 7 ? `${value}-01` : value;
  const parsed = new Date(`${normalized}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat("en", {
    month: "long",
    year: "numeric",
  }).format(parsed);
}

export async function listPayrollComponents(request: Request) {
  const access = await authorize(request);
  if (access.response) return access.response;

  const supabase = access.supabase;
  const staffId = new URL(request.url).searchParams.get("staff_id") || "";

  let query = supabase
    .from("staff_salary_components")
    .select(
      "id, staff_id, component_type, component_name, amount, is_active, effective_from, effective_to, staff:staff_id(id, first_name, last_name, employee_number)"
    )
    .order("component_name", { ascending: true });

  if (staffId) query = query.eq("staff_id", staffId);

  const { data, error } = await query;
  if (error) return databaseFailure(error, "load salary components");

  return NextResponse.json({
    components: (data || []).map((component) => {
      const staff = Array.isArray(component.staff) ? component.staff[0] : component.staff;
      return {
        id: component.id,
        staff_id: component.staff_id,
        component_type: component.component_type,
        component_name: component.component_name,
        amount: toCurrency(component.amount),
        is_active: component.is_active,
        effective_from: component.effective_from,
        effective_to: component.effective_to,
        staff_name: staff ? `${staff.first_name || ""} ${staff.last_name || ""}`.trim() : "Unknown staff",
        employee_number: staff?.employee_number || "—",
      };
    }),
  });
}

export async function upsertPayrollComponent(request: Request) {
  const access = await authorize(request, true);
  if (access.response) return access.response;

  const { body, response } = await readJsonObject(request);
  if (response || !body) return response;

  if (body.action === "toggle") {
    const componentId = typeof body.id === "string" ? body.id : "";
    if (!isUuid(componentId)) {
      return failure("A valid component ID is required.", 400);
    }

    const { data: current, error: lookupError } = await access.supabase
      .from("staff_salary_components")
      .select("id, is_active")
      .eq("id", componentId)
      .maybeSingle();

    if (lookupError) return databaseFailure(lookupError, "update salary component status");
    if (!current) return failure("The selected salary component could not be found.", 404);

    const { data, error } = await access.supabase
      .from("staff_salary_components")
      .update({ is_active: !current.is_active })
      .eq("id", componentId)
      .select("id, staff_id, component_type, component_name, amount, is_active, effective_from, effective_to")
      .single();

    if (error) return databaseFailure(error, "toggle salary component");
    return NextResponse.json({ component: data }, { status: 200 });
  }

  const componentType = typeof body.component_type === "string" ? body.component_type.trim().toLowerCase() : "";
  const componentName = typeof body.component_name === "string" ? body.component_name.trim() : "";
  const staffId = typeof body.staff_id === "string" ? body.staff_id.trim() : "";
  const amountValue = Number(body.amount ?? 0);
  const isActiveValue = body.is_active === undefined ? true : Boolean(body.is_active);

  if (!isUuid(staffId)) return failure("The selected staff member is required.", 400);
  if (!componentType || !["allowance", "deduction"].includes(componentType)) {
    return failure("Component type must be allowance or deduction.", 400);
  }
  if (!componentName) return failure("Component name is required.", 400);
  if (!Number.isFinite(amountValue) || amountValue <= 0) {
    return failure("Component amount must be greater than zero.", 400);
  }

  const payload = {
    id: typeof body.id === "string" && body.id.trim() ? body.id.trim() : undefined,
    staff_id: staffId,
    component_type: componentType,
    component_name: componentName,
    amount: Number(amountValue.toFixed(2)),
    is_active: isActiveValue,
    effective_from: typeof body.effective_from === "string" && body.effective_from ? body.effective_from : null,
    effective_to: typeof body.effective_to === "string" && body.effective_to ? body.effective_to : null,
  };

  const baseQuery = access.supabase.from("staff_salary_components");
  const operation = payload.id
    ? baseQuery.update(payload).eq("id", payload.id)
    : baseQuery.insert(payload);

  const { data, error } = await operation.select(
    "id, staff_id, component_type, component_name, amount, is_active, effective_from, effective_to"
  );

  if (error) return databaseFailure(error, "save salary component");

  return NextResponse.json(
    { component: Array.isArray(data) ? data[0] : data },
    { status: payload.id ? 200 : 201 }
  );
}

export async function getPayrollDetail(request: Request, payrollId: unknown) {
  const access = await authorize(request);
  if (access.response) return access.response;
  if (!isUuid(payrollId)) return failure("A valid payroll ID is required.", 400);

  const supabase = access.supabase;
  const [{ data: payrollRow, error: payrollError }, { data: items, error: itemsError }, { data: payments, error: paymentsError }] = await Promise.all([
    supabase
      .from("payroll")
      .select("id, staff_id, salary_month, basic_salary, allowances, deductions, net_salary, payroll_status, generated_at, salary_slip_number, remarks, staff:staff_id(id, first_name, last_name, employee_number, department_id, employment_status)")
      .eq("id", payrollId)
      .maybeSingle(),
    supabase
      .from("payroll_items")
      .select("id, payroll_id, staff_salary_component_id, component_type, component_name, amount, source, remarks")
      .eq("payroll_id", payrollId)
      .order("created_at", { ascending: false }),
    supabase
      .from("salary_payments")
      .select("id, payroll_id, payment_number, payment_date, amount, payment_method, transaction_reference, paid_by, remarks")
      .eq("payroll_id", payrollId)
      .order("payment_date", { ascending: false }),
  ]);

  if (payrollError) return databaseFailure(payrollError, "load payroll detail");
  if (itemsError) return databaseFailure(itemsError, "load payroll adjustments");
  if (paymentsError) return databaseFailure(paymentsError, "load payroll payments");
  if (!payrollRow) return failure("The requested payroll record was not found.", 404);

  const staff = Array.isArray(payrollRow.staff) ? payrollRow.staff[0] : payrollRow.staff;

  return NextResponse.json({
    payroll: {
      ...payrollRow,
      employee_name: staff ? `${staff.first_name || ""} ${staff.last_name || ""}`.trim() : "Unknown staff",
      employee_number: staff?.employee_number || "—",
      department_id: staff?.department_id || null,
      employment_status: staff?.employment_status || null,
    },
    items: (items || []).map((item) => ({
      ...item,
      amount: toCurrency(item.amount),
    })),
    payments: (payments || []).map((payment) => ({
      ...payment,
      amount: toCurrency(payment.amount),
    })),
  });
}

export async function createPayrollAdjustment(request: Request, payrollId: unknown) {
  const access = await authorize(request, true);
  if (access.response) return access.response;
  if (!isUuid(payrollId)) return failure("A valid payroll ID is required.", 400);

  const { body, response } = await readJsonObject(request);
  if (response || !body) return response;

  const componentType = typeof body.component_type === "string" ? body.component_type.trim().toLowerCase() : "";
  const componentName = typeof body.component_name === "string" ? body.component_name.trim() : "";
  const amountValue = Number(body.amount ?? 0);

  if (!componentType || !["allowance", "deduction"].includes(componentType)) {
    return failure("Adjustment type must be allowance or deduction.", 400);
  }
  if (!componentName) return failure("Adjustment title is required.", 400);
  if (!Number.isFinite(amountValue) || amountValue <= 0) {
    return failure("Adjustment amount must be greater than zero.", 400);
  }

  const { data: payroll, error: payrollError } = await access.supabase
    .from("payroll")
    .select("id")
    .eq("id", payrollId)
    .maybeSingle();

  if (payrollError) return databaseFailure(payrollError, "verify payroll record");
  if (!payroll) return failure("The selected payroll record could not be found.", 404);

  const { data, error } = await access.supabase
    .from("payroll_items")
    .insert({
      payroll_id: payrollId,
      component_type: componentType,
      component_name: componentName,
      amount: Number(amountValue.toFixed(2)),
      source: "manual_adjustment",
      remarks: typeof body.remarks === "string" ? body.remarks.trim() || null : null,
    })
    .select("id, payroll_id, component_type, component_name, amount, source, remarks")
    .single();

  if (error) return databaseFailure(error, "save payroll adjustment");

  return NextResponse.json({ item: { ...data, amount: toCurrency(data.amount) } }, { status: 201 });
}

export async function createPayrollPayment(request: Request, payrollId: unknown) {
  const access = await authorize(request, true);
  if (access.response) return access.response;
  if (!isUuid(payrollId)) return failure("A valid payroll ID is required.", 400);

  const { body, response } = await readJsonObject(request);
  if (response || !body) return response;

  const amountValue = Number(body.amount ?? 0);
  const paymentMethod = typeof body.payment_method === "string" ? body.payment_method.trim() : "";
  const paymentDate = typeof body.payment_date === "string" && body.payment_date ? body.payment_date : new Date().toISOString().slice(0, 10);

  if (!Number.isFinite(amountValue) || amountValue <= 0) {
    return failure("Payment amount must be greater than zero.", 400);
  }
  if (!paymentMethod) return failure("Payment method is required.", 400);

  const { data: payroll, error: payrollError } = await access.supabase
    .from("payroll")
    .select("id, payroll_status, net_salary")
    .eq("id", payrollId)
    .maybeSingle();

  if (payrollError) return databaseFailure(payrollError, "verify payroll payment");
  if (!payroll) return failure("The selected payroll record could not be found.", 404);

  const paymentNumber =
    typeof body.payment_number === "string" && body.payment_number.trim()
      ? body.payment_number.trim()
      : `PAY-${Date.now()}`;

  const { data, error } = await access.supabase
    .from("salary_payments")
    .insert({
      payroll_id: payrollId,
      payment_number: paymentNumber,
      payment_date: paymentDate,
      amount: Number(amountValue.toFixed(2)),
      payment_method: paymentMethod,
      transaction_reference: typeof body.transaction_reference === "string" ? body.transaction_reference.trim() || null : null,
      paid_by: typeof body.paid_by === "string" ? body.paid_by.trim() || null : null,
      remarks: typeof body.remarks === "string" ? body.remarks.trim() || null : null,
    })
    .select("id, payroll_id, payment_number, payment_date, amount, payment_method, transaction_reference, paid_by, remarks")
    .single();

  if (error) return databaseFailure(error, "save salary payment");

  return NextResponse.json({ payment: { ...data, amount: toCurrency(data.amount) }, payroll, message: "Payment recorded successfully." }, { status: 201 });
}

export async function exportPayrollCsv(request: Request) {
  const access = await authorize(request);
  if (access.response) return access.response;

  const url = new URL(request.url);
  const salaryMonth = url.searchParams.get("salary_month") || "";
  const status = url.searchParams.get("payroll_status") || "";
  const departmentId = url.searchParams.get("department_id") || "";
  const search = (url.searchParams.get("search") || "").trim();

  const supabase = access.supabase;
  const [{ data: departments, error: departmentError }, { data: payrollRows, error: payrollError }] = await Promise.all([
    supabase.from("departments").select("id, department_name").order("department_name", { ascending: true }),
    supabase
      .from("payroll")
      .select("id, staff_id, salary_month, basic_salary, allowances, deductions, net_salary, payroll_status, generated_at, salary_slip_number, staff:staff_id(id, first_name, last_name, employee_number, department_id)")
      .order("generated_at", { ascending: false }),
  ]);

  if (departmentError) return databaseFailure(departmentError, "load payroll export departments");
  if (payrollError) return databaseFailure(payrollError, "load payroll export data");

  const departmentMap = new Map((departments || []).map((department) => [department.id, department.department_name]));
  const rows = (payrollRows || []).filter((row) => {
    if (salaryMonth && row.salary_month !== salaryMonth) return false;
    if (status && row.payroll_status !== status) return false;
    const staff = Array.isArray(row.staff) ? row.staff[0] : row.staff;
    if (departmentId && staff?.department_id !== departmentId) return false;
    if (search) {
      const text = `${staff?.employee_number || ""} ${staff?.first_name || ""} ${staff?.last_name || ""}`.toLowerCase();
      if (!text.includes(search.toLowerCase())) return false;
    }
    return true;
  });

  const csvHeader = ["salary_month", "employee_number", "employee_name", "department", "basic_salary", "allowances", "deductions", "net_salary", "payroll_status", "salary_slip_number"];
  const csvBody = rows.map((row) => {
    const staff = Array.isArray(row.staff) ? row.staff[0] : row.staff;
    return [
      row.salary_month || "",
      staff?.employee_number || "",
      `${staff?.first_name || ""} ${staff?.last_name || ""}`.trim(),
      departmentMap.get(staff?.department_id || "") || "Unassigned",
      String(toCurrency(row.basic_salary)),
      String(toCurrency(row.allowances)),
      String(toCurrency(row.deductions)),
      String(toCurrency(row.net_salary)),
      row.payroll_status || "",
      row.salary_slip_number || "",
    ];
  });

  const content = [csvHeader, ...csvBody].map((row) => row.map((cell) => `"${String(cell ?? "").replace(/"/g, '""')}"`).join(",")).join("\r\n");

  return new NextResponse(content, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="payroll-export-${salaryMonth || "all-months"}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}

export async function listPayrollOverview(request: Request) {
  const access = await authorize(request);
  if (access.response) return access.response;

  const supabase = access.supabase;
  const url = new URL(request.url);
  const salaryMonth = url.searchParams.get("salary_month") || "";
  const departmentId = url.searchParams.get("department_id") || "";
  const employmentStatus = url.searchParams.get("employment_status") || "";
  const payrollStatus = url.searchParams.get("payroll_status") || "";
  const search = (url.searchParams.get("search") || "").trim();

  const [{ data: departments, error: departmentError }, { data: staffRows, error: staffError }, { data: payrollRows, error: payrollError }, { data: componentsRows, error: componentsError }, { data: paymentRows, error: paymentError }, { data: itemsRows, error: itemsError }] = await Promise.all([
    supabase
      .from("departments")
      .select("id, department_name")
      .order("department_name", { ascending: true }),
    supabase
      .from("staff")
      .select("id, employee_number, first_name, last_name, employment_status, base_salary, department_id, designation_id, photo_url")
      .order("first_name", { ascending: true }),
    supabase
      .from("payroll")
      .select("id, staff_id, salary_month, basic_salary, allowances, deductions, net_salary, payroll_status, generated_at, salary_slip_number, approved_at, approved_by, remarks, staff:staff_id(id, first_name, last_name, employee_number, department_id, employment_status)")
      .order("generated_at", { ascending: false }),
    supabase
      .from("staff_salary_components")
      .select("id, staff_id, component_type, component_name, amount, is_active, effective_from, effective_to")
      .order("component_name", { ascending: true }),
    supabase
      .from("salary_payments")
      .select("id, payroll_id, payment_number, payment_date, amount, payment_method, transaction_reference, paid_by, remarks")
      .order("payment_date", { ascending: false }),
    supabase
      .from("payroll_items")
      .select("id, payroll_id, staff_salary_component_id, component_type, component_name, amount, source, remarks")
      .order("created_at", { ascending: false }),
  ]);

  if (departmentError) return databaseFailure(departmentError, "load payroll departments");
  if (staffError) return databaseFailure(staffError, "load payroll staff");
  if (payrollError) return databaseFailure(payrollError, "load payroll records");
  if (componentsError) return databaseFailure(componentsError, "load salary components");
  if (paymentError) return databaseFailure(paymentError, "load salary payments");
  if (itemsError) return databaseFailure(itemsError, "load payroll breakdowns");

  const departmentMap = new Map(
    (departments || []).map((department) => [department.id, department.department_name])
  );

  const staffRecords = (staffRows || []).filter((staff) => {
    if (departmentId && staff.department_id !== departmentId) return false;
    if (employmentStatus && staff.employment_status !== employmentStatus) return false;
    if (search) {
      const text = `${staff.employee_number || ""} ${staff.first_name || ""} ${staff.last_name || ""}`.toLowerCase();
      if (!text.includes(search.toLowerCase())) return false;
    }
    return true;
  });

  const baseStaffIds = new Set(staffRecords.map((item) => item.id));
  const activeStaffBase = staffRecords.filter((item) => item.employment_status === "active");

  const allowanceRows = (componentsRows || []).filter((row) => {
    if (row.component_type !== "allowance") return false;
    if (row.is_active === false) return false;
    return baseStaffIds.has(row.staff_id);
  });

  const deductionRows = (componentsRows || []).filter((row) => {
    if (row.component_type !== "deduction") return false;
    if (row.is_active === false) return false;
    return baseStaffIds.has(row.staff_id);
  });

  const payrollList = (payrollRows || []).filter((row) => {
    if (salaryMonth && row.salary_month !== salaryMonth) return false;
    if (payrollStatus && row.payroll_status !== payrollStatus) return false;
    if (search) {
      const staff = Array.isArray(row.staff) ? row.staff[0] : row.staff;
      const text = `${staff?.employee_number || ""} ${staff?.first_name || ""} ${staff?.last_name || ""}`.toLowerCase();
      if (!text.includes(search.toLowerCase())) return false;
    }
    return true;
  });

  const monthlyDeductionMap = new Map<string, number>();
  const monthlyAllowanceMap = new Map<string, number>();
  const monthlyBaseMap = new Map<string, number>();

  for (const staff of activeStaffBase) {
    const allowance = allowanceRows
      .filter((row) => row.staff_id === staff.id)
      .reduce((total, row) => total + toCurrency(row.amount), 0);
    const deduction = deductionRows
      .filter((row) => row.staff_id === staff.id)
      .reduce((total, row) => total + toCurrency(row.amount), 0);

    monthlyAllowanceMap.set(staff.id, allowance);
    monthlyDeductionMap.set(staff.id, deduction);
    monthlyBaseMap.set(staff.id, toCurrency(staff.base_salary));
  }

  const summary = {
    active_staff: activeStaffBase.length,
    total_basic_salary: [...activeStaffBase].reduce(
      (total, staff) => total + toCurrency(staff.base_salary),
      0
    ),
    total_allowances: [...allowanceRows].reduce(
      (total, row) => total + toCurrency(row.amount),
      0
    ),
    total_deductions: [...deductionRows].reduce(
      (total, row) => total + toCurrency(row.amount),
      0
    ),
    total_net_payroll: [...activeStaffBase].reduce((total, staff) => {
      const allowance = monthlyAllowanceMap.get(staff.id) || 0;
      const deduction = monthlyDeductionMap.get(staff.id) || 0;
      return total + (toCurrency(staff.base_salary) + allowance - deduction);
    }, 0),
    total_paid: [...paymentRows || []].reduce((total, row) => total + toCurrency(row.amount), 0),
    remaining_balance: 0,
    draft_payroll_count: payrollList.filter((row) => row.payroll_status === "draft").length,
  };

  summary.remaining_balance = summary.total_net_payroll - summary.total_paid;

  const statusOverview = ["draft", "approved", "paid", "cancelled"].map((status) => ({
    status,
    count: payrollList.filter((row) => row.payroll_status === status).length,
  }));

  const recentPayments = (paymentRows || [])
    .slice(0, 8)
    .map((payment) => {
      const payroll = (payrollRows || []).find((row) => row.id === payment.payroll_id);
      const staff = payroll && Array.isArray(payroll.staff) ? payroll.staff[0] : null;
      return {
        id: payment.id,
        payment_number: payment.payment_number,
        payment_date: payment.payment_date,
        amount: toCurrency(payment.amount),
        payment_method: payment.payment_method,
        employee_name: staff ? `${staff.first_name || ""} ${staff.last_name || ""}`.trim() : "Unknown staff",
        employee_number: staff?.employee_number || "—",
      };
    });

  const staffSummary = [...staffRecords]
    .map((staff) => {
      const allowance = allowanceRows
        .filter((row) => row.staff_id === staff.id)
        .reduce((total, row) => total + toCurrency(row.amount), 0);
      const deduction = deductionRows
        .filter((row) => row.staff_id === staff.id)
        .reduce((total, row) => total + toCurrency(row.amount), 0);
      const payroll = (payrollRows || []).find(
        (row) => row.staff_id === staff.id && (!salaryMonth || row.salary_month === salaryMonth)
      );
      return {
        id: staff.id,
        employee_number: staff.employee_number,
        employee_name: `${staff.first_name || ""} ${staff.last_name || ""}`.trim(),
        employment_status: staff.employment_status,
        department_name: departmentMap.get(staff.department_id || "") || "Unassigned",
        base_salary: toCurrency(staff.base_salary),
        allowances: allowance,
        deductions: deduction,
        net_salary: toCurrency(staff.base_salary) + allowance - deduction,
        payroll_status: payroll?.payroll_status || "not_started",
        salary_month: payroll?.salary_month || salaryMonth || "",
      };
    })
    .sort((left, right) => left.employee_name.localeCompare(right.employee_name));

  const payrollEntries = (payrollList || [])
    .map((payroll) => ({
      id: payroll.id,
      staff_id: payroll.staff_id,
      salary_month: payroll.salary_month,
      basic_salary: toCurrency(payroll.basic_salary),
      allowances: toCurrency(payroll.allowances),
      deductions: toCurrency(payroll.deductions),
      net_salary: toCurrency(payroll.net_salary),
      payroll_status: payroll.payroll_status,
      generated_at: payroll.generated_at,
      salary_slip_number: payroll.salary_slip_number,
      employee_number: Array.isArray(payroll.staff) ? payroll.staff[0]?.employee_number || "" : "",
      employee_name: Array.isArray(payroll.staff)
        ? `${payroll.staff[0]?.first_name || ""} ${payroll.staff[0]?.last_name || ""}`.trim()
        : "",
      department_name: departmentMap.get(
        Array.isArray(payroll.staff) ? payroll.staff[0]?.department_id || "" : ""
      ) || "Unassigned",
      items: (itemsRows || [])
        .filter((item) => item.payroll_id === payroll.id)
        .map((item) => ({
          id: item.id,
          component_name: item.component_name,
          component_type: item.component_type,
          amount: toCurrency(item.amount),
          source: item.source,
          remarks: item.remarks,
        })),
    }))
    .sort((left, right) => (right.generated_at || "").localeCompare(left.generated_at || ""));

  const monthOptions = Array.from(
    new Set([
      ...((payrollRows || []).map((row) => row.salary_month).filter(Boolean)),
      ...((staffRows || []).map(() => salaryMonth).filter(Boolean)),
    ])
  ).sort((left, right) => right.localeCompare(left));

  return NextResponse.json(
    {
      can_manage: access.roles.some((role) => managerRoles.has(role)),
      departments: (departments || []).map((department) => ({
        id: department.id,
        department_name: department.department_name,
      })),
      summary,
      status_overview: statusOverview,
      recent_payments: recentPayments,
      staff_summary: staffSummary,
      payroll_rows: payrollEntries,
      months: monthOptions,
      salary_month_label: toMonthLabel(salaryMonth),
    },
    { headers: { "Cache-Control": "private, no-store", Vary: "Cookie" } }
  );
}

export async function generateMonthlyPayroll(request: Request) {
  const access = await authorize(request, true);
  if (access.response) return access.response;

  const { body, response } = await readJsonObject(request);
  if (response || !body) return response;

  const salaryMonth =
    typeof body.salary_month === "string" && body.salary_month.trim()
      ? body.salary_month.trim()
      : "";

  if (!salaryMonth || !/^\d{4}-\d{2}$/.test(salaryMonth)) {
    return failure("Select a valid salary month in YYYY-MM format.", 400);
  }

  const normalizedMonth = `${salaryMonth}-01`;

  try {
    const { data, error } = await access.supabase.rpc("generate_monthly_payroll", {
      p_salary_month: normalizedMonth,
    });

    if (error) return databaseFailure(error, "generate monthly payroll");

    return NextResponse.json({
      generated_count: Number(data) || 0,
      salary_month: salaryMonth,
      message: `Generated ${Number(data) || 0} payroll records for ${toMonthLabel(normalizedMonth)}.`,
    }, { status: 201 });
  } catch (error) {
    console.error("Payroll generation failed:", error);
    return failure("Unable to generate payroll for the selected month.", 500);
  }
}

async function readJsonObject(request: Request) {
  if (
    !(request.headers.get("content-type") || "")
      .toLowerCase()
      .includes("application/json")
  ) {
    return {
      body: null,
      response: failure("Content-Type must be application/json.", 415),
    };
  }

  try {
    const body: unknown = await request.json();
    if (!isObject(body)) {
      return {
        body: null,
        response: failure("Request body must be a JSON object.", 400),
      };
    }
    return { body, response: null };
  } catch {
    return {
      body: null,
      response: failure("Invalid JSON request body.", 400),
    };
  }
}

export async function approvePayroll(request: Request, payrollId: unknown) {
  const access = await authorize(request, true);
  if (access.response) return access.response;
  if (!isUuid(payrollId)) {
    return failure("A valid payroll ID is required.", 400);
  }

  const { body, response } = await readJsonObject(request);
  if (response || !body) return response;

  const remarks =
    body.remarks === undefined || body.remarks === null || body.remarks === ""
      ? null
      : typeof body.remarks === "string"
        ? body.remarks.trim() || null
        : undefined;

  if (remarks === undefined) {
    return failure("Approval remarks must be text or null.", 400);
  }

  try {
    const { data, error } = await access.supabase.rpc("approve_monthly_payroll", {
      p_payroll_id: payrollId,
      p_remarks: remarks,
    });

    if (error) return databaseFailure(error, "approve payroll");

    return NextResponse.json({
      approved: true,
      payroll_id: payrollId,
      result: data,
    });
  } catch (error) {
    console.error("Payroll approval failed:", error);
    return failure("Unable to approve the payroll.", 500);
  }
}

export async function authorizePayrollPage() {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) return { authenticated: false, allowed: false };

  const { data: profile, error: profileError } = await supabase
    .from("user_profiles")
    .select("is_active")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError) {
    console.error("Payroll page profile lookup error:", profileError);
    return { authenticated: true, allowed: false };
  }

  if (!profile?.is_active) return { authenticated: true, allowed: false };

  const { data: assignments, error: roleError } = await supabase
    .from("user_roles")
    .select("roles(role_code)")
    .eq("user_id", user.id);

  if (roleError) {
    console.error("Payroll page role lookup error:", roleError);
    return { authenticated: true, allowed: false };
  }

  const allowed = (assignments || []).some((assignment) => {
    const roleData = assignment.roles;
    const role = Array.isArray(roleData) ? roleData[0] : roleData;
    return role?.role_code && viewRoles.has(role.role_code);
  });

  return { authenticated: true, allowed };
}

import "server-only";

import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

const viewRoles = new Set(["SUPER_ADMIN", "ACCOUNTANT", "DIRECTOR", "TEACHER"]);
const managerRoles = new Set(["SUPER_ADMIN", "ACCOUNTANT"]);
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const paymentMethods = new Set(["cash", "bank", "online", "cheque", "card"]);

type SalaryAccess = {
  supabase: Awaited<ReturnType<typeof createClient>>;
  userId: string;
  roles: string[];
  staffId: string | null;
  response: NextResponse | null;
};

type StaffRow = {
  staff_id: string;
  employee_number: string;
  employee_name: string;
  photo_url: string | null;
  designation_name: string | null;
  base_salary: number | string;
  employment_status: string;
  present_days: number;
  absent_days: number;
  leave_days: number;
  late_days: number;
};

function failure(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" && uuidPattern.test(value);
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

function asAmount(value: number | string | null | undefined) {
  const amount = Number(value ?? 0);
  return Number.isFinite(amount) ? amount : 0;
}

function schemaError(error: { code?: string; message?: string }, operation: string) {
  console.error(`Salary ${operation} error:`, error);
  if (error.code === "42501") {
    return failure("The database denied this operation under the current role or RLS policy.", 403);
  }
  if (error.code === "23505") {
    return failure("A salary record already exists for this employee and month.", 409);
  }
  if (error.code === "23503") {
    return failure("The referenced staff or salary record could not be found.", 409);
  }
  if (["42P01", "42703", "PGRST202", "PGRST204", "PGRST205", "42883"].includes(error.code || "")) {
    return failure("The required salary database objects are unavailable. Review the approved SQL proposal.", 503);
  }
  return failure(`Unable to ${operation}.`, 500);
}

async function authorize(request: Request, managerOnly = false): Promise<SalaryAccess> {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      supabase,
      userId: "",
      roles: [],
      staffId: null,
      response: failure("Unauthorized. Please log in.", 401),
    };
  }

  const { data: profile, error: profileError } = await supabase
    .from("user_profiles")
    .select("is_active")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError) {
    console.error("Salary profile lookup error:", profileError);
    return {
      supabase,
      userId: user.id,
      roles: [],
      staffId: null,
      response: failure("Unable to verify the active user profile.", 500),
    };
  }
  if (!profile?.is_active) {
    return {
      supabase,
      userId: user.id,
      roles: [],
      staffId: null,
      response: failure("An active user profile is required.", 403),
    };
  }

  const { data: assignments, error: rolesError } = await supabase
    .from("user_roles")
    .select("roles(role_code)")
    .eq("user_id", user.id);

  if (rolesError) {
    console.error("Salary role lookup error:", rolesError);
    return {
      supabase,
      userId: user.id,
      roles: [],
      staffId: null,
      response: failure("Unable to verify Salary Management permissions.", 500),
    };
  }

  const roles = (assignments || []).flatMap((assignment) => {
    const roleData = assignment.roles;
    const role = Array.isArray(roleData) ? roleData[0] : roleData;
    return role?.role_code ? [role.role_code] : [];
  });
  const allowed = managerOnly
    ? roles.some((role) => managerRoles.has(role))
    : roles.some((role) => viewRoles.has(role));

  if (!allowed) {
    return {
      supabase,
      userId: user.id,
      roles,
      staffId: null,
      response: failure(
        managerOnly
          ? "SUPER_ADMIN or ACCOUNTANT access is required to manage salaries."
          : "Salary Management access is not available.",
        403
      ),
    };
  }

  let staffId: string | null = null;
  if (roles.includes("TEACHER") && !roles.some((role) => managerRoles.has(role))) {
    const { data, error } = await supabase.rpc("get_own_teacher_attendance_staff_id");
    if (error) {
      console.error("Salary self identity lookup error:", error);
      return {
        supabase,
        userId: user.id,
        roles,
        staffId: null,
        response: failure("Unable to verify the Teacher staff record.", 500),
      };
    }
    if (!data) {
      return {
        supabase,
        userId: user.id,
        roles,
        staffId: null,
        response: failure("No Teacher staff record is linked to this account.", 403),
      };
    }
    staffId = data;
  }

  return { supabase, userId: user.id, roles, staffId, response: null };
}

async function readJsonObject(request: Request) {
  if (!(request.headers.get("content-type") || "").toLowerCase().includes("application/json")) {
    return { body: null, response: failure("Content-Type must be application/json.", 415) };
  }
  try {
    const body: unknown = await request.json();
    return isObject(body)
      ? { body, response: null }
      : { body: null, response: failure("Request body must be a JSON object.", 400) };
  } catch {
    return { body: null, response: failure("Invalid JSON request body.", 400) };
  }
}

function validMonth(value: string) {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

function validDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function monthRange(year: number) {
  return { start: `${year}-01-01`, end: `${year + 1}-01-01` };
}

function amountMap<T extends { payroll_id: string; amount: number | string }>(
  rows: T[]
) {
  const map = new Map<string, number>();
  for (const row of rows) {
    map.set(row.payroll_id, (map.get(row.payroll_id) || 0) + asAmount(row.amount));
  }
  return map;
}

function paymentStatus(
  status: string,
  paidAmount: number,
  netSalary: number
) {
  if (status === "cancelled") return "cancelled";
  if (netSalary > 0 && paidAmount >= netSalary) return "paid";
  if (paidAmount > 0) return "partially_paid";
  if (status === "paid") return "approved";
  return status;
}

function summarize(rows: Array<{
  payroll_status: string;
  basic_salary: number;
  allowances: number;
  deductions: number;
  net_salary: number;
  paid_amount: number;
}>) {
  const included = rows.filter((row) => row.payroll_status !== "cancelled");
  const totals = included.reduce(
    (result, row) => {
      result.basic += row.basic_salary;
      result.allowances += row.allowances;
      result.deductions += row.deductions;
      result.net += row.net_salary;
      result.paid += row.paid_amount;
      result.remaining += Math.max(0, row.net_salary - row.paid_amount);
      return result;
    },
    { basic: 0, allowances: 0, deductions: 0, net: 0, paid: 0, remaining: 0 }
  );
  return {
    total_basic_salary: totals.basic,
    total_allowances: totals.allowances,
    total_deductions: totals.deductions,
    total_net_salary: totals.net,
    total_paid_amount: totals.paid,
    total_remaining_amount: totals.remaining,
    draft_count: rows.filter((row) => row.payroll_status === "draft").length,
    cancelled_count: rows.filter((row) => row.payroll_status === "cancelled").length,
  };
}

export async function listRecurringSalaryComponents(request: Request) {
  const access = await authorize(request, true);
  if (access.response) return access.response;

  const { data, error } = await access.supabase
    .from("staff_salary_components")
    .select("id, staff_id, component_type, component_name, amount, is_active, effective_from, effective_to")
    .order("component_name", { ascending: true });
  if (error) return schemaError(error, "load recurring salary components");

  return NextResponse.json(
    { components: (data || []).map((component) => ({ ...component, amount: asAmount(component.amount) })) },
    { headers: { "Cache-Control": "private, no-store", Vary: "Cookie" } }
  );
}

export async function saveRecurringSalaryComponent(request: Request) {
  if (!isSameOrigin(request)) return failure("Forbidden request origin.", 403);
  const access = await authorize(request, true);
  if (access.response) return access.response;
  const { body, response } = await readJsonObject(request);
  if (response || !body) return response;

  if (body.action === "toggle") {
    if (!isUuid(body.id)) return failure("A valid component ID is required.", 400);
    const { data: current, error: lookupError } = await access.supabase
      .from("staff_salary_components")
      .select("id, is_active")
      .eq("id", body.id)
      .maybeSingle();
    if (lookupError) return schemaError(lookupError, "read recurring salary component");
    if (!current) return failure("Recurring salary component not found.", 404);
    const { data, error } = await access.supabase
      .from("staff_salary_components")
      .update({ is_active: !current.is_active })
      .eq("id", body.id)
      .select("id, staff_id, component_type, component_name, amount, is_active, effective_from, effective_to")
      .single();
    if (error) return schemaError(error, "update recurring salary component");
    return NextResponse.json({ component: { ...data, amount: asAmount(data.amount) } });
  }

  const componentId = body.id === undefined || body.id === null || body.id === "" ? null : body.id;
  const staffId = typeof body.staff_id === "string" ? body.staff_id.trim() : "";
  const componentType = typeof body.component_type === "string" ? body.component_type.trim().toLowerCase() : "";
  const componentName = typeof body.component_name === "string" ? body.component_name.trim() : "";
  const amount = Number(body.amount);
  const effectiveFrom = typeof body.effective_from === "string" ? body.effective_from.trim() : "";
  const effectiveTo = typeof body.effective_to === "string" && body.effective_to.trim()
    ? body.effective_to.trim()
    : null;

  if (componentId !== null && !isUuid(componentId)) return failure("A valid component ID is required.", 400);
  if (!isUuid(staffId)) return failure("Select a valid staff member.", 400);
  if (!["allowance", "deduction"].includes(componentType)) return failure("Component type must be allowance or deduction.", 400);
  if (!componentName) return failure("Component name is required.", 400);
  if (!Number.isFinite(amount) || amount <= 0) return failure("Component amount must be greater than zero.", 400);
  if (!validDate(effectiveFrom)) return failure("Provide a valid effective start date.", 400);
  if (effectiveTo && (!validDate(effectiveTo) || effectiveTo < effectiveFrom)) {
    return failure("The end date must be valid and on or after the start date.", 400);
  }

  const values = {
    staff_id: staffId,
    component_type: componentType,
    component_name: componentName,
    amount: Number(amount.toFixed(2)),
    is_active: body.is_active === undefined ? true : body.is_active === true,
    effective_from: effectiveFrom,
    effective_to: effectiveTo,
  };
  const query = componentId
    ? access.supabase.from("staff_salary_components").update(values).eq("id", componentId)
    : access.supabase.from("staff_salary_components").insert(values);
  const { data, error } = await query
    .select("id, staff_id, component_type, component_name, amount, is_active, effective_from, effective_to")
    .single();
  if (error) return schemaError(error, "save recurring salary component");
  return NextResponse.json(
    { component: { ...data, amount: asAmount(data.amount) } },
    { status: componentId ? 200 : 201 }
  );
}

export async function authorizeSalaryPage() {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) return { authenticated: false, allowed: false, isTeacher: false };

  const { data: profile, error: profileError } = await supabase
    .from("user_profiles")
    .select("is_active")
    .eq("id", user.id)
    .maybeSingle();
  if (profileError) {
    console.error("Salary page profile lookup error:", profileError);
    return { authenticated: true, allowed: false, isTeacher: false };
  }
  if (!profile?.is_active) return { authenticated: true, allowed: false, isTeacher: false };

  const { data: assignments, error: rolesError } = await supabase
    .from("user_roles")
    .select("roles(role_code)")
    .eq("user_id", user.id);
  if (rolesError) {
    console.error("Salary page role lookup error:", rolesError);
    return { authenticated: true, allowed: false, isTeacher: false };
  }

  const roles = (assignments || []).flatMap((assignment) => {
    const relation = assignment.roles;
    const role = Array.isArray(relation) ? relation[0] : relation;
    return role?.role_code ? [role.role_code] : [];
  });
  const isTeacher = roles.includes("TEACHER") && !roles.some((role) => managerRoles.has(role));
  const allowed = isTeacher || roles.some((role) => viewRoles.has(role));
  return { authenticated: true, allowed, isTeacher };
}

export async function listSalaryDashboard(request: Request) {
  const access = await authorize(request);
  if (access.response) return access.response;

  const params = new URL(request.url).searchParams;
  const requestedMonth = params.get("salary_month") || new Date().toISOString().slice(0, 7);
  const requestedYear = params.get("year") || requestedMonth.slice(0, 4);
  if (!validMonth(requestedMonth) || !/^\d{4}$/.test(requestedYear)) {
    return failure("Select a valid salary month and year.", 400);
  }
  const year = Number(requestedYear);
  const selectedMonth = `${requestedMonth}-01`;
  const { start, end } = monthRange(year);

  if (access.staffId) {
    return listTeacherSalaryHistory(access, selectedMonth, start, end);
  }

  const { data: staffRows, error: staffError } = await access.supabase.rpc(
    "get_salary_dashboard_staff",
    { p_salary_month: selectedMonth }
  );
  if (staffError) return schemaError(staffError, "load salary staff and attendance");

  const [
    { data: payrollData, error: payrollError },
    { data: componentData, error: componentError },
  ] = await Promise.all([
    access.supabase
      .from("payroll")
      .select("id, staff_id, salary_month, basic_salary, allowances, deductions, net_salary, payroll_status, generated_at, salary_slip_number, approved_at, approved_by, remarks")
      .gte("salary_month", start)
      .lt("salary_month", end)
      .order("salary_month", { ascending: false }),
    access.supabase
      .from("staff_salary_components")
      .select("id, staff_id, component_type, component_name, amount, is_active, effective_from, effective_to")
      .eq("is_active", true),
  ]);
  if (payrollError) return schemaError(payrollError, "load salary records");
  if (componentError) return schemaError(componentError, "load recurring salary components");

  const requestedStaffRows = (staffRows || []) as StaffRow[];
  const staffByMonth = new Map<string, StaffRow[]>([[requestedMonth, requestedStaffRows]]);
  const historicalMonths = Array.from(
    new Set((payrollData || []).map((row) => String(row.salary_month).slice(0, 7)))
  ).filter((month) => month !== requestedMonth);
  const historicalStaffResults = await Promise.all(
    historicalMonths.map(async (month) => {
      const { data, error } = await access.supabase.rpc("get_salary_dashboard_staff", {
        p_salary_month: `${month}-01`,
      });
      return { month, data, error };
    })
  );
  const historicalStaffError = historicalStaffResults.find((result) => result.error)?.error;
  if (historicalStaffError) {
    return schemaError(historicalStaffError, "load historical salary staff and attendance");
  }
  for (const result of historicalStaffResults) {
    staffByMonth.set(result.month, (result.data || []) as StaffRow[]);
  }

  const payrollIds = (payrollData || []).map((row) => row.id);
  const [{ data: itemData, error: itemsError }, { data: paymentData, error: paymentsError }] =
    payrollIds.length
      ? await Promise.all([
          access.supabase
            .from("payroll_items")
            .select("id, payroll_id, staff_salary_component_id, component_type, component_name, amount, source, remarks, created_at")
            .in("payroll_id", payrollIds)
            .order("created_at", { ascending: false }),
          access.supabase
            .from("salary_payments")
            .select("id, payroll_id, payment_number, payment_date, amount, payment_method, transaction_reference, paid_by, remarks")
            .in("payroll_id", payrollIds)
            .order("payment_date", { ascending: false }),
        ])
      : [{ data: [], error: null }, { data: [], error: null }];
  if (itemsError) return schemaError(itemsError, "load salary breakdowns");
  if (paymentsError) return schemaError(paymentsError, "load salary payments");

  const staff = requestedStaffRows;
  const items = itemData || [];
  const payments = paymentData || [];
  const paidByPayroll = amountMap(payments);
  const itemByPayroll = new Map<string, typeof items>();
  for (const item of items) {
    const current = itemByPayroll.get(item.payroll_id) || [];
    current.push(item);
    itemByPayroll.set(item.payroll_id, current);
  }
  const payrollByStaffMonth = new Map(
    (payrollData || []).map((row) => [`${row.staff_id}:${String(row.salary_month).slice(0, 7)}`, row])
  );

  const rows = staff.map((person) => {
    const payroll = payrollByStaffMonth.get(`${person.staff_id}:${requestedMonth}`);
    const recurring = (componentData || []).filter(
      (component) =>
        component.staff_id === person.staff_id &&
        component.effective_from <= selectedMonth &&
        (!component.effective_to || component.effective_to >= selectedMonth)
    );
    const recurringAllowances = recurring
      .filter((component) => component.component_type === "allowance")
      .reduce((sum, component) => sum + asAmount(component.amount), 0);
    const recurringDeductions = recurring
      .filter((component) => component.component_type === "deduction")
      .reduce((sum, component) => sum + asAmount(component.amount), 0);
    const allowanceItems = payroll ? itemByPayroll.get(payroll.id) || [] : [];
    const paidAmount = payroll ? paidByPayroll.get(payroll.id) || 0 : 0;
    const basicSalary = asAmount(payroll?.basic_salary ?? person.base_salary);
    const allowances = asAmount(payroll?.allowances ?? recurringAllowances);
    const deductions = asAmount(payroll?.deductions ?? recurringDeductions);
    const netSalary = asAmount(
      payroll?.net_salary ?? Math.max(0, basicSalary + allowances - deductions)
    );
    const status = payroll ? paymentStatus(payroll.payroll_status, paidAmount, netSalary) : "not_started";
    return {
      id: payroll?.id || "",
      staff_id: person.staff_id,
      salary_month: requestedMonth,
      basic_salary: basicSalary,
      allowances,
      deductions,
      net_salary: netSalary,
      payroll_status: status,
      raw_payroll_status: payroll?.payroll_status || "not_started",
      generated_at: payroll?.generated_at || null,
      salary_slip_number: payroll?.salary_slip_number || null,
      employee_number: person.employee_number,
      employee_name: person.employee_name,
      photo_url: person.photo_url,
      designation_name: person.designation_name,
      employment_status: person.employment_status,
      present_days: Number(person.present_days || 0),
      absent_days: Number(person.absent_days || 0),
      leave_days: Number(person.leave_days || 0),
      late_days: Number(person.late_days || 0),
      paid_amount: payroll?.payroll_status === "cancelled" ? 0 : paidAmount,
      remaining_amount: payroll?.payroll_status === "cancelled" ? 0 : Math.max(0, netSalary - paidAmount),
      items: allowanceItems.map((item) => ({ ...item, amount: asAmount(item.amount) })),
      payments: payroll ? payments.filter((payment) => payment.payroll_id === payroll.id) : [],
      remarks: payroll?.remarks || null,
    };
  });

  const selectedRows = rows.filter(
    (row) => row.employment_status === "active" || row.id
  );
  const yearRows = (payrollData || []).map((payroll) => {
    const salaryMonth = String(payroll.salary_month).slice(0, 7);
    const person = staffByMonth.get(salaryMonth)?.find((row) => row.staff_id === payroll.staff_id);
    const paid = paidByPayroll.get(payroll.id) || 0;
    return {
      id: payroll.id,
      staff_id: payroll.staff_id,
      salary_month: salaryMonth,
      basic_salary: asAmount(payroll.basic_salary),
      allowances: asAmount(payroll.allowances),
      deductions: asAmount(payroll.deductions),
      net_salary: asAmount(payroll.net_salary),
      payroll_status: paymentStatus(payroll.payroll_status, paid, asAmount(payroll.net_salary)),
      raw_payroll_status: payroll.payroll_status,
      generated_at: payroll.generated_at,
      salary_slip_number: payroll.salary_slip_number,
      employee_number: person?.employee_number || "",
      employee_name: person?.employee_name || "",
      photo_url: person?.photo_url || null,
      designation_name: person?.designation_name || null,
      employment_status: person?.employment_status || "inactive",
      present_days: Number(person?.present_days || 0),
      absent_days: Number(person?.absent_days || 0),
      leave_days: Number(person?.leave_days || 0),
      late_days: Number(person?.late_days || 0),
      paid_amount: payroll.payroll_status === "cancelled" ? 0 : paid,
      remaining_amount: payroll.payroll_status === "cancelled" ? 0 : Math.max(0, asAmount(payroll.net_salary) - paid),
      items: (itemByPayroll.get(payroll.id) || []).map((item) => ({ ...item, amount: asAmount(item.amount) })),
      payments: payments.filter((payment) => payment.payroll_id === payroll.id),
      remarks: payroll.remarks || null,
    };
  });
  const yearSummary = summarize(yearRows);
  const monthlySummary = summarize(selectedRows.filter((row) => row.id));
  const statusOverview = ["draft", "approved", "partially_paid", "paid", "cancelled", "not_started"].map(
    (status) => ({ status, count: selectedRows.filter((row) => row.payroll_status === status).length })
  );
  const recentPayments = payments.slice(0, 8).map((payment) => {
    const payroll = (payrollData || []).find((row) => row.id === payment.payroll_id);
    const salaryMonth = payroll ? String(payroll.salary_month).slice(0, 7) : "";
    const person = payroll
      ? staffByMonth.get(salaryMonth)?.find((row) => row.staff_id === payroll.staff_id)
      : null;
    return {
      ...payment,
      amount: asAmount(payment.amount),
      employee_name: person?.employee_name || "Staff member",
      employee_number: person?.employee_number || "—",
    };
  });

  return NextResponse.json({
    is_teacher: false,
    can_manage: access.roles.some((role) => managerRoles.has(role)),
    salary_month: requestedMonth,
    year,
    rows: selectedRows,
    year_rows: yearRows,
    monthly_summary: monthlySummary,
    yearly_summary: yearSummary,
    status_overview: statusOverview,
    recent_payments: recentPayments,
  }, { headers: { "Cache-Control": "private, no-store", Vary: "Cookie" } });
}

async function listTeacherSalaryHistory(
  access: SalaryAccess,
  selectedMonth: string,
  yearStart: string,
  yearEnd: string
) {
  const staffId = access.staffId;
  if (!staffId) return failure("The Teacher staff identity could not be verified.", 403);

  const [
    { data: staff, error: staffError },
    { data: payrollRows, error: payrollError },
  ] = await Promise.all([
    access.supabase
      .from("staff")
      .select("id, employee_number, first_name, last_name, photo_url, base_salary, employment_status, designation_id")
      .eq("id", staffId)
      .maybeSingle(),
    access.supabase
      .from("payroll")
      .select("id, staff_id, salary_month, basic_salary, allowances, deductions, net_salary, payroll_status, generated_at, salary_slip_number, remarks")
      .eq("staff_id", staffId)
      .gte("salary_month", yearStart)
      .lt("salary_month", yearEnd)
      .order("salary_month", { ascending: false }),
  ]);
  if (staffError) return schemaError(staffError, "load personal staff profile");
  if (payrollError) return schemaError(payrollError, "load personal salary history");
  if (!staff) return failure("The linked Teacher staff record was not found.", 404);

  const ids = (payrollRows || []).map((row) => row.id);
  const { data: sessions, error: sessionsError } = await access.supabase
    .from("teacher_attendance_sessions")
    .select("id, attendance_date")
    .gte("attendance_date", yearStart)
    .lt("attendance_date", yearEnd);
  if (sessionsError) return schemaError(sessionsError, "load personal attendance dates");

  const sessionIds = (sessions || []).map((session) => session.id);
  const { data: attendanceRecords, error: attendanceError } = sessionIds.length
    ? await access.supabase
        .from("teacher_attendance_records")
        .select("attendance_session_id, attendance_status")
        .eq("staff_id", staffId)
        .in("attendance_session_id", sessionIds)
    : { data: [], error: null };
  if (attendanceError) return schemaError(attendanceError, "load personal attendance");

  const sessionMonth = new Map(
    (sessions || []).map((session) => [session.id, session.attendance_date.slice(0, 7)])
  );
  const attendanceByMonth = new Map<string, { present: number; absent: number; leave: number; late: number }>();
  for (const record of attendanceRecords || []) {
    const recordMonth = sessionMonth.get(record.attendance_session_id);
    if (!recordMonth) continue;
    const counts = attendanceByMonth.get(recordMonth) || { present: 0, absent: 0, leave: 0, late: 0 };
    if (record.attendance_status === "present") counts.present += 1;
    if (record.attendance_status === "absent") counts.absent += 1;
    if (record.attendance_status === "leave") counts.leave += 1;
    if (record.attendance_status === "late") counts.late += 1;
    attendanceByMonth.set(recordMonth, counts);
  }
  const [{ data: itemRows, error: itemError }, { data: paymentRows, error: paymentError }] =
    ids.length
      ? await Promise.all([
          access.supabase
            .from("payroll_items")
            .select("id, payroll_id, component_type, component_name, amount, source, remarks, created_at")
            .in("payroll_id", ids)
            .order("created_at", { ascending: false }),
          access.supabase
            .from("salary_payments")
            .select("id, payroll_id, payment_number, payment_date, amount, payment_method, transaction_reference, remarks")
            .in("payroll_id", ids)
            .order("payment_date", { ascending: false }),
        ])
      : [{ data: [], error: null }, { data: [], error: null }];
  if (itemError) return schemaError(itemError, "load personal salary items");
  if (paymentError) return schemaError(paymentError, "load personal payment history");

  const payments = paymentRows || [];
  const paidByPayroll = amountMap(payments);
  const mapRow = (payroll: NonNullable<typeof payrollRows>[number]) => {
    const paid = paidByPayroll.get(payroll.id) || 0;
    const net = asAmount(payroll.net_salary);
    const attendance = attendanceByMonth.get(String(payroll.salary_month).slice(0, 7)) || {
      present: 0,
      absent: 0,
      leave: 0,
      late: 0,
    };
    return {
      id: payroll.id,
      staff_id: payroll.staff_id,
      salary_month: String(payroll.salary_month).slice(0, 7),
      basic_salary: asAmount(payroll.basic_salary),
      allowances: asAmount(payroll.allowances),
      deductions: asAmount(payroll.deductions),
      net_salary: net,
      payroll_status: paymentStatus(payroll.payroll_status, paid, net),
      raw_payroll_status: payroll.payroll_status,
      generated_at: payroll.generated_at,
      salary_slip_number: payroll.salary_slip_number,
      employee_number: staff.employee_number,
      employee_name: `${staff.first_name} ${staff.last_name || ""}`.trim(),
      photo_url: staff.photo_url,
      designation_name: null,
      employment_status: staff.employment_status,
      present_days: attendance.present,
      absent_days: attendance.absent,
      leave_days: attendance.leave,
      late_days: attendance.late,
      paid_amount: payroll.payroll_status === "cancelled" ? 0 : paid,
      remaining_amount: payroll.payroll_status === "cancelled" ? 0 : Math.max(0, net - paid),
      items: (itemRows || []).filter((item) => item.payroll_id === payroll.id).map((item) => ({ ...item, amount: asAmount(item.amount) })),
      payments: payments.filter((payment) => payment.payroll_id === payroll.id).map((payment) => ({ ...payment, amount: asAmount(payment.amount) })),
      remarks: payroll.remarks,
    };
  };
  const rows = (payrollRows || []).map(mapRow);
  const monthRow = rows.find((row) => row.salary_month === selectedMonth.slice(0, 7));
  const yearlySummary = summarize(rows);
  const monthlySummary = summarize(monthRow ? [monthRow] : []);

  return NextResponse.json({
    is_teacher: true,
    can_manage: false,
    salary_month: selectedMonth.slice(0, 7),
    rows: monthRow ? [monthRow] : [],
    year_rows: rows,
    monthly_summary: monthlySummary,
    yearly_summary: yearlySummary,
    staff: {
      id: staff.id,
      employee_number: staff.employee_number,
      employee_name: `${staff.first_name} ${staff.last_name || ""}`.trim(),
      photo_url: staff.photo_url,
      designation_name: null,
    },
  }, { headers: { "Cache-Control": "private, no-store", Vary: "Cookie" } });
}

export async function generateSalaryMonth(request: Request) {
  if (!isSameOrigin(request)) return failure("Forbidden request origin.", 403);
  const access = await authorize(request, true);
  if (access.response) return access.response;
  const { body, response } = await readJsonObject(request);
  if (response || !body) return response;
  const month = typeof body.salary_month === "string" ? body.salary_month.trim() : "";
  if (!validMonth(month)) return failure("Select a valid month in YYYY-MM format.", 400);

  const { data, error } = await access.supabase.rpc("generate_monthly_payroll", {
    p_salary_month: `${month}-01`,
  });
  if (error) return schemaError(error, "prepare monthly salaries");
  return NextResponse.json({
    generated_count: Number(data) || 0,
    salary_month: month,
    message: `Prepared ${Number(data) || 0} salary drafts for ${month}.`,
  }, { status: 201 });
}

export async function approveSalary(request: Request, payrollId: unknown) {
  return runSalaryAction(request, payrollId, "approve_monthly_payroll", "approve salary");
}

export async function cancelSalary(request: Request, payrollId: unknown) {
  return runSalaryAction(request, payrollId, "cancel_monthly_payroll", "cancel salary");
}

async function runSalaryAction(
  request: Request,
  payrollId: unknown,
  rpc: "approve_monthly_payroll" | "cancel_monthly_payroll",
  operation: string
) {
  if (!isSameOrigin(request)) return failure("Forbidden request origin.", 403);
  const access = await authorize(request, true);
  if (access.response) return access.response;
  if (!isUuid(payrollId)) return failure("A valid salary ID is required.", 400);
  const { body, response } = await readJsonObject(request);
  if (response || !body) return response;
  if (body.remarks !== undefined && body.remarks !== null && typeof body.remarks !== "string") {
    return failure("Remarks must be text or null.", 400);
  }
  const remarks = typeof body.remarks === "string" ? body.remarks.trim() || null : null;
  const { data, error } = await access.supabase.rpc(rpc, {
    p_payroll_id: payrollId,
    p_remarks: remarks,
  });
  if (error) return schemaError(error, operation);
  if (data === false) {
    return failure(`Unable to ${operation}; the current salary status or payment history does not permit this action.`, 409);
  }
  return NextResponse.json({ success: true, payroll_id: payrollId, result: data });
}

export async function saveSalaryPayment(request: Request, payrollId: unknown) {
  if (!isSameOrigin(request)) return failure("Forbidden request origin.", 403);
  const access = await authorize(request, true);
  if (access.response) return access.response;
  if (!isUuid(payrollId)) return failure("A valid salary ID is required.", 400);
  const { body, response } = await readJsonObject(request);
  if (response || !body) return response;

  const amount = Number(body.amount);
  const method = typeof body.payment_method === "string" ? body.payment_method.trim().toLowerCase() : "";
  const paymentDate = typeof body.payment_date === "string" ? body.payment_date.trim() : "";
  if (!Number.isFinite(amount) || amount <= 0) return failure("Payment amount must be greater than zero.", 400);
  if (!paymentMethods.has(method)) return failure("Select a valid payment method.", 400);
  if (!validDate(paymentDate)) {
    return failure("Select a valid payment date.", 400);
  }

  const { data, error } = await access.supabase.rpc("record_salary_payment", {
    p_payroll_id: payrollId,
    p_amount: Number(amount.toFixed(2)),
    p_payment_date: `${paymentDate}T00:00:00Z`,
    p_payment_method: method,
    p_transaction_reference: typeof body.transaction_reference === "string" ? body.transaction_reference.trim() || null : null,
    p_remarks: typeof body.remarks === "string" ? body.remarks.trim() || null : null,
  });
  if (error) return schemaError(error, "record salary payment");
  return NextResponse.json({ payment: data, message: "Salary payment recorded." }, { status: 201 });
}

export async function editDraftBasicSalary(request: Request, payrollId: unknown) {
  if (!isSameOrigin(request)) return failure("Forbidden request origin.", 403);
  const access = await authorize(request, true);
  if (access.response) return access.response;
  if (!isUuid(payrollId)) return failure("A valid salary ID is required.", 400);
  const { body, response } = await readJsonObject(request);
  if (response || !body) return response;
  const basicSalary = Number(body.basic_salary);
  if (!Number.isFinite(basicSalary) || basicSalary < 0) {
    return failure("Basic salary must be zero or greater.", 400);
  }
  const { data, error } = await access.supabase.rpc("update_draft_payroll_basic_salary", {
    p_payroll_id: payrollId,
    p_basic_salary: Number(basicSalary.toFixed(2)),
    p_remarks: typeof body.remarks === "string" ? body.remarks.trim() || null : null,
  });
  if (error) return schemaError(error, "update draft salary");
  return NextResponse.json({ payroll: data, message: "Draft salary updated." });
}

async function verifyDraftSalary(
  request: Request,
  payrollId: unknown
) {
  if (!isUuid(payrollId)) return { access: null, response: failure("A valid salary ID is required.", 400) };
  const access = await authorize(request, true);
  if (access.response) return { access: null, response: access.response };
  const { data, error } = await access.supabase
    .from("payroll")
    .select("id, payroll_status")
    .eq("id", payrollId)
    .maybeSingle();
  if (error) return { access: null, response: schemaError(error, "verify draft salary") };
  if (!data) return { access: null, response: failure("Salary record not found.", 404) };
  if (data.payroll_status !== "draft") {
    return { access: null, response: failure("Only draft salaries can be edited.", 409) };
  }
  return { access, response: null };
}

export async function addSalaryItem(request: Request, payrollId: unknown) {
  if (!isSameOrigin(request)) return failure("Forbidden request origin.", 403);
  const verified = await verifyDraftSalary(request, payrollId);
  if (verified.response || !verified.access) return verified.response;
  const { body, response } = await readJsonObject(request);
  if (response || !body) return response;
  const type = typeof body.component_type === "string" ? body.component_type.trim().toLowerCase() : "";
  const name = typeof body.component_name === "string" ? body.component_name.trim() : "";
  const amount = Number(body.amount);
  if (!["allowance", "deduction"].includes(type)) return failure("Adjustment type must be allowance or deduction.", 400);
  if (!name) return failure("Adjustment name is required.", 400);
  if (!Number.isFinite(amount) || amount <= 0) return failure("Adjustment amount must be greater than zero.", 400);

  const { data, error } = await verified.access.supabase
    .from("payroll_items")
    .insert({
      payroll_id: payrollId as string,
      staff_salary_component_id: null,
      component_type: type,
      component_name: name,
      amount: Number(amount.toFixed(2)),
      source: "manual",
      remarks: typeof body.remarks === "string" ? body.remarks.trim() || null : null,
    })
    .select("id, payroll_id, component_type, component_name, amount, source, remarks")
    .single();
  if (error) return schemaError(error, "add draft salary adjustment");
  return NextResponse.json({ item: data }, { status: 201 });
}

export async function updateSalaryItem(request: Request, payrollId: unknown, itemId: unknown) {
  if (!isSameOrigin(request)) return failure("Forbidden request origin.", 403);
  const verified = await verifyDraftSalary(request, payrollId);
  if (verified.response || !verified.access) return verified.response;
  if (!isUuid(itemId)) return failure("A valid adjustment ID is required.", 400);
  const { body, response } = await readJsonObject(request);
  if (response || !body) return response;
  const type = typeof body.component_type === "string" ? body.component_type.trim().toLowerCase() : "";
  const name = typeof body.component_name === "string" ? body.component_name.trim() : "";
  const amount = Number(body.amount);
  if (!["allowance", "deduction"].includes(type) || !name || !Number.isFinite(amount) || amount <= 0) {
    return failure("Provide a valid adjustment type, name, and positive amount.", 400);
  }

  const { data, error } = await verified.access.supabase
    .from("payroll_items")
    .update({
      component_type: type,
      component_name: name,
      amount: Number(amount.toFixed(2)),
      remarks: typeof body.remarks === "string" ? body.remarks.trim() || null : null,
    })
    .eq("id", itemId)
    .eq("payroll_id", payrollId as string)
    .select("id, payroll_id, component_type, component_name, amount, source, remarks")
    .maybeSingle();
  if (error) return schemaError(error, "update draft salary adjustment");
  if (!data) return failure("Adjustment not found.", 404);
  return NextResponse.json({ item: data });
}

export async function deleteSalaryItem(request: Request, payrollId: unknown, itemId: unknown) {
  if (!isSameOrigin(request)) return failure("Forbidden request origin.", 403);
  const verified = await verifyDraftSalary(request, payrollId);
  if (verified.response || !verified.access) return verified.response;
  if (!isUuid(itemId)) return failure("A valid adjustment ID is required.", 400);

  const { data, error } = await verified.access.supabase
    .from("payroll_items")
    .delete()
    .eq("id", itemId)
    .eq("payroll_id", payrollId as string)
    .select("id")
    .maybeSingle();
  if (error) return schemaError(error, "remove draft salary adjustment");
  if (!data) return failure("Adjustment not found.", 404);
  return NextResponse.json({ deleted: true });
}

export async function getSalaryDetail(request: Request, payrollId: unknown) {
  const access = await authorize(request);
  if (access.response) return access.response;
  if (!isUuid(payrollId)) return failure("A valid salary ID is required.", 400);

  let payrollQuery = access.supabase
    .from("payroll")
    .select("id, staff_id, salary_month, basic_salary, allowances, deductions, net_salary, payroll_status, generated_at, salary_slip_number, remarks")
    .eq("id", payrollId);
  if (access.staffId) {
    payrollQuery = payrollQuery.eq("staff_id", access.staffId);
  }

  const { data: payroll, error: payrollError } = await payrollQuery.maybeSingle();
  if (payrollError) return schemaError(payrollError, "load salary detail");
  if (!payroll) return failure("Salary record not found.", 404);

  const [
    { data: items, error: itemsError },
    { data: payments, error: paymentsError },
  ] = await Promise.all([
    access.supabase
      .from("payroll_items")
      .select("id, payroll_id, component_type, component_name, amount, source, remarks, created_at")
      .eq("payroll_id", payrollId)
      .order("created_at", { ascending: true }),
    access.supabase
      .from("salary_payments")
      .select("id, payroll_id, payment_number, payment_date, amount, payment_method, transaction_reference, remarks")
      .eq("payroll_id", payrollId)
      .order("payment_date", { ascending: true }),
  ]);
  if (itemsError) return schemaError(itemsError, "load salary adjustments");
  if (paymentsError) return schemaError(paymentsError, "load payment history");

  let employee = null;
  if (access.staffId) {
    const { data, error } = await access.supabase
      .from("staff")
      .select("employee_number, first_name, last_name, photo_url, designation_id")
      .eq("id", access.staffId)
      .maybeSingle();
    if (error) return schemaError(error, "load personal salary profile");
    employee = data;
  } else {
    const { data, error } = await access.supabase.rpc("get_salary_dashboard_staff", {
      p_salary_month: payroll.salary_month,
    });
    if (error) return schemaError(error, "load salary slip profile");
    employee = ((data || []) as StaffRow[]).find((row) => row.staff_id === payroll.staff_id) || null;
  }

  const paidAmount = (payments || []).reduce((total, payment) => total + asAmount(payment.amount), 0);
  const netSalary = asAmount(payroll.net_salary);
  return NextResponse.json({
    payroll: {
      ...payroll,
      employee_name: employee && "employee_name" in employee
        ? employee.employee_name
        : employee ? `${employee.first_name || ""} ${employee.last_name || ""}`.trim() : "",
      employee_number: employee?.employee_number || "",
      photo_url: employee?.photo_url || null,
      designation_name: employee && "designation_name" in employee ? employee.designation_name : null,
      paid_amount: payroll.payroll_status === "cancelled" ? 0 : paidAmount,
      remaining_amount: payroll.payroll_status === "cancelled" ? 0 : Math.max(0, netSalary - paidAmount),
      display_status: paymentStatus(payroll.payroll_status, paidAmount, netSalary),
    },
    items: (items || []).map((item) => ({ ...item, amount: asAmount(item.amount) })),
    payments: (payments || []).map((payment) => ({ ...payment, amount: asAmount(payment.amount) })),
  });
}

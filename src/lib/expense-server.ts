import "server-only";

import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

const paymentMethods = [
  "CASH",
  "BANK_TRANSFER",
  "CHEQUE",
  "ONLINE_PAYMENT",
] as const;
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const maxPageSize = 100;
type SupabaseClient = Awaited<ReturnType<typeof createClient>>;
type PaymentMethod = (typeof paymentMethods)[number];
type ExpenseRow = {
  id: string;
  expense_number: string;
  expense_date: string;
  category_id: string;
  expense_title: string;
  description: string | null;
  amount: number;
  paid_to: string | null;
  payment_method: PaymentMethod;
  reference_number: string | null;
  remarks: string | null;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
  category?: { category_name: string } | { category_name: string }[] | null;
};
type CategoryRow = {
  id: string;
  category_name: string;
  description: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};
type ExpenseInput = {
  expense_date: string;
  category_id: string;
  expense_title: string;
  description: string | null;
  amount: number;
  paid_to: string | null;
  payment_method: PaymentMethod;
  reference_number: string | null;
  remarks: string | null;
};

function failure(error: string, status: number) {
  return NextResponse.json(
    { error },
    { status, headers: { "Cache-Control": "private, no-store", Vary: "Cookie" } }
  );
}

function success(body: object, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store", Vary: "Cookie" },
  });
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" && uuidPattern.test(value);
}

function isDate(value: unknown): value is string {
  if (typeof value !== "string" || !datePattern.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value;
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

async function authorize(request: Request, mutating = false) {
  if (mutating && !isSameOrigin(request)) {
    return { supabase: null, userId: null, response: failure("Forbidden request origin.", 403) };
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) {
    return { supabase: null, userId: null, response: failure("Unauthorized. Please log in.", 401) };
  }

  const { data: isManager, error: managerError } = await supabase.rpc(
    "expense_is_manager"
  );
  if (managerError) {
    console.error("Expense manager authorization error:", managerError);
    return {
      supabase: null,
      userId: null,
      response: failure("Unable to verify Expense Management permissions.", 500),
    };
  }
  if (isManager !== true) {
    return {
      supabase: null,
      userId: null,
      response: failure("Expense Management access is not available.", 403),
    };
  }
  return { supabase, userId: user.id, response: null };
}

function databaseFailure(
  error: { code?: string; message?: string },
  operation: string
) {
  console.error(`Expense ${operation} error:`, error);
  if (error.code === "42501") return failure("The database denied this operation under its RLS policy.", 403);
  if (error.code === "23505") return failure("A record with the same unique value already exists.", 409);
  if (error.code === "23503") return failure("The selected category or user reference is no longer available.", 409);
  if (error.code === "23514" || error.code === "22P02" || error.code === "22003" || error.code === "22007" || error.code === "P0001") {
    return failure(error.message || "The supplied values do not satisfy the expense database rules.", 400);
  }
  if (error.code === "42P01" || error.code === "42703" || error.code === "42883" || error.code === "PGRST202" || error.code === "PGRST204" || error.code === "PGRST205") {
    return failure("The verified Expense Management schema or authorization function is unavailable.", 503);
  }
  return failure(`Unable to ${operation}.`, 500);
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

function nullableText(value: unknown, label: string) {
  if (value === undefined || value === null || value === "") return { value: null, error: null };
  if (typeof value !== "string") {
    return { value: null, error: `${label} must be text.` };
  }
  return { value: value.trim() || null, error: null };
}

function parseExpense(body: Record<string, unknown>) {
  const date = body.expense_date;
  const categoryId = body.category_id;
  const title = body.expense_title;
  const amount = typeof body.amount === "number" ? body.amount : Number(body.amount);
  const method = body.payment_method;

  if (!isDate(date)) return { value: null, error: "Select a valid expense date." };
  if (!isUuid(categoryId)) return { value: null, error: "Select a valid expense category." };
  if (typeof title !== "string" || title.trim().length < 2 || title.trim().length > 200) {
    return { value: null, error: "Expense title must contain 2–200 characters." };
  }
  if (!Number.isFinite(amount) || amount <= 0 || Math.round(amount * 100) / 100 !== amount || amount > 9999999999.99) {
    return { value: null, error: "Amount must be greater than zero with no more than two decimal places." };
  }
  if (typeof method !== "string" || !paymentMethods.includes(method as PaymentMethod)) {
    return { value: null, error: "Select a valid payment method." };
  }

  const description = nullableText(body.description, "Description");
  const paidTo = nullableText(body.paid_to, "Paid To");
  const referenceNumber = nullableText(body.reference_number, "Reference Number");
  const remarks = nullableText(body.remarks, "Remarks");
  const textError = description.error || paidTo.error || referenceNumber.error || remarks.error;
  if (textError) return { value: null, error: textError };

  const value: ExpenseInput = {
    expense_date: date,
    category_id: categoryId,
    expense_title: title.trim(),
    description: description.value,
    amount,
    paid_to: paidTo.value,
    payment_method: method as PaymentMethod,
    reference_number: referenceNumber.value,
    remarks: remarks.value,
  };
  return { value, error: null };
}

function expenseQuery(supabase: SupabaseClient) {
  return supabase
    .from("expenses")
    .select("id, expense_number, expense_date, category_id, expense_title, description, amount, paid_to, payment_method, reference_number, remarks, created_by, updated_by, created_at, updated_at, category:expense_categories(category_name)", { count: "exact" });
}

export async function listExpenses(request: Request) {
  const actor = await authorize(request);
  if (actor.response) return actor.response;
  const { searchParams } = new URL(request.url);
  const from = searchParams.get("from");
  const to = searchParams.get("to");
  const categoryId = searchParams.get("category_id");
  const paymentMethod = searchParams.get("payment_method");
  const search = (searchParams.get("search") || "").trim();
  const page = Number(searchParams.get("page") || "1");
  const pageSize = Number(searchParams.get("page_size") || "25");
  const report = searchParams.get("report") === "1";
  if (from && !isDate(from)) return failure("Enter a valid start date.", 400);
  if (to && !isDate(to)) return failure("Enter a valid end date.", 400);
  if (from && to && from > to) return failure("Start date must not be later than end date.", 400);
  if (categoryId && !isUuid(categoryId)) return failure("Select a valid category.", 400);
  if (paymentMethod && !paymentMethods.includes(paymentMethod as PaymentMethod)) return failure("Select a valid payment method.", 400);
  if (search.length > 100) return failure("Search must be 100 characters or fewer.", 400);
  if (!Number.isInteger(page) || page < 1 || !Number.isInteger(pageSize) || pageSize < 1 || pageSize > maxPageSize) {
    return failure(`Page size must be between 1 and ${maxPageSize}.`, 400);
  }

  let query = expenseQuery(actor.supabase!).order("expense_date", { ascending: false }).order("created_at", { ascending: false });
  if (from) query = query.gte("expense_date", from);
  if (to) query = query.lte("expense_date", to);
  if (categoryId) query = query.eq("category_id", categoryId);
  if (paymentMethod) query = query.eq("payment_method", paymentMethod);
  if (search) {
    const safeSearch = search.replace(/[%_,()\\]/g, " ");
    query = query.or(
      `expense_number.ilike.%${safeSearch}%,expense_title.ilike.%${safeSearch}%,paid_to.ilike.%${safeSearch}%`
    );
  }

  if (report) {
    const rows: ExpenseRow[] = [];
    for (let offset = 0; ; offset += 500) {
      const { data, error } = await query.range(offset, offset + 499);
      if (error) return databaseFailure(error, "load report records");
      rows.push(...((data || []) as ExpenseRow[]));
      if (!data || data.length < 500) break;
    }
    return success({ expenses: rows, total: rows.length, report: true });
  }

  const { data, error, count } = await query.range((page - 1) * pageSize, page * pageSize - 1);
  if (error) return databaseFailure(error, "load expenses");
  return success({ expenses: (data || []) as ExpenseRow[], total: count || 0, page, page_size: pageSize });
}

export async function createExpense(request: Request) {
  const actor = await authorize(request, true);
  if (actor.response) return actor.response;
  const parsed = await readJsonObject(request);
  if (parsed.response) return parsed.response;
  const expense = parseExpense(parsed.body!);
  if (expense.error) return failure(expense.error, 400);

  const { data, error } = await actor.supabase!
    .from("expenses")
    .insert({ ...expense.value, created_by: actor.userId, updated_by: actor.userId })
    .select("id, expense_number, expense_date, category_id, expense_title, description, amount, paid_to, payment_method, reference_number, remarks, created_by, updated_by, created_at, updated_at, category:expense_categories(category_name)")
    .single();
  if (error) return databaseFailure(error, "create expense");
  return success({ expense: data as ExpenseRow }, 201);
}

export async function getExpense(request: Request, id: string) {
  const actor = await authorize(request);
  if (actor.response) return actor.response;
  if (!isUuid(id)) return failure("Invalid expense identifier.", 400);
  const { data, error } = await expenseQuery(actor.supabase!).eq("id", id).maybeSingle();
  if (error) return databaseFailure(error, "load expense");
  if (!data) return failure("Expense not found.", 404);
  return success({ expense: data as ExpenseRow });
}

export async function updateExpense(request: Request, id: string) {
  const actor = await authorize(request, true);
  if (actor.response) return actor.response;
  if (!isUuid(id)) return failure("Invalid expense identifier.", 400);
  const parsed = await readJsonObject(request);
  if (parsed.response) return parsed.response;
  const expense = parseExpense(parsed.body!);
  if (expense.error) return failure(expense.error, 400);
  const { data, error } = await actor.supabase!
    .from("expenses")
    .update({ ...expense.value, updated_by: actor.userId })
    .eq("id", id)
    .select("id, expense_number, expense_date, category_id, expense_title, description, amount, paid_to, payment_method, reference_number, remarks, created_by, updated_by, created_at, updated_at, category:expense_categories(category_name)")
    .maybeSingle();
  if (error) return databaseFailure(error, "update expense");
  if (!data) return failure("Expense not found or the database denied this update.", 404);
  return success({ expense: data as ExpenseRow });
}

export async function listExpenseCategories(request: Request) {
  const actor = await authorize(request);
  if (actor.response) return actor.response;
  const { data, error } = await actor.supabase!
    .from("expense_categories")
    .select("id, category_name, description, is_active, created_at, updated_at")
    .order("category_name", { ascending: true });
  if (error) return databaseFailure(error, "load categories");
  return success({ categories: (data || []) as CategoryRow[] });
}

export async function saveExpenseCategory(request: Request, id?: string) {
  const actor = await authorize(request, true);
  if (actor.response) return actor.response;
  if (id && !isUuid(id)) return failure("Invalid category identifier.", 400);
  const parsed = await readJsonObject(request);
  if (parsed.response) return parsed.response;

  const { category_name: name, description: descriptionValue, is_active: active } = parsed.body!;
  if (typeof name !== "string" || name.trim().length < 2 || name.trim().length > 100) {
    return failure("Category name must contain 2–100 characters.", 400);
  }
  const description = nullableText(descriptionValue, "Description");
  if (description.error) return failure(description.error, 400);
  if (id && typeof active !== "boolean") return failure("Category active state must be specified.", 400);
  const changes = {
    category_name: name.trim(),
    description: description.value,
    ...(id ? { is_active: active } : {}),
  };
  const query = id
    ? actor.supabase!.from("expense_categories").update(changes).eq("id", id)
    : actor.supabase!.from("expense_categories").insert(changes);
  const { data, error } = await query
    .select("id, category_name, description, is_active, created_at, updated_at")
    .single();
  if (error) return databaseFailure(error, id ? "update category" : "create category");
  return success({ category: data as CategoryRow }, id ? 200 : 201);
}

export async function getExpenseDashboard(request: Request) {
  const actor = await authorize(request);
  if (actor.response) return actor.response;
  const requestedDate = new URL(request.url).searchParams.get("as_of");
  const today = requestedDate && isDate(requestedDate)
    ? requestedDate
    : new Date().toISOString().slice(0, 10);
  const yearStart = `${today.slice(0, 4)}-01-01`;
  const monthStart = `${today.slice(0, 7)}-01`;
  const rows: ExpenseRow[] = [];
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await expenseQuery(actor.supabase!)
      .order("expense_date", { ascending: false })
      .range(offset, offset + 499);
    if (error) return databaseFailure(error, "load dashboard statistics");
    rows.push(...((data || []) as ExpenseRow[]));
    if (!data || data.length < 500) break;
  }

  const total = (list: ExpenseRow[]) => list.reduce((sum, row) => sum + Number(row.amount), 0);
  const todayRows = rows.filter((row) => row.expense_date === today);
  const monthRows = rows.filter((row) => row.expense_date >= monthStart);
  const yearRows = rows.filter((row) => row.expense_date >= yearStart);
  const categoryTotals = new Map<string, { category_name: string; amount: number; count: number }>();
  for (const row of rows) {
    const relation = Array.isArray(row.category) ? row.category[0] : row.category;
    const label = relation?.category_name || "Unavailable category";
    const entry = categoryTotals.get(row.category_id) || { category_name: label, amount: 0, count: 0 };
    entry.amount += Number(row.amount);
    entry.count += 1;
    categoryTotals.set(row.category_id, entry);
  }
  return success({
    statistics: {
      total_expenses: rows.length,
      total_amount: total(rows),
      today_count: todayRows.length,
      today_amount: total(todayRows),
      month_count: monthRows.length,
      month_amount: total(monthRows),
      year_count: yearRows.length,
      year_amount: total(yearRows),
    },
    recent_expenses: rows.slice(0, 8),
    category_summary: Array.from(categoryTotals.values()).sort((a, b) => b.amount - a.amount),
  });
}

export type ExpenseApiRow = ExpenseRow;
export type ExpenseCategoryApiRow = CategoryRow;
